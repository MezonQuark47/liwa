import type { Address } from "viem";
import { shared } from "../ui/shared.ts";
import { type Happening, type Offer, type Piece, phaseOf, type State, topBid } from "./state.ts";
import { allPieces, bundle } from "./view.ts";

export type NewsKind = "sold" | "accepted" | "won" | "outbid" | "bid" | "offer" | "sent" | "taken" | "wanted" | "fresh";

export interface News {
  kind: NewsKind;
  same: Happening[];
}

const MOST = 60;

/** What a happening means to somebody, if it means anything. Their own doings are not news to them. */
function meaning(h: Happening, me: Address, liked: ReadonlySet<string>): NewsKind | undefined {
  if (h.kind === "sale") {
    if (h.who === me) return h.how === "offer" ? "accepted" : h.how === "auction" ? "won" : undefined;
    return h.other === me && h.how !== "offer" ? "sold" : undefined;
  }
  if (h.who === me) return undefined;
  if (h.kind === "bid") return h.before === me ? "outbid" : h.other === me ? "bid" : undefined;
  if (h.kind === "offer") return h.other === me ? "offer" : undefined;
  if (h.kind === "transfer") return h.other === me ? "sent" : undefined;
  if (h.kind === "mint") return h.other === me ? "taken" : liked.has(h.collection) && !h.count ? "fresh" : undefined;
  if (h.kind === "list" || h.kind === "auction") return liked.has(`${h.collection}/${h.id}`) ? "wanted" : undefined;
  return undefined;
}

/** The latest first. */
export function newsFor(state: State, me: Address, liked: ReadonlySet<string>): News[] {
  const found: { h: Happening; kind: NewsKind }[] = [];
  for (let i = state.happenings.length - 1; i >= 0 && found.length < MOST; i--) {
    const h = state.happenings[i]!;
    const kind = meaning(h, me, liked);
    if (kind) found.push({ h, kind });
  }
  const kinds = new Map(found.map(({ h, kind }) => [h, kind]));
  return bundle(found.map(({ h }) => h)).map((same) => ({ kind: kinds.get(same[0]!)!, same }));
}

export interface Due {
  /** Auctions that are over and wait for somebody to close them. */
  over: { piece: Piece; won: boolean }[];
  /** Offers that ran out with the money still in them. */
  old: Offer[];
}

/** Things that wait for somebody: money in old offers, and auctions that are over. */
export function dueFor(state: State, me: Address, now: number): Due {
  const over = allPieces(state).flatMap((piece) => {
    const { auction } = piece;
    if (!auction || phaseOf(auction, now) !== "over") return [];
    const won = topBid(auction)?.who === me;
    return won || auction.seller === me ? [{ piece, won }] : [];
  });
  return { over, old: [...state.offers.values()].filter((o) => o.maker === me && o.until < now) };
}

const seenKey = (me: string) => `liwa/seen/${me}`;
const looked = shared(0);

/** When somebody last looked at their news. */
export function useSeen(me: string | undefined): number {
  looked.use();
  return me ? Number(localStorage.getItem(seenKey(me)) ?? 0) : 0;
}

export function markSeen(me: string, time: number) {
  localStorage.setItem(seenKey(me), String(time));
  looked.set(looked.get() + 1);
}
