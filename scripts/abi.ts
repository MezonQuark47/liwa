/** Copies what the site needs to know about the contracts from Foundry's output. Run after changing a contract. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const clean = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(clean);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "internalType").map(([key, v]) => [key, clean(v)]));
};

let text = "// Written by scripts/abi.ts.\n";
for (const name of ["Market", "Offers", "Studio", "Collection", "Press", "Edition", "Sadu", "Names"]) {
  const { abi } = JSON.parse(readFileSync(join(root, `contracts/out/${name}.sol/${name}.json`), "utf8"));
  text += `\nexport const ${name.toLowerCase()}Abi = ${JSON.stringify(clean(abi))} as const;\n`;
}
writeFileSync(join(root, "src/chain/abi.ts"), text);
