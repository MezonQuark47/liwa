/** Pieces of other contracts in somebody's wallet. Only the explorer keeps such a list, and it lets anybody ask. */
import type { Address } from "viem";
import { chain, lower } from "../chain/config.ts";
import { safeLink } from "./cards.ts";
import type { State } from "./state.ts";
import { tidyName } from "./tidy.ts";

export interface Found {
  collection: Address;
  id: string;
  name: string;
  set: string;
  picture?: string;
}

interface Answer {
  items: {
    id: string;
    image_url: string | null;
    metadata: { name?: unknown } | null;
    token: { address_hash: string; name: string | null };
  }[];
  next_page_params: Record<string, string | number> | null;
}

const PAGES = 4;

export async function piecesElsewhere(owner: Address): Promise<Found[]> {
  const found: Found[] = [];
  let next: Answer["next_page_params"] = {};
  for (let page = 0; next && page < PAGES; page++) {
    const query = new URLSearchParams({ type: "ERC-721", ...Object.fromEntries(Object.entries(next).map(([k, v]) => [k, String(v)])) });
    const reply = await fetch(`${chain.blockExplorers.default.url}/api/v2/addresses/${owner}/nft?${query}`);
    if (!reply.ok) throw new Error(String(reply.status));
    const answer = (await reply.json()) as Answer;
    for (const { id, image_url, metadata, token } of answer.items) {
      const set = tidyName(token.name ?? "") || "Unnamed";
      found.push({
        collection: lower(token.address_hash), id, set,
        name: (typeof metadata?.name === "string" && tidyName(metadata.name)) || `${set} #${id.length > 12 ? `${id.slice(0, 8)}…` : id}`,
        picture: image_url ? safeLink(image_url) : undefined,
      });
    }
    next = answer.next_page_params;
  }
  return found;
}

/** What the market does not know yet. Pieces that were offered here before are shown with the others. */
export const unknown = (state: State, found: Found[]) => found.filter((f) => !state.piece(f.collection, f.id));
