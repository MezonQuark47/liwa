/**
 * GitHub Pages knows only files, so every address of the site that is known in advance gets one.
 * Each has its own title and picture, which is what others see when somebody shares a link.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOME } from "../src/site.ts";
import { DALLAH, HOUSE } from "./house.ts";

const out = join(import.meta.dirname, "../dist");
const page = readFileSync(join(out, "index.html"), "utf8");
const sets = JSON.parse(readFileSync(join(import.meta.dirname, "../art/pieces.json"), "utf8")) as { folder: string; name: string; about: string; banner: number; pieces: { name: string }[] }[];
const safe = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function write(path: string, title: string, about: string, image: string) {
  const fields: [RegExp, string][] = [
    [/<title>.*?<\/title>/, `<title>${safe(title)}</title>`],
    [/(<meta name="description" content=").*?"/, `$1${safe(about)}"`],
    [/(<meta property="og:title" content=").*?"/, `$1${safe(title)}"`],
    [/(<meta property="og:description" content=").*?"/, `$1${safe(about)}"`],
    [/(<meta property="og:image" content=").*?"/, `$1${HOME}${image}"`],
    [/(<meta property="og:url" content=").*?"/, `$1${HOME}${path}"`],
  ];
  mkdirSync(join(out, path), { recursive: true });
  writeFileSync(join(out, path, "index.html"), fields.reduce((text, [from, to]) => text.replace(from, to), page));
}

const cover = "preview.jpg";
write("explore", "For sale, Liwa", "Everything that is for sale on Liwa right now.", cover);
write("collections", "Collections, Liwa", "Every collection on Liwa, with its cheapest price and what was traded.", cover);
write("editions", "Editions, Liwa", "One picture, many numbered copies, sold for a while or until the last one is gone.", cover);
write("activity", "Activity, Liwa", "Every sale, bid and offer, straight from ADI Chain.", cover);
write("create", "Create, Liwa", "Put a picture on ADI Chain itself, not a link to it.", cover);
write("weave", "Weave a Sadu, Liwa", "A contract that weaves in the manner of the Bedouin. One thousand cloths, free to take.", cover);
write("c/sadu", "Sadu, Liwa", "One thousand cloths, drawn thread by thread by the contract itself.", cover);
// The site reads these two pictures from the chain. The files are only for the previews.
copyFileSync(join(import.meta.dirname, "../art/fanous.webp"), join(out, "art/fanous.webp"));
copyFileSync(DALLAH.file, join(out, "art/dallah.webp"));
write("c/dallah", `${DALLAH.work.name}, Liwa`, DALLAH.work.about, "art/dallah.webp");
write("u/liwa", HOUSE.name, HOUSE.about, "art/empty-quarter/20-l.webp");
write("c/fanous", "Fanous, Liwa", "Lanterns of pierced brass, kept whole on the chain.", "art/fanous.webp");
write("c/fanous/1", "Star Lantern, Fanous", "Brass with eight-pointed stars cut out of it, lit from within.", "art/fanous.webp");
for (const set of sets) {
  write(`c/${set.folder}`, `${set.name}, Liwa`, set.about, `art/${set.folder}/${set.banner}-l.webp`);
  set.pieces.forEach((piece, i) => write(`c/${set.folder}/${i + 1}`, `${piece.name}, ${set.name}`, set.about, `art/${set.folder}/${i + 1}-l.webp`));
}
// Everything else, such as a new collection or somebody's profile.
writeFileSync(join(out, "404.html"), page);
