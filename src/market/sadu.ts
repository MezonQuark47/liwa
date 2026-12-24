import type { Hex } from "viem";
import type { Trait } from "./cards.ts";

const PALETTES = [
  ["Madder", "#9b1f1b"], ["Henna", "#c2541d"], ["Indigo", "#223a86"], ["Saffron", "#dc9a1c"], ["Pearl", "#e6dccb"],
  ["Night", "#1b2350"], ["Ghaf", "#55652f"], ["Gulf", "#157a80"], ["Date", "#5a2f1d"], ["Rose", "#c4485a"],
] as const;
const FIGURES = ["Palm", "Diamond", "Comb", "Star", "Falcon", "Ram", "Scorpion", "Eye", "Tent", "Hourglass"];
const WIDTHS = [6, 8, 7, 5, 8];

/** What the contract will say about a cloth, found by throwing the same dice in the same order as Sadu.sol does. */
export function clothFrom(seed: Hex): { color: string; traits: Trait[] } {
  let luck = BigInt(seed);
  const roll = (sides: number) => {
    const number = Number(luck % BigInt(sides));
    luck /= BigInt(sides);
    return number;
  };

  const [palette, color] = PALETTES[roll(10)]!;
  const [first, second] = [roll(10), roll(10)];
  let bands = 0;
  for (let x = 35; x > 4; ) {
    const plain = bands % 2 === 1;
    const wide = plain ? 2 + roll(5) : WIDTHS[roll(5)]!;
    if (wide > x) break;
    x -= wide;
    bands++;
    roll(4);
    if (!plain) roll(3);
    if (x > 0) x--;
  }
  const alone = roll(3) === 0 || first === second;

  return {
    color,
    traits: [
      { name: "Palette", value: palette },
      { name: "Figure", value: FIGURES[first]! },
      { name: "Second figure", value: alone ? "None" : FIGURES[second]! },
      { name: "Bands", value: String(bands) },
    ],
  };
}
