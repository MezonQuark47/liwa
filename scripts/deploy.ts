/**
 * Puts the market on ADI Chain Testnet: the contracts, our three collections, what is for sale in them, the first cloths,
 * a lantern, an open edition and the name of the house.
 * Every step is written to src/chain/live.json, so after a failure it can simply be started again.
 * With RPC set to a local chain, empty or a copy of the network, it is a rehearsal and writes nothing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Abi, type Address, createPublicClient, createWalletClient, encodeDeployData, formatEther, type Hex, http, parseEther, parseEventLogs, type TransactionReceipt, zeroAddress,
} from "viem";
import { collectionAbi, marketAbi, namesAbi, pressAbi, saduAbi, studioAbi } from "../src/chain/abi.ts";
import { chain } from "../src/chain/config.ts";
import { HOME } from "../src/site.ts";
import { DALLAH, HOUSE, partsOf } from "./house.ts";
import { deployer } from "./key.ts";

interface Set {
  folder: string;
  name: string;
  symbol: string;
  about: string;
  royalty: number;
  cover: number;
}

const root = join(import.meta.dirname, "..");
const file = join(root, "src/chain/live.json");
const rehearsal = process.env.RPC;
const transport = http(rehearsal, { retryCount: 5, retryDelay: 800, timeout: 30_000 });
const account = deployer();
const reader = createPublicClient({ chain, transport, cacheTime: 0 });
const wallet = createWalletClient({ account, chain, transport });

const CONTRACTS = { Market: "market", Offers: "offers", Studio: "studio", Press: "press", Sadu: "sadu", Names: "names" } as const;
type Contract = keyof typeof CONTRACTS;
type Live = Record<(typeof CONTRACTS)[Contract], Address> & { block: number; house: Address[]; fanous?: Address; editions?: Address[] };

const empty = { ...Object.fromEntries(Object.values(CONTRACTS).map((slot) => [slot, zeroAddress])), block: 0, house: [] } as unknown as Live;
const written = { ...empty, ...(JSON.parse(readFileSync(file, "utf8")) as Partial<Live>) };
const there = !rehearsal || (await reader.getCode({ address: written.market })) !== undefined;
const live = there ? written : empty;
const save = () => {
  if (!rehearsal) writeFileSync(file, JSON.stringify(live, null, 2) + "\n");
};

let spent = 0n;
async function finish(what: string, hash: Hex): Promise<TransactionReceipt> {
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (receipt.status !== "success") throw new Error(`${what} failed, ${hash}`);
  spent += receipt.gasUsed * receipt.effectiveGasPrice;
  console.log(`${what}, ${receipt.gasUsed.toLocaleString("en")} gas`);
  return receipt;
}
async function send(what: string, address: Address, abi: Abi, functionName: string, args: unknown[]) {
  const gas = await reader.estimateContractGas({ account, address, abi, functionName, args });
  return finish(what, await wallet.writeContract({ address, abi, functionName, args, gas: (gas * 5n) / 4n }));
}
async function put(name: Contract, args: unknown[]) {
  const { abi, bytecode } = JSON.parse(readFileSync(join(root, `contracts/out/${name}.sol/${name}.json`), "utf8"));
  const receipt = await finish(name, await wallet.sendTransaction({ data: encodeDeployData({ abi, bytecode: bytecode.object, args }) }));
  return { address: receipt.contractAddress!.toLowerCase() as Address, block: Number(receipt.blockNumber) };
}

console.log(`${account.address} has ${formatEther(await reader.getBalance(account))} ADI`);

if (live.market === zeroAddress) {
  const { address, block } = await put("Market", [account.address, account.address]);
  Object.assign(live, { market: address, block });
  save();
}
for (const name of ["Studio", "Sadu", "Offers", "Press", "Names"] as const) {
  const slot = CONTRACTS[name];
  if (live[slot] !== zeroAddress) continue;
  live[slot] = (await put(name, name === "Names" ? [] : [live.market])).address;
  save();
}

const sets = JSON.parse(readFileSync(join(root, "art/pieces.json"), "utf8")) as Set[];
/** From the cheapest to the dearest. The faucet gives ten a day, so everybody can buy something. */
const PRICES: Record<string, [number, number]> = { "empty-quarter": [0.3, 1.4], attar: [0.25, 1.1], dana: [0.4, 1.8] };
const AUCTIONS: Record<string, number> = { "empty-quarter": 4, attar: 15, dana: 4 };
const DAY = 86_400;
const opened = (receipt: TransactionReceipt) => parseEventLogs({ abi: studioAbi, logs: receipt.logs, eventName: "Created" })[0]!.args.collection.toLowerCase() as Address;

