import type { ChildProcess } from "node:child_process";
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, connect, deploy, type Local, playMonth, startAnvil } from "../scripts/chain.ts";
import { collectionAbi, editionAbi, marketAbi, namesAbi, offersAbi } from "../src/chain/abi.ts";
import type { Fact } from "../src/market/facts.ts";
import { clothFrom } from "../src/market/sadu.ts";
import { covers, leastBid, liveListing, marksFor, State, topBid } from "../src/market/state.ts";

const PORT = 8597;
const NOBODY = "0x0000000000000000000000000000000000000000";
let anvil: ChildProcess;
let client: Client;
let local: Local;
let facts: Fact[];
let keyOf: (name: string) => string | undefined;

beforeAll(async () => {
  anvil = startAnvil(PORT, Math.floor(Date.now() / 1000) - 13 * 86_400);
  client = connect(PORT);
  local = await deploy(client, `http://127.0.0.1:${PORT}`);
  await playMonth(client, local, { days: 12, tradesPerDay: 14, seed: 21 });
  process.env.VITE_LOCAL = JSON.stringify(local);
  // These read which chain to use as soon as they are loaded.
  const { readMarket } = await import("../src/market/facts.ts");
  ({ keyOf } = await import("../src/market/people.ts"));
  facts = await readMarket(local.block, Number(await client.getBlockNumber()), [], []);
  facts.sort((a, b) => a.block - b.block || a.index - b.index);
}, 120_000);

afterAll(() => void anvil?.kill());

function build(parts = 1) {
  const state = new State(local);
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
    for (const at of ["market", "offers"] as const) {
      let held = [...state.offers.values()].reduce((sum, o) => sum + (o.at === at ? o.amount * BigInt(o.left) : 0n), 0n);
      if (at === "market") for (const c of state.collections.values()) for (const p of c.pieces.values()) held += p.auction ? (topBid(p.auction)?.amount ?? 0n) : 0n;
      for (const [key, amount] of state.owed) if (key.startsWith(local[at])) held += amount;
      expect(await client.getBalance({ address: local[at] })).toBe(held);
      expect([...state.offers.values()].filter((o) => o.at === at).length).toBeGreaterThan(2);
    }
  });

  it("agrees about offers for several pieces", async () => {
    const offers = [...build().offers.values()].filter((o) => o.at === "offers");
    expect(offers.some((o) => o.marks)).toBe(true);
    await Promise.all(
      offers.map(async (offer) => {
        const number = BigInt(offer.number);
        const [maker, price, collection, until, left] = await client.readContract({ address: local.offers, abi: offersAbi, functionName: "offers", args: [number] });
        expect([maker.toLowerCase(), price, collection.toLowerCase(), until, left]).toEqual([offer.maker, offer.amount, offer.collection, offer.until, offer.left]);
        for (const id of [1, 7, 8, 13, 24, 300]) {
          expect(covers(offer, String(id))).toBe(await client.readContract({ address: local.offers, abi: offersAbi, functionName: "covers", args: [number, BigInt(id)] }));
        }
      }),
    );
    expect(marksFor(["1", "8", "17"])).toBe("0x020102");
  });

  it("agrees about editions", async () => {
    const editions = [...build().collections.values()].filter((c) => c.edition);
    expect(editions.length).toBe(4);
    for (const { address, edition, pieces, name, artist } of editions) {
      const read = <T>(functionName: string, args: unknown[] = []) => client.readContract({ address, abi: editionAbi, functionName, args } as never) as Promise<T>;
      expect(await read("name")).toBe(name);
      expect(await read("totalSupply")).toBe(BigInt(pieces.size));
      expect((await read<string>("owner")).toLowerCase()).toBe(artist);
      expect(await read("terms")).toEqual([edition!.price, edition!.from, edition!.until, edition!.copies, edition!.each]);
      for (const [who, count] of edition!.taken) expect(await read("taken", [who])).toBe(BigInt(count));
      expect([...edition!.taken.values()].reduce((sum, n) => sum + n, 0)).toBe(pieces.size);
      expect(await client.getBalance({ address })).toBe(0n);
    }
  });

  it("knows people by the names they took", async () => {
    const { people } = build();
    expect(people.size).toBeGreaterThan(4);
    for (const [who, person] of people) {
      expect(await client.readContract({ address: local.names, abi: namesAbi, functionName: "nameOf", args: [who] })).toBe(person.name);
      expect((await client.readContract({ address: local.names, abi: namesAbi, functionName: "holderOf", args: [person.name] })).toLowerCase()).toBe(who);
    }
  });

  it("reduces names the way the contract does", async () => {
    const names = ["Liwa", "l1wa", "L I W A", "O'Neil", "o neil", "Al-Ain", "\u0623\u062d\u0645\u062f", "\u0627\u062d\u0645\u062f", "\u0641\u0627\u0637\u0645\u0629", "a", "", "0xabc", "two  gaps", " lead", "trail ", "dash-", "sm\u00f6r", "x".repeat(31), "ten&two", "Da\u0627\u0627ah", "\u0644\u064a\u06481"];
    for (const name of names) {
      const theirs = await client.readContract({ address: local.names, abi: namesAbi, functionName: "keyOf", args: [name] }).catch(() => undefined);
      expect([name, keyOf(name) !== undefined]).toEqual([name, theirs !== undefined]);
    }
    const same = (a: string, b: string) => keyOf(a) === keyOf(b);
    expect([same("Liwa", "l1wa"), same("Liwa", "L I W A"), same("O'Neil", "o neil"), same("Liwa", "Lewa")]).toEqual([true, true, true, false]);
    const [plain, dotted] = await Promise.all(["\u0627\u062d\u0645\u062f", "\u0623\u062d\u0645\u062f"].map((name) => client.readContract({ address: local.names, abi: namesAbi, functionName: "keyOf", args: [name] })));
    expect(plain).toBe(dotted);
    expect(same("\u0627\u062d\u0645\u062f", "\u0623\u062d\u0645\u062f")).toBe(true);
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
    for (const kind of ["create", "mint", "list", "sale", "offer", "withdraw", "auction", "bid"]) expect(kinds).toContain(kind);
    expect(state.happenings.filter((h) => h.kind === "transfer")).toEqual([]);
    expect(new Set(state.sales.map((s) => s.how))).toEqual(new Set(["listing", "offer", "auction"]));
  });
});
