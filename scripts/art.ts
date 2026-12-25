/** Turns the renders in art/out into the pictures and metadata files the site serves. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { HOME } from "../src/site.ts";
import { type Look, lookOf } from "./colour.ts";

interface Set {
  folder: string;
  name: string;
  about: string;
  traits: string[];
  pieces: { name: string; traits: string[] }[];
}

const SIZES = [
  { name: "s", width: 480, quality: 80 },
  { name: "m", width: 960, quality: 82 },
  { name: "l", width: 1440, quality: 86 },
];

const root = join(import.meta.dirname, "..");
const sets = JSON.parse(readFileSync(join(root, "art/pieces.json"), "utf8")) as Set[];
const wanted = process.argv[2];
const file = join(root, "src/art.json");
const looks: Record<string, Look[]> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

for (const set of sets) {
  if (wanted && wanted !== set.folder) continue;
  const out = join(root, "public/art", set.folder);
  mkdirSync(out, { recursive: true });
  looks[set.folder] = await Promise.all(
    set.pieces.map(async (piece, i) => {
      const id = i + 1;
      const render = join(root, "art/out", set.folder, `${id}.png`);
      const card = {
        name: piece.name,
        description: set.about,
        image: `${HOME}art/${set.folder}/${id}-l.webp`,
        attributes: set.traits.map((trait_type, k) => ({ trait_type, value: piece.traits[k]! })),
      };
      writeFileSync(join(out, `${id}.json`), JSON.stringify(card, null, 2) + "\n");
      for (const size of SIZES) {
        await sharp(render).resize(size.width).webp({ quality: size.quality, effort: 6 }).toFile(join(out, `${id}-${size.name}.webp`));
      }
      return lookOf(render);
    }),
  );
  console.log(set.name, set.pieces.length, "pieces");
}
writeFileSync(file, JSON.stringify(looks, null, 1) + "\n");

// These two are kept on the chain. The lantern has to fit into three contracts, the coffee pot into two.
for (const { name, width, quality } of [{ name: "fanous", width: 1400, quality: 78 }, { name: "dallah", width: 1200, quality: 64 }]) {
  if (!wanted || wanted === name) await sharp(join(root, `art/out/${name}.png`)).resize(width).webp({ quality, effort: 6 }).toFile(join(root, `art/${name}.webp`));
}
