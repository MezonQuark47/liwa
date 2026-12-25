/** Who the house is and what its own edition says, for the test network and for the local chain alike. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, type Hex } from "viem";
import { PART } from "../src/market/picture.ts";

export const HOUSE = { name: "Liwa", about: "The house collections of this market." };

export const DALLAH = {
  work: { name: "Dallah", about: "The pot that coffee is poured from when guests come, on the ledge of a courtyard in the morning. A small cup, filled to a third, and it is never the last.", image: "image/webp", traits: [] },
  file: join(import.meta.dirname, "../art/dallah.webp"),
  royalty: 500n,
  price: "0.1",
  copies: 300,
  each: 5,
};

/** Cuts a picture into pieces that each fit in one contract. */
export function partsOf(file: string): Hex[] {
  const picture = readFileSync(file);
  return Array.from({ length: Math.ceil(picture.length / PART) }, (_, i) => bytesToHex(picture.subarray(i * PART, (i + 1) * PART)));
}
