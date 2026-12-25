import { type Address, type Hex, type Log, numberToHex, parseEventLogs, toEventSelector } from "viem";
import { collectionAbi, editionAbi, marketAbi, namesAbi, offersAbi, pressAbi, saduAbi, studioAbi } from "../chain/abi.ts";
import { client, deployment, lower } from "../chain/config.ts";

/** One thing that happened, in a form that fits in a file. Big numbers are written as text. */
export interface Fact {
  block: number;
  index: number;
  time: number;
  tx: Hex;
  from: Address;
  name: string;
  args: Record<string, unknown>;
}

/** A piece from a contract that is not ours, but is traded here. */
export interface Stray {
  collection: Address;
  id: string;
}

const WANTED = new Set([
  "Listed", "Unlisted", "Sold", "Offered", "OfferClosed", "AuctionOpened", "AuctionClosed", "BidPlaced", "BidReturned",
  "Owed", "Collected", "FeeChanged", "PausedChanged", "Asked", "Matched", "Withdrawn", "Created", "Minted", "FolderChanged",
  "Opened", "Taken", "Closed", "Transfer", "ApprovalForAll", "Woven", "Named",
]);

const events = [...marketAbi, ...offersAbi, ...studioAbi, ...collectionAbi, ...pressAbi, ...editionAbi, ...saduAbi, ...namesAbi].filter(
  (item, i, all) => item.type === "event" && all.findIndex((other) => other.type === "event" && other.name === item.name) === i,
);

/** The most blocks the node lets us ask about at once. */
const SPAN = 9_999;
const MOVED = toEventSelector("Transfer(address,address,uint256)");

type RawLog = Log & { blockTimestamp?: Hex };
type Topics = (Hex | Hex[] | null)[];

function plain(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return /^0x[0-9a-fA-F]{40}$/.test(value) ? value.toLowerCase() : value;
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

export function toFacts(logs: Log[], now = Math.floor(Date.now() / 1000)): Fact[] {
  const market = lower(deployment.market);
  return parseEventLogs({ abi: events, logs, strict: true })
    .filter((log) => {
      if (!WANTED.has(log.eventName)) return false;
      // Of all approvals only those for the market matter here.
      return log.eventName !== "ApprovalForAll" || lower((log.args as { operator: string }).operator) === market;
    })
    .map((log) => {
      const time = (log as RawLog).blockTimestamp;
      return {
        block: Number(log.blockNumber),
        index: Number(log.logIndex),
        time: time ? Number(time) : now,
        tx: log.transactionHash as Hex,
        from: lower(log.address),
        name: log.eventName,
        args: plain(log.args) as Record<string, unknown>,
      };
    });
}

async function readRange(address: Address[], from: number, to: number, topics?: Topics): Promise<Log[]> {
  try {
    const logs = await client.request({
      method: "eth_getLogs",
      params: [{ address, topics, fromBlock: numberToHex(from), toBlock: numberToHex(to) }],
    });
    return logs as unknown as Log[];
  } catch (error) {
    // A busy stretch can hold more events than one answer may carry.
    if (to > from && /max results|max allowed range/i.test(String(error))) {
      const middle = Math.floor((from + to) / 2);
      return (await Promise.all([readRange(address, from, middle, topics), readRange(address, middle + 1, to, topics)])).flat();
    }
    throw error;
  }
}

export async function readFacts(address: Address[], from: number, to: number, topics?: Topics): Promise<Fact[]> {
  if (address.length === 0 || to < from) return [];
  const ranges: [number, number][] = [];
  for (let start = from; start <= to; start += SPAN + 1) ranges.push([start, Math.min(start + SPAN, to)]);
  return toFacts((await Promise.all(ranges.map(([a, b]) => readRange(address, a, b, topics)))).flat());
}

const OURS = [deployment.market, deployment.offers, deployment.studio, deployment.press, deployment.sadu, deployment.names];
const opened = (facts: Fact[]) => facts.flatMap((f) => (f.name === "Created" ? [f.args.collection as Address] : f.name === "Opened" ? [f.args.edition as Address] : []));
const traded = (facts: Fact[]) => facts.flatMap((f) => (f.name === "Listed" || f.name === "AuctionOpened" ? [{ collection: f.args.collection as Address, id: String(f.args.id) }] : []));

/**
 * Everything between two blocks: first our contracts, then the collections and editions they have opened.
 * Of pieces from elsewhere only those that were offered here are followed, not all that their contracts do.
 */
export async function readMarket(from: number, to: number, known: Address[], strays: Stray[] = []): Promise<Fact[]> {
  const facts = await readFacts([...OURS, ...known], from, to);
  const seen = new Set<Address>([...OURS, ...known]);
  const fresh = opened(facts).filter((address) => !seen.has(address));
  for (const address of fresh) seen.add(address);
  const others = [...strays, ...traded(facts).filter((p) => !seen.has(p.collection))];
  const ids = [...new Set(others.map((p) => numberToHex(BigInt(p.id), { size: 32 })))];
  const [inside, outside] = await Promise.all([
    readFacts(fresh, from, to),
    readFacts([...new Set(others.map((p) => p.collection))], from, to, [MOVED, null, null, ids]),
  ]);
  return [...facts, ...inside, ...outside];
}
