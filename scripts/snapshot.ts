/** Writes down everything that has happened so far, so a first visit does not have to read the whole chain. */
import { writeFileSync } from "node:fs";
import { client, deployment, era } from "../src/chain/config.ts";
import { readMarket } from "../src/market/facts.ts";
import type { Snapshot } from "../src/market/store.ts";

const file = process.argv[2] ?? "dist/snapshot.json";
if (deployment.block === 0) {
  console.log("Nothing is deployed yet, so there is nothing to write down");
} else {
  // A few blocks behind the tip, where nothing changes any more.
  const block = Number(await client.getBlockNumber()) - 5;
  const facts = await readMarket(deployment.block, block, []);
  facts.sort((a, b) => a.block - b.block || a.index - b.index);
  const text = JSON.stringify({ era, block, facts } satisfies Snapshot);
  writeFileSync(file, text);
  console.log(`${facts.length} events up to block ${block}, ${Math.round(text.length / 1024)} KB`);
}
