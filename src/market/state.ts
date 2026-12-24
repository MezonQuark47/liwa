import type { Address, Hex } from "viem";
import type { Fact } from "./facts.ts";

export interface Listing {
  seller: Address;
  price: bigint;
  until: number;
  since: number;
}

export interface Bid {
  who: Address;
  amount: bigint;
  time: number;
}

export interface Auction {
  seller: Address;
  reserve: bigint;
  length: number;
  since: number;
  bids: Bid[];
  /** Unknown until the first bid starts the clock. */
  ends?: number;
}

export interface Offer {
  number: string;
  collection: Address;
  id: string;
  any: boolean;
  maker: Address;
  amount: bigint;
  until: number;
  since: number;
}

export type How = "listing" | "offer" | "auction";

export interface Sale {
  key: string;
  collection: Address;
  id: string;
  price: bigint;
  seller: Address;
  buyer: Address;
  how: How;
  time: number;
  tx: Hex;
}

/** Text and traits that came with the mint, and where the parts of the picture are kept. */
export interface Work {
  name: string;
  about: string;
  image: string;
  traits: { name: string; value: string }[];
  file: Address[];
}

export interface Piece {
  key: string;
  collection: Address;
  id: string;
  /** While a piece is in an auction the market holds it, but it still counts as the seller's. */
  owner: Address;
  minted: number;
  moved: number;
  listing?: Listing;
  auction?: Auction;
  sales: Sale[];
  work?: Work;
  /** The number a Sadu is drawn from. */
  seed?: Hex;
}

export type Kind = "studio" | "sadu" | "outside";

export interface Collection {
  address: Address;
  kind: Kind;
  name: string;
  symbol: string;
  about: string;
  cover: string;
  folder: string;
  artist?: Address;
  royalty: number;
  since: number;
  pieces: Map<string, Piece>;
  sales: Sale[];
  volume: bigint;
}

export type HappeningKind =
  | "create" | "mint" | "list" | "unlist" | "sale" | "transfer" | "offer" | "withdraw" | "auction" | "cancel" | "bid";

export interface Happening {
  kind: HappeningKind;
  key: string;
  time: number;
  tx: Hex;
  collection: Address;
  id?: string;
  who: Address;
  other?: Address;
  amount?: bigint;
  how?: How;
}

const NOBODY = "0x0000000000000000000000000000000000000000";
const HOWS: How[] = ["listing", "offer", "auction"];

export const keyOf = (collection: string, id: string) => `${collection}/${id}`;

/** The market as it stands, worked out from everything that has happened. */
export class State {
  collections = new Map<Address, Collection>();
  offers = new Map<string, Offer>();
  sales: Sale[] = [];
  happenings: Happening[] = [];
  owed = new Map<Address, bigint>();
  /** Holders who took the market's standing approval back, per collection. */
  refused = new Set<string>();
  fee = 100;
  paused = false;

  private readonly market: Address;
  private readonly sadu: Address;

  constructor(market: string, sadu: string) {
    this.market = market.toLowerCase() as Address;
    this.sadu = sadu.toLowerCase() as Address;
  }

  /** Facts must come in the order they happened, and all facts of one transaction together. */
  add(facts: Fact[]) {
    // A sale or an auction also moves the token. Only moves that are nothing else are shown as transfers.
    const trades = new Set<string>();
    for (const f of facts) {
      if (f.name === "Sold" || f.name === "AuctionOpened" || f.name === "AuctionClosed") {
        trades.add(`${f.tx}/${f.args.collection}/${f.args.id}`);
      }
    }
    for (const f of facts) this.apply(f, trades);
  }

  piece(collection: string, id: string): Piece | undefined {
    return this.collections.get(collection as Address)?.pieces.get(id);
  }

