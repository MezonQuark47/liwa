import { deployment } from "../chain/config.ts";
import { shared } from "../ui/shared.ts";

/** Pieces and collections somebody wants to find again. They stay in this browser and nobody else sees them. */
const KEY = `liwa/liked/${deployment.market}`;
const liked = shared<ReadonlySet<string>>(new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]));

export const useLiked = liked.use;

export function like(key: string) {
  const next = new Set(liked.get());
  if (!next.delete(key)) next.add(key);
  localStorage.setItem(KEY, JSON.stringify([...next]));
  liked.set(next);
}
