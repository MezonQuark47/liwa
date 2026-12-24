import type { ChildProcess } from "node:child_process";
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, connect, deploy, type Local, playMonth, startAnvil } from "../scripts/chain.ts";
import { collectionAbi, marketAbi } from "../src/chain/abi.ts";
import type { Fact } from "../src/market/facts.ts";
import { clothFrom } from "../src/market/sadu.ts";
import { leastBid, liveListing, State, topBid } from "../src/market/state.ts";

const PORT = 8597;
const NOBODY = "0x0000000000000000000000000000000000000000";
let anvil: ChildProcess;
let client: Client;
let local: Local;
let facts: Fact[];

beforeAll(async () => {
  anvil = startAnvil(PORT, Math.floor(Date.now() / 1000) - 13 * 86_400);
  client = connect(PORT);
  local = await deploy(client, `http://127.0.0.1:${PORT}`);
  await playMonth(client, local, { days: 12, tradesPerDay: 14, seed: 21 });
  process.env.VITE_LOCAL = JSON.stringify(local);
  const { readMarket } = await import("../src/market/facts.ts");
  facts = await readMarket(local.block, Number(await client.getBlockNumber()), []);
  facts.sort((a, b) => a.block - b.block || a.index - b.index);
}, 120_000);

afterAll(() => void anvil?.kill());

function build(parts = 1) {
  const state = new State(local.market, local.sadu);
  const size = Math.ceil(facts.length / parts);
  for (let i = 0; i < facts.length; ) {
    let end = Math.min(i + size, facts.length);
    while (end < facts.length && facts[end]!.block === facts[end - 1]!.block) end++;
    state.add(facts.slice(i, end));
    i = end;
  }
  return state;
}

describe("the market built from events", () => {
  it("agrees with the contracts about every piece", async () => {
    const state = build();
    const now = Number((await client.getBlock()).timestamp);
    const pieces = [...state.collections.values()].flatMap((c) => [...c.pieces.values()]);
    expect(pieces.length).toBeGreaterThan(80);
    await Promise.all(
      pieces.map(async (piece) => {
        const at = [piece.collection, BigInt(piece.id)] as const;
        const read = <T>(functionName: string) => client.readContract({ address: local.market, abi: marketAbi, functionName, args: at } as never) as Promise<T>;
        const [holder, listing, auction] = await Promise.all([
          client.readContract({ address: piece.collection, abi: collectionAbi, functionName: "ownerOf", args: [BigInt(piece.id)] }),
          read<[Address, bigint, number, number]>("listings"),
          read<[Address, bigint, Address, bigint, number, number, number]>("auctions"),
        ]);
        if (piece.auction) {
          expect(holder.toLowerCase()).toBe(local.market);
          expect(auction[0].toLowerCase()).toBe(piece.owner);
          expect(auction[1]).toBe(piece.auction.reserve);
          expect(auction[2].toLowerCase()).toBe(topBid(piece.auction)?.who ?? NOBODY);
          expect(auction[3]).toBe(topBid(piece.auction)?.amount ?? 0n);
          expect(auction[4]).toBe(piece.auction.ends ?? 0);
          expect(await read<bigint>("leastBid")).toBe(leastBid(piece.auction));
        } else {
          expect(holder.toLowerCase()).toBe(piece.owner);
          expect(auction[0]).toBe(NOBODY);
        }
        expect(listing[0].toLowerCase()).toBe(piece.listing?.seller ?? NOBODY);
        expect(listing[1]).toBe(piece.listing?.price ?? 0n);
        const live = liveListing(state, piece, now);
        if (live) expect(live.seller).toBe(holder.toLowerCase());
      }),
    );
  });

  it("agrees about the money behind offers and bids", async () => {
    const state = build();
    let held = [...state.offers.values()].reduce((sum, o) => sum + o.amount, 0n);
    for (const c of state.collections.values()) for (const p of c.pieces.values()) held += p.auction ? (topBid(p.auction)?.amount ?? 0n) : 0n;
    for (const amount of state.owed.values()) held += amount;
    expect(await client.getBalance({ address: local.market })).toBe(held);
    expect(state.offers.size).toBeGreaterThan(3);
  });

  it("comes out the same however the events arrive", () => {
    const all = build(), parts = build(17);
    expect(parts.happenings).toEqual(all.happenings);
    expect(parts.sales).toEqual(all.sales);
    expect([...parts.collections.keys()]).toEqual([...all.collections.keys()]);
  });

  it("describes a cloth the way its contract does", async () => {
    const cloths = [...build().collections.get(local.sadu)!.pieces.values()];
    expect(cloths.length).toBeGreaterThan(8);
    await Promise.all(
      cloths.map(async (piece) => {
        const uri = await client.readContract({ address: local.sadu, abi: collectionAbi, functionName: "tokenURI", args: [BigInt(piece.id)] });
        const { attributes } = JSON.parse(Buffer.from(uri.split(",")[1]!, "base64").toString()) as { attributes: { trait_type: string; value: string }[] };
        expect(clothFrom(piece.seed!).traits).toEqual(attributes.map((t) => ({ name: t.trait_type, value: t.value })));
      }),
    );
  });

  it("tells a sale from a plain transfer", () => {
    const state = build();
    const kinds = new Set(state.happenings.map((h) => h.kind));
    for (const kind of ["create", "mint", "list", "sale", "offer", "auction", "bid"]) expect(kinds).toContain(kind);
    expect(state.happenings.filter((h) => h.kind === "transfer")).toEqual([]);
    expect(new Set(state.sales.map((s) => s.how))).toEqual(new Set(["listing", "offer", "auction"]));
  });
});
