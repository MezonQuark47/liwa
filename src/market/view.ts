/** Questions the pages ask about the market. */
import type { Address } from "viem";
import { type Auction, type Collection, type Happening, liveListing, type Offer, phaseOf, type Piece, type State } from "./state.ts";

const HOUR = 3_600;
export const DAY = 86_400;

export interface Summary {
  floor?: bigint;
  listed: number;
  owners: number;
  volume: bigint;
  volumeToday: bigint;
  bestOffer?: Offer;
}

export function summarize(state: State, collection: Collection, now: number): Summary {
  let floor: bigint | undefined;
  let listed = 0;
  const owners = new Set<string>();
  for (const piece of collection.pieces.values()) {
    owners.add(piece.owner);
    const listing = liveListing(state, piece, now);
    if (!listing) continue;
    listed++;
    if (floor === undefined || listing.price < floor) floor = listing.price;
  }
  let volumeToday = 0n;
  for (let i = collection.sales.length - 1; i >= 0 && collection.sales[i]!.time > now - DAY; i--) volumeToday += collection.sales[i]!.price;
  return { floor, listed, owners: owners.size, volume: collection.volume, volumeToday, bestOffer: offersFor(state, collection.address, undefined, now)[0] };
}

/** Open offers, best first. With an id: those its owner could accept, including the ones for any piece of the collection. */
export function offersFor(state: State, collection: Address, id: string | undefined, now: number): Offer[] {
  return [...state.offers.values()]
    .filter((o) => o.collection === collection && o.until >= now && (o.any || (id !== undefined && o.id === id)))
    .sort((a, b) => (a.amount === b.amount ? a.since - b.since : a.amount < b.amount ? 1 : -1));
}

export const allPieces = (state: State): Piece[] => [...state.collections.values()].flatMap((c) => [...c.pieces.values()]);

export interface Running {
  piece: Piece;
  auction: Auction;
}

/** Auctions people can still bid on: those about to end first, then those waiting for a first bid. */
export function openAuctions(state: State, now: number): Running[] {
  return allPieces(state)
    .flatMap((piece) => (piece.auction && phaseOf(piece.auction, now) !== "over" ? [{ piece, auction: piece.auction }] : []))
    .sort((a, b) => (a.auction.ends ?? Infinity) - (b.auction.ends ?? Infinity) || b.auction.since - a.auction.since);
}

export type Sort = "recent" | "cheap" | "dear" | "ending" | "sold";

export function sortPieces(state: State, pieces: Piece[], sort: Sort, now: number): Piece[] {
  const price = (p: Piece) => liveListing(state, p, now)?.price ?? (p.auction ? (p.auction.bids.at(-1)?.amount ?? p.auction.reserve) : undefined);
  const touched = (p: Piece) => Math.max(p.minted, liveListing(state, p, now)?.since ?? 0, p.auction?.bids.at(-1)?.time ?? p.auction?.since ?? 0);
  const byPrice = (up: boolean) => (a: Piece, b: Piece) => {
    const [x, y] = [price(a), price(b)];
    if (x === undefined || y === undefined) return x === y ? Number(a.id) - Number(b.id) : x === undefined ? 1 : -1;
    return x === y ? 0 : x < y === up ? -1 : 1;
  };
  const order: Record<Sort, (a: Piece, b: Piece) => number> = {
    recent: (a, b) => touched(b) - touched(a) || Number(a.id) - Number(b.id),
    cheap: byPrice(true),
    dear: byPrice(false),
    ending: (a, b) => (a.auction?.ends ?? Infinity) - (b.auction?.ends ?? Infinity) || touched(b) - touched(a),
    sold: (a, b) => (b.sales.at(-1)?.time ?? 0) - (a.sales.at(-1)?.time ?? 0),
  };
  const sorted = [...pieces].sort(order[sort]);
  // Whole sets are often listed in one go, so what came within the same hour is mixed.
  return sort === "recent" ? spread(sorted, (p) => Math.floor(touched(p) / HOUR)) : sorted;
}

/** The same order, except that no collection gets a second turn before every other one had its first. Pieces of a later time stay in front. */
export function spread(pieces: Piece[], time: (piece: Piece) => number = () => 0): Piece[] {
  const turns = new Map<string, number>();
  return pieces
    .map((piece) => {
      const at = time(piece);
      const key = `${at}/${piece.collection}`;
      const turn = turns.get(key) ?? 0;
      turns.set(key, turn + 1);
      return { piece, at, turn };
    })
    .sort((a, b) => b.at - a.at || a.turn - b.turn)
    .map((x) => x.piece);
}

/** What one transaction did many times over, such as listing twenty pieces, is one piece of news. */
export function bundle(happenings: Happening[]): Happening[][] {
  const bundles: Happening[][] = [];
  for (const h of happenings) {
    const last = bundles.at(-1);
    if (last && (["tx", "kind", "collection", "who", "other"] as const).every((key) => last[0]![key] === h[key])) last.push(h);
    else bundles.push([h]);
  }
  return bundles;
}
