import type { Address, Hex } from "viem";
import { collectionAbi, marketAbi, saduAbi, studioAbi } from "../chain/abi.ts";
import { client, deployment } from "../chain/config.ts";
import { send } from "../chain/send.ts";
import { wallet } from "../chain/wallet.ts";
import type { Offer, Piece } from "./state.ts";

export interface Named {
  piece: Piece;
  name: string;
  image?: string;
}

const market = { address: deployment.market, abi: marketAbi } as const;
const count = (things: Named[]) => (things.length === 1 ? things[0]!.name : `${things.length} pieces`);
const isAre = (things: Named[]) => (things.length === 1 ? "is" : "are");

/** Collections from the studio let the market move their pieces already. Others have to be asked once. */
async function allow(collection: Address): Promise<boolean> {
  const holder = wallet().address!;
  const allowed = await client.readContract({ address: collection, abi: collectionAbi, functionName: "isApprovedForAll", args: [holder, market.address] });
  if (allowed) return true;
  return send(
    { address: collection, abi: collectionAbi, functionName: "setApprovalForAll", args: [market.address, true] },
    { title: "Let the market move this collection for you", done: "The market may now sell for you" },
  );
}

async function allowAll(things: Named[]) {
  for (const collection of new Set(things.map((t) => t.piece.collection))) if (!(await allow(collection))) return false;
  return true;
}

export async function list(things: Named[], prices: bigint[], until: number) {
  if (!(await allowAll(things))) return false;
  const asks = things.map(({ piece }, i) => ({ collection: piece.collection, id: BigInt(piece.id), price: prices[i]!, until }));
  return send({ ...market, functionName: "list", args: [asks] }, { title: `List ${count(things)}`, done: `${count(things)} ${isAre(things)} for sale`, image: things[0]?.image });
}

export const unlist = (things: Named[]) =>
  send(
    { ...market, functionName: "unlist", args: [things.map(({ piece }) => ({ collection: piece.collection, id: BigInt(piece.id) }))] },
    { title: `Take ${count(things)} off sale`, done: `${count(things)} ${isAre(things)} no longer for sale`, image: things[0]?.image },
  );

export function buy(things: Named[]) {
  const wants = things.map(({ piece }) => ({ collection: piece.collection, id: BigInt(piece.id), most: piece.listing!.price }));
  const value = wants.reduce((sum, w) => sum + w.most, 0n);
  return send({ ...market, functionName: "buy", args: [wants], value }, { title: `Buy ${count(things)}`, done: `${count(things)} ${isAre(things)} yours`, image: things[0]?.image });
}

export const makeOffer = (collection: Address, piece: Named | undefined, name: string, amount: bigint, until: number) =>
  send(
    { ...market, functionName: "offer", args: [collection, BigInt(piece?.piece.id ?? 0), !piece, until], value: amount },
    { title: `Offer for ${piece?.name ?? `any ${name}`}`, done: "Your offer is up", image: piece?.image },
  );

export const withdrawOffer = (offer: Offer) =>
  send({ ...market, functionName: "withdrawOffer", args: [BigInt(offer.number)] }, { title: "Take back your offer", done: "The money is back in your wallet" });

export async function accept(offer: Offer, thing: Named) {
  if (!(await allow(thing.piece.collection))) return false;
  return send(
    { ...market, functionName: "accept", args: [BigInt(offer.number), BigInt(thing.piece.id)] },
    { title: `Sell ${thing.name}`, done: `${thing.name} is sold`, image: thing.image },
  );
}

export async function openAuction(thing: Named, reserve: bigint, length: number) {
  if (!(await allow(thing.piece.collection))) return false;
  return send(
    { ...market, functionName: "openAuction", args: [thing.piece.collection, BigInt(thing.piece.id), reserve, length] },
    { title: `Auction ${thing.name}`, done: `${thing.name} is up for auction`, image: thing.image },
  );
}

const onAuction = (functionName: "bid" | "settle" | "cancelAuction", title: string, done: string) => (thing: Named, value?: bigint) =>
  send(
    { ...market, functionName, args: [thing.piece.collection, BigInt(thing.piece.id)], value },
    { title: `${title} ${thing.name}`, done: `${thing.name}${done}`, image: thing.image },
  );

export const bid = onAuction("bid", "Bid on", ": you are the highest bidder");
export const settle = onAuction("settle", "Close the auction of", " went to the highest bidder");
export const cancelAuction = onAuction("cancelAuction", "Cancel the auction of", " is back in your wallet");

export const collect = (who: Address) =>
  send({ ...market, functionName: "collect", args: [who] }, { title: "Collect your money", done: "The money is in your wallet" });

export const give = (thing: Named, to: Address) =>
  send(
    { address: thing.piece.collection, abi: collectionAbi, functionName: "transferFrom", args: [wallet().address!, to, BigInt(thing.piece.id)] },
    { title: `Send ${thing.name}`, done: `${thing.name} is on its way to its new owner`, image: thing.image },
  );

export const weave = () => send({ address: deployment.sadu, abi: saduAbi, functionName: "weave", args: [] }, { title: "Weave a Sadu", done: "Your Sadu is woven" });

export interface Draft {
  name: string;
  about: string;
  image: string;
  traits: { name: string; value: string }[];
  file: Hex[];
}

export interface NewCollection {
  name: string;
  symbol: string;
  about: string;
  cover: string;
  royalty: number;
}

export const mint = (collection: Address, { file, ...work }: Draft, image?: string) =>
  send({ address: collection, abi: collectionAbi, functionName: "mint", args: [wallet().address!, work, file] }, { title: `Mint ${work.name}`, done: `${work.name} is minted`, image });

export const createAndMint = (details: NewCollection, { file, ...work }: Draft, image?: string) =>
  send(
    { address: deployment.studio, abi: studioAbi, functionName: "createAndMint", args: [{ ...details, folder: "", royalty: BigInt(details.royalty) }, work, file] },
    { title: `Open ${details.name}`, done: `${details.name} is open, with ${work.name} in it`, image },
  );
