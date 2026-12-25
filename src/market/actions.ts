import { type Address, concat, type Hex } from "viem";
import { collectionAbi, editionAbi, marketAbi, namesAbi, offersAbi, pressAbi, saduAbi, studioAbi } from "../chain/abi.ts";
import { client, deployment } from "../chain/config.ts";
import { send } from "../chain/send.ts";
import { wallet } from "../chain/wallet.ts";
import { quickCard } from "./cards.ts";
import type { Offer, Piece, State } from "./state.ts";

export interface Named {
  piece: Piece;
  name: string;
  image?: string;
}

export function named(state: State, piece: Piece): Named {
  const card = quickCard(state, piece);
  return { piece, name: card.name, image: card.small };
}

const market = { address: deployment.market, abi: marketAbi } as const;
const offers = { address: deployment.offers, abi: offersAbi } as const;
const count = (things: Named[]) => (things.length === 1 ? things[0]!.name : `${things.length} pieces`);
const isAre = (things: Named[]) => (things.length === 1 ? "is" : "are");
const have = (things: Named[]) => (things.length === 1 ? "has" : "have");

/** Collections from the studio let the market move their pieces already. Everything else has to be allowed once. */
async function allow(collection: Address, handler: Address = market.address): Promise<boolean> {
  const holder = wallet().address!;
  const allowed = await client.readContract({ address: collection, abi: collectionAbi, functionName: "isApprovedForAll", args: [holder, handler] });
  if (allowed) return true;
  return send(
    { address: collection, abi: collectionAbi, functionName: "setApprovalForAll", args: [handler, true] },
    handler === market.address
      ? { title: "Let the market move this collection for you", done: "The market may now sell for you" }
      : { title: "Allow sales to offers like this one", done: "You can now sell to such offers" },
  );
}

async function allowAll(things: Named[], handler?: Address) {
  for (const collection of new Set(things.map((t) => t.piece.collection))) if (!(await allow(collection, handler))) return false;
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

export interface Wish {
  collection: Address;
  /** What the offer is for, in words: a piece, any piece of a collection, or those with some trait. */
  name: string;
  piece?: Piece;
  marks?: Hex;
  image?: string;
}

/** One piece, or any one of a collection, goes to the market. Offers for several or for marked pieces have a contract of their own. */
export function makeOffer({ collection, name, piece, marks, image }: Wish, price: bigint, pieces: number, until: number) {
  const words = { title: `Offer for ${name}`, done: "Your offer is up", image };
  if (pieces === 1 && !marks) return send({ ...market, functionName: "offer", args: [collection, BigInt(piece?.id ?? 0), !piece, until], value: price }, words);
  return send({ ...offers, functionName: "ask", args: [collection, price, pieces, until, marks ?? "0x"], value: price * BigInt(pieces) }, words);
}

export const withdrawOffer = (offer: Offer) =>
  send(
    offer.at === "market" ? { ...market, functionName: "withdrawOffer", args: [BigInt(offer.number)] } : { ...offers, functionName: "withdraw", args: [BigInt(offer.number)] },
    { title: "Take back your offer", done: "The money is back in your wallet" },
  );

/** Sells pieces to open offers. The market takes them one at a time, the other contract all at once. */
export async function sellTo(pairs: { thing: Named; offer: Offer }[]) {
  const single = pairs.filter(({ offer }) => offer.at === "market");
  const rest = pairs.filter(({ offer }) => offer.at === "offers");
  for (const { thing, offer } of single) {
    if (!(await allow(thing.piece.collection))) return false;
    const call = { ...market, functionName: "accept", args: [BigInt(offer.number), BigInt(thing.piece.id)] };
    if (!(await send(call, { title: `Sell ${thing.name}`, done: `${thing.name} is sold`, image: thing.image }))) return false;
  }
  if (rest.length === 0) return true;
  const things = rest.map(({ thing }) => thing);
  if (!(await allowAll(things, offers.address))) return false;
  return send(
    { ...offers, functionName: "sell", args: [rest.map(({ thing, offer }) => ({ number: BigInt(offer.number), id: BigInt(thing.piece.id) }))] },
    { title: `Sell ${count(things)}`, done: `${count(things)} ${have(things)} been sold`, image: things[0]?.image },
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

/** Money that could not be delivered waits in the contract that tried. */
export const collect = (holder: Address, who: Address) =>
  send({ address: holder, abi: marketAbi, functionName: "collect", args: [who] }, { title: "Collect your money", done: "The money is in your wallet" });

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

export interface Terms {
  price: bigint;
  from: number;
  until: number;
  copies: number;
  each: number;
}

/** Invited people can start as soon as the edition is on the chain. */
export interface Early {
  price: bigint;
  each: number;
  guests: Address[];
}

export const openEdition = ({ file, ...work }: Draft, royalty: number, terms: Terms, early: Early | undefined, image?: string) =>
  send(
    {
      address: deployment.press, abi: pressAbi, functionName: "open",
      args: [work, file, BigInt(royalty), terms, { price: early?.price ?? 0n, from: 0, each: early?.each ?? 0 }, early ? concat(early.guests) : "0x"],
    },
    { title: `Open the edition ${work.name}`, done: `${work.name} is on the chain`, image },
  );

export const takeCopies = (edition: Address, name: string, pieces: number, seat: number, value: bigint, image?: string) =>
  send(
    { address: edition, abi: editionAbi, functionName: "take", args: [BigInt(pieces), BigInt(seat)], value },
    { title: pieces === 1 ? `Take a copy of ${name}` : `Take ${pieces} copies of ${name}`, done: pieces === 1 ? `A copy of ${name} is yours` : `${pieces} copies of ${name} are yours`, image },
  );

export const closeEdition = (edition: Address, name: string, image?: string) =>
  send({ address: edition, abi: editionAbi, functionName: "close", args: [] }, { title: `End the edition ${name}`, done: `There will be no more copies of ${name}`, image });

export const introduce = (name: string, about: string, link: string, picture: Piece | undefined) =>
  send(
    { address: deployment.names, abi: namesAbi, functionName: "introduce", args: [name, about, link, picture?.collection ?? "0x0000000000000000000000000000000000000000", BigInt(picture?.id ?? 0)] },
    { title: "Save your page", done: name ? `You go by ${name} now` : "Your page is saved" },
  );
