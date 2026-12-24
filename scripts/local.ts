/** Runs the whole market on this computer: a chain with a month of trading behind it, and the site on top. */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { connect, deploy, playMonth, startAnvil } from "./chain.ts";

const PORT = 8599;
const DAYS = 30;
const anvil = startAnvil(PORT, Math.floor(Date.now() / 1000) - (DAYS + 1) * 86_400);
const stop = () => anvil.kill();
process.on("exit", stop);
process.on("SIGINT", () => process.exit());

const client = connect(PORT);
const local = await deploy(client, `http://127.0.0.1:${PORT}`);
const started = Date.now();
await playMonth(client, local, { days: DAYS });
console.log(`A month of trading, ${await client.getBlockNumber()} blocks, played in ${((Date.now() - started) / 1000).toFixed(1)} s`);
await client.setIntervalMining({ interval: 2 });

const vite = join(import.meta.dirname, "../node_modules/vite/bin/vite.js");
const site = spawn(process.execPath, [vite, "--port", "5199", "--strictPort", "--open"], {
  stdio: "inherit",
  env: { ...process.env, VITE_LOCAL: JSON.stringify(local) },
});
site.on("exit", () => process.exit());