  private apply(f: Fact, trades: Set<string>) {
    const a = f.args as Record<string, string> & { details: Record<string, string>; work: Work; file: Address[] };
    const happen = (kind: HappeningKind, collection: string, who: string, more: Partial<Happening> = {}) =>
      this.happenings.push({
        kind, key: `${f.tx}/${f.index}`, time: f.time, tx: f.tx, collection: collection as Address, who: who as Address, ...more,
      });

    switch (f.name) {
      case "Created": {
        const d = a.details;
        this.collections.set(a.collection as Address, {
          ...this.blank(a.collection as Address, "studio", f.time),
          name: d.name!, symbol: d.symbol!, about: d.about!, cover: d.cover!, folder: d.folder!,
          artist: a.artist as Address, royalty: Number(d.royalty),
        });
        happen("create", a.collection!, a.artist!);
        break;
      }
      case "FolderChanged":
        this.collection(f.from, f.time).folder = a.folder!;
        break;
      case "Minted":
        this.touch(f.from, a.id!, f.time).work = { ...a.work, file: a.file };
        break;
      case "Woven":
        this.touch(f.from, a.id!, f.time).seed = a.seed as Hex;
        break;
      case "Transfer":
        this.move(f, a.from as Address, a.to as Address, String(a.tokenId), trades, happen);
        break;
      case "ApprovalForAll": {
        const key = `${f.from}/${a.owner}`;
        if (f.args.approved) this.refused.delete(key);
        else this.refused.add(key);
        break;
      }
      case "Listed": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        piece.listing = { seller: a.seller as Address, price: BigInt(a.price!), until: Number(a.until), since: f.time };
        if (this.collections.get(piece.collection)?.kind === "outside") piece.owner = a.seller as Address;
        happen("list", a.collection!, a.seller!, { id: a.id, amount: BigInt(a.price!) });
        break;
      }
      case "Unlisted": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        const seller = piece.listing?.seller;
        piece.listing = undefined;
        // Selling to an offer or opening an auction clears the listing too, and that is not news.
        if (seller && !trades.has(`${f.tx}/${a.collection}/${a.id}`)) happen("unlist", a.collection!, seller, { id: a.id });
        break;
      }
      case "Sold": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        const how = HOWS[Number(a.how)]!;
        const sale: Sale = {
          key: `${f.tx}/${f.index}`, collection: piece.collection, id: piece.id, price: BigInt(a.price!),
          seller: a.seller as Address, buyer: a.buyer as Address, how, time: f.time, tx: f.tx,
        };
        piece.listing = undefined;
        piece.owner = sale.buyer;
        piece.moved = f.time;
        piece.sales.push(sale);
        const collection = this.collection(piece.collection, f.time);
        collection.sales.push(sale);
        collection.volume += sale.price;
        this.sales.push(sale);
        happen("sale", a.collection!, a.buyer!, { id: a.id, other: sale.seller, amount: sale.price, how });
        break;
      }
      case "Offered": {
        this.collection(a.collection!, f.time);
        const offer: Offer = {
          number: a.number!, collection: a.collection as Address, id: a.id!, any: Boolean(f.args.any), maker: a.maker as Address,
          amount: BigInt(a.amount!), until: Number(a.until), since: f.time,
        };
        this.offers.set(offer.number, offer);
        happen("offer", offer.collection, offer.maker, { id: offer.any ? undefined : offer.id, amount: offer.amount });
        break;
      }
      case "OfferClosed": {
        const offer = this.offers.get(a.number!);
        this.offers.delete(a.number!);
        if (offer && !f.args.accepted) {
          happen("withdraw", offer.collection, offer.maker, { id: offer.any ? undefined : offer.id, amount: offer.amount });
        }
        break;
      }
      case "AuctionOpened": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        piece.listing = undefined;
        piece.owner = a.seller as Address;
        piece.auction = { seller: a.seller as Address, reserve: BigInt(a.reserve!), length: Number(a.length), since: f.time, bids: [] };
        happen("auction", a.collection!, a.seller!, { id: a.id, amount: BigInt(a.reserve!) });
        break;
      }
      case "BidPlaced": {
        const auction = this.touch(a.collection!, a.id!, f.time).auction;
        if (auction) {
          auction.bids.push({ who: a.bidder as Address, amount: BigInt(a.amount!), time: f.time });
          auction.ends = Number(a.ends);
        }
        happen("bid", a.collection!, a.bidder!, { id: a.id, amount: BigInt(a.amount!) });
        break;
      }
      case "BidReturned": {
        const auction = this.touch(a.collection!, a.id!, f.time).auction;
        if (auction) {
          auction.bids = [];
          auction.ends = undefined;
        }
        break;
      }
      case "AuctionClosed": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        const auction = piece.auction;
        piece.auction = undefined;
        if (auction && auction.bids.length === 0) happen("cancel", a.collection!, auction.seller, { id: a.id });
        break;
      }
      case "Owed":
        this.owed.set(a.who as Address, (this.owed.get(a.who as Address) ?? 0n) + BigInt(a.amount!));
        break;
      case "Collected":
        this.owed.delete(a.who as Address);
        break;
      case "FeeChanged":
        this.fee = Number(a.fee);
        break;
      case "PausedChanged":
        this.paused = Boolean(f.args.paused);
        break;
    }
  }

  private move(
    f: Fact, from: Address, to: Address, id: string, trades: Set<string>,
    happen: (kind: HappeningKind, collection: string, who: string, more?: Partial<Happening>) => void,
  ) {
    const piece = this.touch(f.from, id, f.time);
    if (from === NOBODY) {
      piece.owner = to;
      piece.minted = piece.moved = f.time;
      happen("mint", f.from, to, { id });
      return;
    }
    if (to === this.market) return;
    piece.owner = to;
    piece.moved = f.time;
    if (!trades.has(`${f.tx}/${f.from}/${id}`)) happen("transfer", f.from, from, { id, other: to });
  }

  private touch(address: string, id: string, time: number): Piece {
    const collection = this.collection(address, time);
    let piece = collection.pieces.get(id);
    if (!piece) {
      piece = { key: keyOf(collection.address, id), collection: collection.address, id, owner: NOBODY, minted: time, moved: time, sales: [] };
      collection.pieces.set(id, piece);
    }
    return piece;
  }

  private collection(address: string, time: number): Collection {
    let collection = this.collections.get(address as Address);
    if (!collection) {
      const isSadu = address === this.sadu;
      collection = this.blank(address as Address, isSadu ? "sadu" : "outside", time);
      if (isSadu) {
        Object.assign(collection, {
          name: "Sadu", symbol: "SADU",
          about: "One thousand weavings in the manner of al-sadu, the striped cloth of Bedouin tents. The contract draws every thread itself, and weaving one is free.",
        });
      }
      this.collections.set(collection.address, collection);
    }
    return collection;
  }

  private blank(address: Address, kind: Kind, since: number): Collection {
    return { address, kind, since, name: "", symbol: "", about: "", cover: "", folder: "", royalty: 0, pieces: new Map(), sales: [], volume: 0n };
  }
}

/** A listing only counts while its seller still holds the piece, the market may move it, and its time is not up. */
export function liveListing(state: State, piece: Piece, now: number): Listing | undefined {
  const listing = piece.listing;
  if (!listing || listing.until < now || listing.seller !== piece.owner || piece.auction) return undefined;
  return state.refused.has(`${piece.collection}/${listing.seller}`) ? undefined : listing;
}

export type AuctionPhase = "waiting" | "running" | "over";

export function phaseOf(auction: Auction, now: number): AuctionPhase {
  if (auction.ends === undefined) return "waiting";
  return now < auction.ends ? "running" : "over";
}

export const topBid = (auction: Auction): Bid | undefined => auction.bids.at(-1);

/** The smallest bid the contract takes: the reserve, or five percent over the last bid, rounded up. */
export function leastBid(auction: Auction): bigint {
  const top = topBid(auction);
  return top ? top.amount + (top.amount * 5n + 99n) / 100n : auction.reserve;
}
