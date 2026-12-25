/** Questions the pages ask about the market. */
import type { Address } from "viem";
import hidden from "../hidden.json" with { type: "json" };
import { type Auction, type Collection, covers, type Happening, liveListing, type Offer, phaseOf, type Piece, type State } from "./state.ts";

export const HOUR = 3_600;
export const DAY = 86_400;

export interface Summary {
  floor?: bigint;
  listed: number;
  owners: number;
  volume: bigint;
  /** The best offer that any piece can be sold to. */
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
  return { floor, listed, owners: owners.size, volume: collection.volume, bestOffer: offersFor(state, collection.address, undefined, now).find((o) => !o.marks) };
}

/** The cheapest price that was asked for a piece at some moment. */
export function floorAt(collection: Collection, time: number): bigint | undefined {
  let floor: bigint | undefined;
  for (const { price, since, until, gone } of collection.asked) {
    if (since <= time && time < Math.min(gone ?? Infinity, until) && (floor === undefined || price < floor)) floor = price;
  }
  return floor;
}

export interface Trend {
  volume: bigint;
  sales: number;
  /** How much the cheapest price has moved, 0.1 for ten percent up. */
  change?: number;
}

/** How a collection has done since some moment. */
export function trend(collection: Collection, floor: bigint | undefined, since: number): Trend {
  let volume = 0n;
  let sales = 0;
  for (let i = collection.sales.length - 1; i >= 0 && collection.sales[i]!.time >= since; i--) {
    volume += collection.sales[i]!.price;
    sales++;
  }
  const before = floorAt(collection, since);
  return { volume, sales, change: floor && before ? Number(floor - before) / Number(before) : undefined };
}

/** The moments at which the cheapest price changed, and what it was from then on. */
export function floorSteps(collection: Collection, from: number, to: number): { time: number; floor?: bigint }[] {
  const times = new Set([from]);
  for (const { since, until, gone } of collection.asked) for (const t of [since, Math.min(gone ?? Infinity, until)]) if (t > from && t <= to) times.add(t);
  const steps: { time: number; floor?: bigint }[] = [];
  for (const time of [...times].sort((a, b) => a - b)) {
    const floor = floorAt(collection, time);
    if (steps.length === 0 || steps.at(-1)!.floor !== floor) steps.push({ time, floor });
  }
  return steps;
}

/** Open offers, best first. With an id: those its owner could sell to. Without one: those that more than one piece can be sold to. */
export function offersFor(state: State, collection: Address, id: string | undefined, now: number): Offer[] {
  return [...state.offers.values()]
    .filter((o) => o.collection === collection && o.until >= now && (id === undefined ? o.any : covers(o, id)))
    .sort((a, b) => (a.amount === b.amount ? a.since - b.since : a.amount < b.amount ? 1 : -1));
}

export interface Match {
  piece: Piece;
  offer: Offer;
}

/** Finds the best open offer for each piece, without giving one offer more pieces than it asks for. */
export function matchOffers(state: State, pieces: Piece[], me: string | undefined, now: number): Match[] {
  const left = new Map<string, number>();
  const taken = new Set<string>();
  return pieces
    .flatMap((piece) => (piece.auction ? [] : offersFor(state, piece.collection, piece.id, now).filter((o) => o.maker !== me).map((offer) => ({ piece, offer }))))
    .sort((a, b) => (a.offer.amount === b.offer.amount ? 0 : a.offer.amount < b.offer.amount ? 1 : -1))
    .filter(({ piece, offer }) => {
      const rest = left.get(offer.key) ?? offer.left;
      if (rest === 0 || taken.has(piece.key)) return false;
      left.set(offer.key, rest - 1);
      taken.add(piece.key);
      return true;
    });
}

export const allPieces = (state: State): Piece[] => [...state.collections.values()].flatMap((c) => [...c.pieces.values()]);

/** What the house leaves out of its lists, such as fakes. Its owner and whoever has the link still see it. */
const leftOut = new Set<string>(hidden);
export const onShow = (state: State): Collection[] => [...state.collections.values()].filter((c) => !leftOut.has(c.address));
export const piecesOnShow = (state: State): Piece[] => onShow(state).flatMap((c) => [...c.pieces.values()]);

export interface Running {
  piece: Piece;
  auction: Auction;
}

/** Auctions people can still bid on: those about to end first, then those waiting for a first bid. */
export function openAuctions(state: State, now: number): Running[] {
  return piecesOnShow(state)
    .flatMap((piece) => (piece.auction && phaseOf(piece.auction, now) !== "over" ? [{ piece, auction: piece.auction }] : []))
    .sort((a, b) => (a.auction.ends ?? Infinity) - (b.auction.ends ?? Infinity) || b.auction.since - a.auction.since);
}

export type Sort = "recent" | "cheap" | "dear" | "rare" | "ending" | "sold";

export function sortPieces(state: State, pieces: Piece[], sort: Sort, now: number, ranks?: Map<string, number>): Piece[] {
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
    rare: (a, b) => (ranks?.get(a.id) ?? Infinity) - (ranks?.get(b.id) ?? Infinity) || Number(a.id) - Number(b.id),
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
