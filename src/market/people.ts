import { type Address, isAddress } from "viem";
import { lower } from "../chain/config.ts";
import type { Person, State } from "./state.ts";

const words = (letters: string) => `[${letters}]+(?:[ .'-][${letters}]+)*`;
/** One alphabet for one name, because next to Latin letters an alef looks like an l. */
const GOOD = new RegExp(`^(?:${words("A-Za-z0-9")}|${words("\\u0621-\\u063A\\u0641-\\u064A")})$`);
const GAPS = /[ .'-]/g;
const ALIKE: Record<string, string> = { i: "l", 1: "l", 0: "o", "\u0622": "\u0627", "\u0623": "\u0627", "\u0625": "\u0627", "\u0629": "\u0647", "\u0649": "\u064A" };

/** What Names.sol reduces a name to, so that two that read alike are the same. Undefined for a name it does not take. */
export function keyOf(name: string): string | undefined {
  const letters = name.replace(GAPS, "");
  if (!GOOD.test(name) || letters.length < 2 || letters.length > 30 || /^0x/i.test(name)) return undefined;
  return [...letters.toLowerCase()].map((letter) => ALIKE[letter] ?? letter).join("");
}

/** Who goes by this name, or by one that reads like it. */
export function holderOf(state: State, name: string): Address | undefined {
  const key = keyOf(name);
  if (!key) return undefined;
  for (const [address, person] of state.people) if (keyOf(person.name) === key) return address;
  return undefined;
}

export const findPerson = (state: State, slug: string): Address | undefined =>
  isAddress(slug, { strict: false }) ? lower(slug) : holderOf(state, decodeURIComponent(slug));

/** Whom somebody means with an address or a name they typed. A mistyped address must not pass, which only one with capitals can show. */
export function readPerson(state: State, text: string): Address | undefined {
  const clean = text.trim();
  if (!/^0x/i.test(clean)) return holderOf(state, clean);
  return isAddress(clean) ? lower(clean) : undefined;
}

export function personPath(state: State, address: string): string {
  const name = state.people.get(address as Address)?.name;
  return `/u/${name ? encodeURIComponent(name.toLowerCase().replace(GAPS, "-")) : address}`;
}

/** The link somebody gave, if it is one that can be opened safely. */
export function webOf(person: Person | undefined): URL | undefined {
  const text = person?.link.trim();
  if (!text) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url : undefined;
  } catch {
    return undefined;
  }
}
