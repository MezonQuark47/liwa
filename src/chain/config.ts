import { type Address, createPublicClient, defineChain, http } from "viem";
import live from "./live.json" with { type: "json" };

interface Deployment {
  market: Address;
  studio: Address;
  sadu: Address;
  /** The block the market was deployed in. Nothing before it matters to us. */
  block: number;
  /** Our own collections, shown first and marked as such. */
  house: Address[];
  /** A lantern of ours whose picture is kept whole on the chain. */
  fanous?: Address;
}

/** Set by scripts/local.ts, which runs the whole market on this computer. */
const local = import.meta.env?.VITE_LOCAL ? (JSON.parse(import.meta.env.VITE_LOCAL) as Deployment & { rpc: string }) : undefined;

export const isLocal = local !== undefined;
/** scripts/deploy.ts writes live.json. */
export const deployment = local ?? (live as Deployment);

export const chain = defineChain({
  id: 99999,
  name: "ADI Chain Testnet",
  nativeCurrency: { name: "ADI", symbol: "ADI", decimals: 18 },
  rpcUrls: { default: { http: [local?.rpc ?? "https://rpc.ab.testnet.adifoundation.ai"] } },
  blockExplorers: { default: { name: "ADI Explorer", url: "https://blockscout.ab.testnet.adifoundation.ai" } },
  testnet: true,
});

export const FAUCET = "https://faucet.ab.testnet.adifoundation.ai";

export const client = createPublicClient({
  chain,
  transport: http(undefined, { batch: { batchSize: 20, wait: 8 }, retryCount: 3, retryDelay: 400, timeout: 20_000 }),
});

export const lower = (address: string) => address.toLowerCase() as Address;
export const explorer = (kind: "tx" | "address" | "token", value: string) => `${chain.blockExplorers.default.url}/${kind}/${value}`;