for (const [i, set] of sets.entries()) {
  if (!live.house[i]) {
    const receipt = await send(set.name, live.studio, studioAbi as Abi, "create", [{
      name: set.name, symbol: set.symbol, about: set.about, royalty: BigInt(set.royalty),
      cover: `${HOME}art/${set.folder}/${set.cover}-l.webp`, folder: `${HOME}art/${set.folder}/`,
    }]);
    live.house[i] = opened(receipt);
    save();
  }
  const collection = live.house[i]!;
  const minted = await reader.readContract({ address: collection, abi: collectionAbi, functionName: "totalSupply" });
  if (minted === 0n) await send(`${set.name}, 24 pieces`, collection, collectionAbi as Abi, "mintFromFolder", [account.address, 24n]);

  const auctioned = AUCTIONS[set.folder]!;
  const [low, high] = PRICES[set.folder]!;
  const now = Number((await reader.getBlock()).timestamp);
  const asks = [];
  for (let id = 1; id <= 24; id++) {
    // Every fifth piece has no price, so there is something to make an offer for.
    if (id === auctioned || id % 5 === 0) continue;
    const [seller] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "listings", args: [collection, BigInt(id)] });
    if (seller !== zeroAddress) continue;
    const luck = ((id * 7919) % 97) / 97;
    asks.push({ collection, id: BigInt(id), price: parseEther((Math.round((low + (high - low) * luck ** 1.6) * 20) / 20).toFixed(2)), until: now + 180 * DAY });
  }
  if (asks.length > 0) await send(`${set.name}, ${asks.length} for sale`, live.market, marketAbi as Abi, "list", [asks]);

  const [seller] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "auctions", args: [collection, BigInt(auctioned)] });
  if (seller === zeroAddress) await send(`${set.name}, an auction`, live.market, marketAbi as Abi, "openAuction", [collection, BigInt(auctioned), parseEther(String(low)), 3 * DAY]);
}

// The first three cloths, which is all that one address may weave.
const woven = await reader.readContract({ address: live.sadu, abi: saduAbi, functionName: "woven", args: [account.address] });
for (let n = Number(woven) + 1; n <= 3; n++) await send(`Sadu, cloth ${n}`, live.sadu, saduAbi as Abi, "weave", []);

// One picture kept whole on the chain, minted with the same call as any visitor's.
if (!live.fanous) {
  const parts = partsOf(join(root, "art/fanous.webp"));
  const about = "Lanterns of pierced brass. Every picture here is kept whole on the chain, with no file anywhere else.";
  const receipt = await send(`Fanous, ${parts.length} parts`, live.studio, studioAbi as Abi, "createAndMint", [
    { name: "Fanous", symbol: "FANOUS", about, cover: "", royalty: 500n, folder: "" },
    {
      name: "Star Lantern", about: "Brass with eight-pointed stars cut out of it, lit from within. After sunset it draws them on every wall.", image: "image/webp",
      traits: [{ name: "Metal", value: "Brass" }, { name: "Pattern", value: "Eight-pointed star" }, { name: "Hour", value: "Night" }],
    },
    parts,
  ]);
  live.fanous = opened(receipt);
  save();
}
const [holder] = await reader.readContract({ address: live.market, abi: marketAbi, functionName: "listings", args: [live.fanous, 1n] });
if (holder === zeroAddress) {
  const until = Number((await reader.getBlock()).timestamp) + 180 * DAY;
  await send("Fanous, for sale", live.market, marketAbi as Abi, "list", [[{ collection: live.fanous, id: 1n, price: parseEther("2.5"), until }]]);
}

if (!live.editions?.length) {
  const { work, royalty, price, copies, each } = DALLAH;
  const receipt = await send(`${work.name}, ${copies} copies`, live.press, pressAbi as Abi, "open", [
    work, partsOf(DALLAH.file), royalty, { price: parseEther(price), from: 0, until: 0, copies, each }, { price: 0n, from: 0, each: 0 }, "0x",
  ]);
  live.editions = [parseEventLogs({ abi: pressAbi, logs: receipt.logs, eventName: "Opened" })[0]!.args.edition.toLowerCase() as Address];
  save();
}

// The house signs with a name, and with a sail that is not for sale as its picture.
if (!(await reader.readContract({ address: live.names, abi: namesAbi, functionName: "nameOf", args: [account.address] }))) {
  await send(`The name ${HOUSE.name}`, live.names, namesAbi as Abi, "introduce", [HOUSE.name, HOUSE.about, HOME, live.house[0], 20n]);
}

console.log(`Done. It cost ${Number(formatEther(spent)).toFixed(3)} ADI.`);
if (rehearsal) console.log(JSON.stringify(live));
