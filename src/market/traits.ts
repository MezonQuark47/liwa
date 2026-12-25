import type { Hex } from "viem";
import { quickCard } from "./cards.ts";
import type { Collection, Piece, State } from "./state.ts";

export interface Sorted {
  /** For every trait its values, and the pieces that have each of them. */
  groups: Map<string, Map<string, Piece[]>>;
  /** The place of each piece by rarity, 1 for the rarest. Empty where rarity says nothing. */
  ranks: Map<string, number>;
}

/** With fewer pieces than this everything is rare. */
const ENOUGH = 5;
const known = new WeakMap<Collection, Sorted & { size: number }>();

/** Sorts a collection by its traits. The work is done again only after new pieces came in. */
export function sortTraits(state: State, collection: Collection): Sorted {
  const { size } = collection.pieces;
  const done = known.get(collection);
  // What pieces from elsewhere say about themselves comes in later, one by one.
  if (done?.size === size && collection.kind !== "outside") return done;

  const groups: Sorted["groups"] = new Map();
  if (collection.kind !== "edition") {
    for (const piece of collection.pieces.values()) {
      for (const { name, value } of quickCard(state, piece).traits) {
        const values = groups.get(name) ?? new Map<string, Piece[]>();
        groups.set(name, values.set(value, [...(values.get(value) ?? []), piece]));
      }
    }
  }
  const sorted = { groups, ranks: size < ENOUGH || collection.kind === "outside" ? new Map<string, number>() : rank(collection, groups), size };
  known.set(collection, sorted);
  return sorted;
}

/** A trait counts for more the fewer pieces share it, and having none of a trait counts as a value too. */
function rank(collection: Collection, groups: Sorted["groups"]): Map<string, number> {
  if (groups.size === 0) return new Map();
  const total = collection.pieces.size;
  const scores = new Map([...collection.pieces.keys()].map((id) => [id, 0]));
  for (const values of groups.values()) {
    const without = new Set(scores.keys());
    const score = (id: string, count: number) => scores.set(id, scores.get(id)! - Math.log2(count / total));
    for (const pieces of values.values()) {
      for (const { id } of pieces) {
        without.delete(id);
        score(id, pieces.length);
      }
    }
    for (const id of without) score(id, without.size);
  }
  const order = [...scores].sort((a, b) => b[1] - a[1]);
  const ranks = new Map<string, number>();
  order.forEach(([id, score], i) => {
    const [before, above] = order[i - 1] ?? [];
    ranks.set(id, before !== undefined && above! - score < 1e-9 ? ranks.get(before)! : i + 1);
  });
  return ranks;
}

export interface Target {
  name: string;
  value: string;
}

/** What the marked pieces of an offer have in common, which is the trait it was made for. */
export function markedTrait(state: State, collection: Collection, marks: Hex): Target | undefined {
  const ids: string[] = [];
  for (let i = 2; i < marks.length; i += 2) {
    const byte = Number.parseInt(marks.slice(i, i + 2), 16);
    for (let bit = 0; bit < 8; bit++) if ((byte >> bit) & 1) ids.push(String((i / 2 - 1) * 8 + bit));
  }
  let best: (Target & { count: number }) | undefined;
  for (const [name, values] of sortTraits(state, collection).groups) {
    for (const [value, pieces] of values) {
      const have = new Set(pieces.map((p) => p.id));
      if (ids.every((id) => have.has(id)) && (!best || pieces.length < best.count)) best = { name, value, count: pieces.length };
    }
  }
  return best;
}
