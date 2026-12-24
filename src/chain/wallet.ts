import { type Address, createWalletClient, custom, type EIP1193Provider, numberToHex } from "viem";
import { shared } from "../ui/shared.ts";
import { chain, client, isLocal, lower } from "./config.ts";

export interface Wallet {
  id: string;
  name: string;
  icon: string;
  provider: EIP1193Provider;
}

interface Session {
  wallets: Wallet[];
  wallet?: Wallet;
  address?: Address;
  chainId?: number;
  balance?: bigint;
  asking?: string;
  problem?: string;
}

const LAST = "liwa/wallet";
const session = shared<Session>({ wallets: [] });
const change = (next: Partial<Session>) => session.set({ ...session.get(), ...next });

export const useWallet = session.use;
export const wallet = session.get;

let stopWatching = () => {};

async function use(chosen: Wallet, address: Address) {
  stopWatching();
  const { provider } = chosen;
  const onAccounts = (accounts: Address[]) => {
    if (accounts[0]) {
      change({ address: lower(accounts[0]), balance: undefined });
      void refreshBalance();
    } else disconnect();
  };
  const onChain = (id: string) => change({ chainId: Number(id) });
  provider.on("accountsChanged", onAccounts);
  provider.on("chainChanged", onChain);
  stopWatching = () => {
    provider.removeListener("accountsChanged", onAccounts);
    provider.removeListener("chainChanged", onChain);
  };
  localStorage.setItem(LAST, chosen.id);
  change({ wallet: chosen, address: lower(address), chainId: Number(await provider.request({ method: "eth_chainId" })), asking: undefined, problem: undefined });
  void refreshBalance();
}

export async function connect(chosen: Wallet) {
  change({ asking: chosen.id, problem: undefined });
  try {
    const [address] = await chosen.provider.request({ method: "eth_requestAccounts" });
    if (!address) throw new Error("no account");
    await use(chosen, address);
    await toOurChain().catch(() => {});
  } catch (error) {
    const code = (error as { code?: number }).code;
    change({
      asking: undefined,
      problem:
        code === 4001 ? "You closed the request in your wallet."
        : code === -32002 ? "Your wallet is already asking. Open it to answer."
        : "The wallet did not answer. Open it and try again.",
    });
  }
}

export function disconnect() {
  stopWatching();
  stopWatching = () => {};
  localStorage.removeItem(LAST);
  change({ wallet: undefined, address: undefined, chainId: undefined, balance: undefined });
}

export async function refreshBalance() {
  const { address } = session.get();
  if (!address) return;
  try {
    const balance = await client.getBalance({ address });
    if (session.get().address === address) change({ balance });
  } catch {
    // The next refresh will tell.
  }
}

/** Asks the wallet to use ADI Chain, and to add it first if it does not know it. */
export async function toOurChain() {
  const provider = session.get().wallet?.provider;
  if (!provider || session.get().chainId === chain.id) return;
  const chainId = numberToHex(chain.id);
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    if ((error as { code?: number }).code === 4001) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId, chainName: chain.name, nativeCurrency: chain.nativeCurrency,
        rpcUrls: [...chain.rpcUrls.default.http], blockExplorerUrls: [chain.blockExplorers.default.url],
      }],
    });
  }
  change({ chainId: Number(await provider.request({ method: "eth_chainId" })) });
}

export function signer() {
  const { wallet: chosen, address } = session.get();
  if (!chosen || !address) return undefined;
  return createWalletClient({ account: address, chain, transport: custom(chosen.provider) });
}

function meet(found: Wallet) {
  if (session.get().wallets.some((w) => w.id === found.id)) return;
  change({ wallets: [...session.get().wallets, found] });
  if (localStorage.getItem(LAST) !== found.id || session.get().address) return;
  // Someone who has been here before is let in without a question.
  void found.provider.request({ method: "eth_accounts" }).then((accounts) => accounts[0] && use(found, accounts[0])).catch(() => {});
}

window.addEventListener("eip6963:announceProvider", (event) => {
  const { info, provider } = (event as CustomEvent<{ info: { rdns: string; name: string; icon: string }; provider: EIP1193Provider }>).detail;
  meet({ id: info.rdns, name: info.name, icon: info.icon, provider });
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

// Older wallets do not announce themselves.
setTimeout(() => {
  const old = (window as { ethereum?: EIP1193Provider }).ethereum;
  if (old && session.get().wallets.length === 0) meet({ id: "injected", name: "Browser wallet", icon: "", provider: old });
}, 600);

if (import.meta.env.VITE_LOCAL && isLocal) void import("./testwallet.ts").then((m) => m.announce());

setInterval(() => document.visibilityState === "visible" && void refreshBalance(), 20_000);
