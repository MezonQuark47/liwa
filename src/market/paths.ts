import { deployment, lower } from "../chain/config.ts";
import { HOME } from "../site.ts";
import type { Collection, Piece, State } from "./state.ts";

const ART = `${HOME}art/`;

/** Our own collections have a short address on the site, all others are known by their contract. */
export function slugOf(collection: Collection): string {
  if (collection.kind === "sadu") return "sadu";
  if (collection.address === deployment.fanous) return "fanous";
  if (deployment.editions?.includes(collection.address)) return collection.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  if (deployment.house.includes(collection.address) && collection.folder.startsWith(ART)) return collection.folder.slice(ART.length, -1);
  return collection.address;
}

export const pathOf = (collection: Collection) => `/c/${slugOf(collection)}`;

export function piecePath(state: State, piece: Pick<Piece, "collection" | "id">) {
  const collection = state.collections.get(piece.collection);
  return `/c/${collection ? slugOf(collection) : piece.collection}/${piece.id}`;
}

export function findCollection(state: State, slug: string): Collection | undefined {
  return state.collections.get(lower(slug)) ?? [...state.collections.values()].find((c) => slugOf(c) === slug);
}
