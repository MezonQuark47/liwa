/** Shows the explorer the source of every contract, so that anybody can read it there. */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { type Address, encodeAbiParameters, type Hex } from "viem";
import { pressAbi, studioAbi } from "../src/chain/abi.ts";
import { chain, client, deployment } from "../src/chain/config.ts";
import { deployer } from "./key.ts";

const one = [{ type: "address" }] as const;
const { address: owner } = deployer();
const collection = await client.readContract({ address: deployment.studio, abi: studioAbi, functionName: "blueprint" });
const edition = await client.readContract({ address: deployment.press, abi: pressAbi, functionName: "blueprint" });
const market = encodeAbiParameters(one, [deployment.market]);

function verify(name: string, address: Address, args: Hex) {
  const asked = ["forge.mjs", "verify-contract", address, `src/${name}.sol:${name}`, "--constructor-args", args, "--chain", String(chain.id),
    "--verifier", "blockscout", "--verifier-url", "https://blockscout.ab.testnet.adifoundation.ai/api/", "--watch"];
  return new Promise<void>((resolve) => {
    const forge = spawn(process.execPath, asked, { cwd: join(import.meta.dirname, "../contracts") });
    let said = "";
    for (const stream of [forge.stdout, forge.stderr]) stream.on("data", (text) => (said += text));
    forge.on("close", () => {
      console.log(`${name} ${address}: ${said.trim().split("\n").at(-1)}`);
      resolve();
    });
  });
}

await Promise.all([
  verify("Market", deployment.market, encodeAbiParameters([...one, ...one], [owner, owner])),
  verify("Studio", deployment.studio, market),
  verify("Sadu", deployment.sadu, market),
  verify("Collection", collection, market),
  verify("Offers", deployment.offers, market),
  verify("Press", deployment.press, market),
  verify("Edition", edition, market),
  verify("Names", deployment.names, "0x"),
]);
