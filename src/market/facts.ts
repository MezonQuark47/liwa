import { type Address, type Hex, type Log, numberToHex, parseEventLogs } from "viem";
import { collectionAbi, marketAbi, saduAbi, studioAbi } from "../chain/abi.ts";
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

const WANTED = new Set([
  "Listed", "Unlisted", "Sold", "Offered", "OfferClosed", "AuctionOpened", "AuctionClosed", "BidPlaced", "BidReturned",
  "Owed", "Collected", "FeeChanged", "PausedChanged", "Created", "Minted", "FolderChanged", "Transfer", "ApprovalForAll", "Woven",
]);

const events = [...marketAbi, ...studioAbi, ...collectionAbi, ...saduAbi].filter(
  (item, i, all) => item.type === "event" && all.findIndex((other) => other.type === "event" && other.name === item.name) === i,
);

/** The most blocks the node lets us ask about at once. */
const SPAN = 9_999;

type RawLog = Log & { blockTimestamp?: Hex };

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

async function readRange(address: Address[], from: number, to: number): Promise<Log[]> {
  try {
    const logs = await client.request({
      method: "eth_getLogs",
      params: [{ address, fromBlock: numberToHex(from), toBlock: numberToHex(to) }],
    });
    return logs as unknown as Log[];
  } catch (error) {
    // A busy stretch can hold more events than one answer may carry.
    if (to > from && /max results|max allowed range/i.test(String(error))) {
      const middle = Math.floor((from + to) / 2);
      return (await Promise.all([readRange(address, from, middle), readRange(address, middle + 1, to)])).flat();
    }
    throw error;
  }
}

export async function readFacts(address: Address[], from: number, to: number): Promise<Fact[]> {
  if (address.length === 0 || to < from) return [];
  const ranges: [number, number][] = [];
  for (let start = from; start <= to; start += SPAN + 1) ranges.push([start, Math.min(start + SPAN, to)]);
  return toFacts((await Promise.all(ranges.map(([a, b]) => readRange(address, a, b)))).flat());
}

const created = (facts: Fact[]) => facts.filter((f) => f.name === "Created").map((f) => f.args.collection as Address);

/** Everything between two blocks: first the market and the studio, then the collections the studio has opened. */
export async function readMarket(from: number, to: number, known: Address[]): Promise<Fact[]> {
  const main = [deployment.market, deployment.studio, deployment.sadu, ...known];
  const facts = await readFacts(main, from, to);
  const seen = new Set(known);
  const fresh = created(facts).filter((address) => !seen.has(address));
  return fresh.length ? [...facts, ...(await readFacts(fresh, from, to))] : facts;
}
