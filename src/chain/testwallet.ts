import type { Address, EIP1193Provider } from "viem";
import { chain } from "./config.ts";

/** Only for the local chain, whose accounts need no signature. Pick another with localStorage "liwa/person" = 0 to 19. */
export function announce() {
  const listeners = new Map<string, Set<(value: never) => void>>();
  const ask = async (method: string, params: unknown = []) => {
    const answer = await fetch(chain.rpcUrls.default.http[0]!, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const { result, error } = (await answer.json()) as { result: unknown; error?: { message: string } };
    if (error) throw Object.assign(new Error(error.message), error);
    return result;
  };
  const account = async () => [((await ask("eth_accounts")) as Address[])[Number(localStorage.getItem("liwa/person") ?? 18)]];
  const provider = {
    request: async ({ method, params }: { method: string; params?: unknown }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return account();
      if (method === "wallet_switchEthereumChain") return null;
      if (method === "eth_sendTransaction") {
        await new Promise((resolve) => setTimeout(resolve, 500));
        if (localStorage.getItem("liwa/refuse")) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      }
      return ask(method, params);
    },
    on: (name: string, listener: (value: never) => void) => void (listeners.get(name) ?? listeners.set(name, new Set()).get(name)!).add(listener),
    removeListener: (name: string, listener: (value: never) => void) => void listeners.get(name)?.delete(listener),
  } as unknown as EIP1193Provider;
  const detail = { info: { uuid: "local", rdns: "local.test", name: "Local test wallet", icon: "" }, provider };
  window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
}
