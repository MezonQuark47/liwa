import { type Abi, type Address, BaseError, ContractFunctionRevertedError, formatEther, type Hex, UserRejectedRequestError } from "viem";
import { takeLogs } from "../market/store.ts";
import { shared } from "../ui/shared.ts";
import { chain, client } from "./config.ts";
import { refreshBalance, signer, toOurChain, wallet } from "./wallet.ts";

export type Step = "checking" | "asking" | "sent" | "done" | "failed" | "cancelled";

export interface Job {
  id: number;
  title: string;
  done: string;
  step: Step;
  since: number;
  hash?: Hex;
  problem?: string;
  needsMoney?: boolean;
  image?: string;
}

export interface Call {
  address: Address;
  abi: Abi | readonly unknown[];
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
}

const jobs = shared<Job[]>([]);
let count = 0;

function put(job: Job) {
  const all = jobs.get();
  jobs.set(all.some((j) => j.id === job.id) ? all.map((j) => (j.id === job.id ? job : j)) : [...all, job]);
}

export const useJobs = jobs.use;
export const dismiss = (id: number) => jobs.set(jobs.get().filter((job) => job.id !== id));

const PLAIN: Record<string, string> = {
  NotListed: "It was just sold or taken off sale.",
  PriceWentUp: "The seller raised the price in the meantime.",
  NotEnough: "The price changed in the meantime.",
  NothingBought: "Everything in the cart is gone or costs more now.",
  NothingSold: "None of the offers could be filled any more.",
  Expired: "The time for this is over.",
  NoOffer: "This offer was taken back.",
  WrongToken: "This offer is for another piece.",
  NoAuction: "This auction is already closed.",
  AuctionRunning: "The auction is still running.",
  AuctionOver: "The auction is over.",
  NotYours: "The piece has a new owner.",
  NotApproved: "The market may not move this piece yet.",
  Paused: "The market is paused for new trades. Taking things back still works.",
  BadTime: "Pick a time between now and 180 days from now.",
  BadPrice: "Enter a price above zero.",
  AllWoven: "All one thousand are woven.",
  EnoughForOne: "You have as many as one person may take.",
  BadCount: "Choose a number between 1 and 100.",
  WrongPrice: "The price has just changed. Try again.",
  NotYet: "It is not open yet.",
  Over: "It is over.",
  NotEnoughLeft: "There are not that many left.",
  BadTerms: "These terms do not fit together. Check the dates and the number of copies.",
  NotMoved: "This piece cannot change hands.",
  NameTaken: "Somebody has this name, or one that reads just like it.",
  BadName: "Use 2 to 30 letters, all Latin or all Arabic.",
  TooLong: "That is more text than fits.",
  TooLarge: "The picture is too large to keep on the chain.",
};

export function explain(error: unknown): { cancelled?: boolean; needsMoney?: boolean; text: string } {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return { cancelled: true, text: "Cancelled in your wallet." };
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert?.data?.errorName === "TooLow") {
      return { text: `Someone was faster. The next bid is at least ${formatEther(revert.data.args![0] as bigint)} ADI.` };
    }
    const plain = PLAIN[revert?.data?.errorName ?? ""];
    if (plain) return { text: plain };
  }
  const text = String((error as Error)?.message ?? error);
  if ((error as { code?: number })?.code === 4001 || /user rejected|user denied/i.test(text)) return { cancelled: true, text: "Cancelled in your wallet." };
  if (/insufficient funds|exceeds the balance|exceeds balance|LackOfFund|OutOfFund/i.test(text)) return { needsMoney: true, text: "There is not enough ADI in your wallet for this and its fee." };
  if (/fetch|network|timeout|timed out|HTTP request/i.test(text)) return { text: "The network did not answer. Nothing was sent, so you can try again." };
  return { text: "The chain refused this. Reload and try again." };
}

/** Runs one transaction from the question in the wallet to the result on screen. Resolves to true once it is done. */
export async function send(call: Call, words: { title: string; done: string; image?: string }): Promise<boolean> {
  let job: Job = { id: ++count, ...words, step: "checking", since: Date.now() };
  const to = (next: Partial<Job>) => put((job = { ...job, ...next }));
  to({});
  try {
    await toOurChain();
    const account = wallet().address!;
    // This fails with the same words as the transaction would, and unlike a plain call it has room for a large picture.
    const gas = await client.estimateContractGas({ ...call, account } as never);
    to({ step: "asking" });
    const hash = await signer()!.writeContract({ ...call, account, chain, gas: (gas * 5n) / 4n } as never);
    to({ step: "sent", hash });
    const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: 700, timeout: 180_000 });
    if (receipt.status !== "success") throw new Error("reverted");
    takeLogs(receipt.logs);
    void refreshBalance();
    to({ step: "done" });
    return true;
  } catch (error) {
    const { cancelled, needsMoney, text } = explain(error);
    const slow = job.step === "sent" && /timed out|timeout/i.test(String(error));
    to({ step: cancelled ? "cancelled" : "failed", needsMoney, problem: slow ? "This is taking longer than usual. It may still go through, so check the explorer before you try again." : text });
    return false;
  }
}
