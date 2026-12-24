/** The key that deploys the contracts. Made here, kept in .keys, which git does not see. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const file = join(import.meta.dirname, "../.keys/deployer");

export function deployer() {
  if (!existsSync(file)) {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, generatePrivateKey(), { mode: 0o600, flag: "wx" });
  }
  return privateKeyToAccount(readFileSync(file, "utf8").trim() as Hex);
}

if (import.meta.main) console.log(deployer().address);
