import type { Address, Hex } from "viem";
import type { Fact } from "./facts.ts";
import { tidy, tidyAbout, tidyName, tidyWork } from "./tidy.ts";

export interface Listing {
  seller: Address;
  price: bigint;
  until: number;
  since: number;
  /** When it was sold, taken off sale or given a new price. */
  gone?: number;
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
  key: string;
  /** The market keeps offers for a single piece, the other contract those for several or for marked ones. */
  at: "market" | "offers";
  number: string;
  collection: Address;
  id: string;
  any: boolean;
  /** One bit for each piece that will do, when not every piece will. */
  marks?: Hex;
  /** How many pieces are still wanted at this price. */
  left: number;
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
  /** Set for editions, where every copy shows the same picture. */
  shared?: Address;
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

export interface Edition {
  work: Work;
  price: bigint;
  from: number;
  /** Zero when only the last copy ends it. */
  until: number;
  /** Zero when only the time ends it. */
  copies: number;
  /** The most for one person, zero for no limit. */
  each: number;
  /** Invited people may start before the others, on terms of their own. */
  early?: { price: bigint; from: number; each: number; guests: Address };
  taken: Map<Address, number>;
  /** What the market keeps of every payment, in hundredths of a percent. */
  fee: number;
}

export type Kind = "studio" | "edition" | "sadu" | "outside";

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
  /** Every price that was ever asked, for the history of the cheapest one. */
  asked: Listing[];
  edition?: Edition;
}

export interface Person {
  name: string;
  about: string;
  link: string;
  picture?: { collection: Address; id: string };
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
  /** The other side: who sold, who was sent something, or whose piece was bid on. */
  other?: Address;
  /** Who had the highest bid until then. */
  before?: Address;
  amount?: bigint;
  count?: number;
  marks?: Hex;
  how?: How;
}

export interface Contracts {
  market: string;
  offers: string;
  sadu: string;
}

const NOBODY = "0x0000000000000000000000000000000000000000";
const HOWS: How[] = ["listing", "offer", "auction"];

export const keyOf = (collection: string, id: string) => `${collection}/${id}`;

type Happen = (kind: HappeningKind, collection: string, who: string, more?: Partial<Happening>) => void;

/** The market as it stands, worked out from everything that has happened. */
export class State {
  collections = new Map<Address, Collection>();
  offers = new Map<string, Offer>();
  sales: Sale[] = [];
  happenings: Happening[] = [];
  people = new Map<Address, Person>();
  /** Money that could not be delivered, by the contract that holds it and the person it belongs to. */
  owed = new Map<string, bigint>();
  /** Holders who took the market's standing approval back, per collection. */
  refused = new Set<string>();
  fee = 100;
  paused = false;

  private readonly market: Address;
  private readonly sadu: Address;
  private readonly handlers: Set<string>;

  constructor({ market, offers, sadu }: Contracts) {
    this.market = market.toLowerCase() as Address;
    this.sadu = sadu.toLowerCase() as Address;
    this.handlers = new Set([this.market, offers.toLowerCase()]);
  }

  /** Facts must come in the order they happened, and all facts of one transaction together. */
  add(facts: Fact[]) {
    // A sale or an auction also moves the token. Only moves that are nothing else are shown as transfers.
    const trades = new Set<string>();
    for (const f of facts) {
      if (f.name === "Sold" || f.name === "Matched" || f.name === "AuctionOpened" || f.name === "AuctionClosed") {
        trades.add(`${f.tx}/${f.args.collection}/${f.args.id}`);
      }
    }
    for (const f of facts) this.apply(f, trades);
  }

  piece(collection: string, id: string): Piece | undefined {
    return this.collections.get(collection as Address)?.pieces.get(id);
  }

  /** A piece of somebody else's contract that was never offered here, so no event tells us about it. */
  welcome(collection: Address, id: string, owner: Address, now: number) {
    this.touch(collection, id, now).owner = owner;
  }

  private apply(f: Fact, trades: Set<string>) {
    const a = f.args as Record<string, string> & { details: Record<string, string>; work: Work; file: Address[] };
    const happen: Happen = (kind, collection, who, more = {}) =>
      this.happenings.push({
        kind, key: `${f.tx}/${f.index}`, time: f.time, tx: f.tx, collection: collection as Address, who: who as Address, ...more,
      });

    switch (f.name) {
      case "Created": {
        const d = a.details;
        this.collections.set(a.collection as Address, {
          ...this.blank(a.collection as Address, "studio", f.time),
          name: tidyName(d.name!), symbol: tidy(d.symbol!, 20), about: tidyAbout(d.about!), cover: d.cover!, folder: d.folder!,
          artist: a.artist as Address, royalty: Number(d.royalty),
        });
        happen("create", a.collection!, a.artist!);
        break;
      }
      case "Opened": {
        const { terms, early } = f.args as { terms: Record<string, string>; early: Record<string, string> };
        const address = a.edition as Address;
        const work = { ...tidyWork(a.work), file: a.file, shared: address };
        this.collections.set(address, {
          ...this.blank(address, "edition", f.time),
          name: work.name, symbol: "EDITION", about: work.about, artist: a.artist as Address, royalty: Number(a.royalty),
          edition: {
            work, price: BigInt(terms.price!), from: Number(terms.from), until: Number(terms.until), copies: Number(terms.copies), each: Number(terms.each),
            early: a.guests === NOBODY ? undefined : { price: BigInt(early.price!), from: Math.max(Number(early.from), f.time), each: Number(early.each), guests: a.guests as Address },
            taken: new Map(), fee: this.fee,
          },
        });
        happen("create", address, a.artist!);
        break;
      }
      case "Taken": {
        const edition = this.collections.get(f.from)?.edition;
        if (!edition) break;
        const who = a.who as Address;
        edition.taken.set(who, (edition.taken.get(who) ?? 0) + Number(a.count));
        happen("mint", f.from, who, { id: a.first, count: Number(a.count), amount: BigInt(a.paid!) || undefined, other: this.collections.get(f.from)!.artist });
        break;
      }
      case "Closed": {
        const edition = this.collections.get(f.from)?.edition;
        if (edition) edition.until = f.time;
        break;
      }
      case "FolderChanged":
        this.collection(f.from, f.time).folder = a.folder!;
        break;
      case "Minted":
        this.touch(f.from, a.id!, f.time).work = { ...tidyWork(a.work), file: a.file };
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
        this.endListing(piece, f.time);
        piece.listing = { seller: a.seller as Address, price: BigInt(a.price!), until: Number(a.until), since: f.time };
        const collection = this.collections.get(piece.collection)!;
        collection.asked.push(piece.listing);
        if (collection.kind === "outside") piece.owner = a.seller as Address;
        happen("list", a.collection!, a.seller!, { id: a.id, amount: BigInt(a.price!) });
        break;
      }
      case "Unlisted": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        const seller = piece.listing?.seller;
        this.endListing(piece, f.time);
        // Selling to an offer or opening an auction clears the listing too, and that is not news.
        if (seller && !trades.has(`${f.tx}/${a.collection}/${a.id}`)) happen("unlist", a.collection!, seller, { id: a.id });
        break;
      }
      case "Sold":
        this.sell(f, a.buyer as Address, HOWS[Number(a.how)]!, happen);
        break;
      case "Matched": {
        const offer = this.offers.get(`offers/${a.number}`);
        if (offer && --offer.left === 0) this.offers.delete(offer.key);
        this.sell(f, a.maker as Address, "offer", happen);
        break;
      }
      case "Offered":
      case "Asked": {
        const at = f.name === "Asked" ? "offers" : "market";
        const collection = this.collection(a.collection!, f.time);
        const any = at === "offers" || Boolean(f.args.any);
        const offer: Offer = {
          key: `${at}/${a.number}`, at, number: a.number!, collection: collection.address, id: any ? "" : a.id!, any,
          marks: a.marks && a.marks !== "0x" ? (a.marks as Hex) : undefined, left: Number(a.count ?? 1), maker: a.maker as Address,
          amount: BigInt(a.amount ?? a.price!), until: Number(a.until), since: f.time,
        };
        this.offers.set(offer.key, offer);
        const owner = any ? undefined : collection.pieces.get(offer.id)?.owner;
        happen("offer", offer.collection, offer.maker, { id: any ? undefined : offer.id, amount: offer.amount, count: offer.left, marks: offer.marks, other: owner });
        break;
      }
      case "OfferClosed":
      case "Withdrawn": {
        const key = `${f.name === "Withdrawn" ? "offers" : "market"}/${a.number}`;
        const offer = this.offers.get(key);
        this.offers.delete(key);
        if (offer && !f.args.accepted) {
          happen("withdraw", offer.collection, offer.maker, { id: offer.any ? undefined : offer.id, amount: offer.amount, count: offer.left, marks: offer.marks });
        }
        break;
      }
      case "AuctionOpened": {
        const piece = this.touch(a.collection!, a.id!, f.time);
        this.endListing(piece, f.time);
        piece.owner = a.seller as Address;
        piece.auction = { seller: a.seller as Address, reserve: BigInt(a.reserve!), length: Number(a.length), since: f.time, bids: [] };
        happen("auction", a.collection!, a.seller!, { id: a.id, amount: BigInt(a.reserve!) });
        break;
      }
      case "BidPlaced": {
        const auction = this.touch(a.collection!, a.id!, f.time).auction;
        const before = auction?.bids.at(-1)?.who;
        if (auction) {
          auction.bids.push({ who: a.bidder as Address, amount: BigInt(a.amount!), time: f.time });
          auction.ends = Number(a.ends);
        }
        happen("bid", a.collection!, a.bidder!, { id: a.id, amount: BigInt(a.amount!), other: auction?.seller, before });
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
      case "Named": {
        const { collection, id } = a;
        this.people.set(a.who as Address, {
          name: a.name!, about: tidyAbout(a.about!), link: a.link!, picture: collection === NOBODY ? undefined : { collection: collection as Address, id: id! },
        });
        break;
      }
      case "Owed": {
        const key = `${f.from}/${a.who}`;
        this.owed.set(key, (this.owed.get(key) ?? 0n) + BigInt(a.amount!));
        break;
      }
      case "Collected":
        this.owed.delete(`${f.from}/${a.who}`);
        break;
      case "FeeChanged":
        this.fee = Number(a.fee);
        break;
      case "PausedChanged":
        this.paused = Boolean(f.args.paused);
        break;
    }
  }

  private sell(f: Fact, buyer: Address, how: How, happen: Happen) {
    const a = f.args as Record<string, string>;
    const piece = this.touch(a.collection!, a.id!, f.time);
    const sale: Sale = {
      key: `${f.tx}/${f.index}`, collection: piece.collection, id: piece.id, price: BigInt(a.price!),
      seller: a.seller as Address, buyer, how, time: f.time, tx: f.tx,
    };
    this.endListing(piece, f.time);
    piece.owner = buyer;
    piece.moved = f.time;
    piece.sales.push(sale);
    const collection = this.collection(piece.collection, f.time);
    collection.sales.push(sale);
    collection.volume += sale.price;
    this.sales.push(sale);
    happen("sale", a.collection!, buyer, { id: a.id, other: sale.seller, amount: sale.price, how });
  }

  private endListing(piece: Piece, time: number) {
    if (piece.listing) piece.listing.gone ??= time;
    piece.listing = undefined;
  }

  private move(f: Fact, from: Address, to: Address, id: string, trades: Set<string>, happen: Happen) {
    const collection = this.collections.get(f.from);
    // What a stranger's piece did before it came here is not our business.
    if (collection?.kind === "outside" && !collection.pieces.has(id)) return;
    const piece = this.touch(f.from, id, f.time);
    if (from === NOBODY) {
      piece.owner = to;
      piece.minted = piece.moved = f.time;
      const edition = this.collections.get(f.from)!.edition;
      if (edition) piece.work = edition.work;
      else happen("mint", f.from, to, { id });
      return;
    }
    if (this.handlers.has(to)) return;
    if (piece.listing && piece.listing.seller !== to) piece.listing.gone ??= f.time;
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
    return { address, kind, since, name: "", symbol: "", about: "", cover: "", folder: "", royalty: 0, pieces: new Map(), sales: [], volume: 0n, asked: [] };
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

/** Whether the owner of a piece could sell it to this offer. */
export function covers(offer: Offer, id: string): boolean {
  if (!offer.any) return offer.id === id;
  if (!offer.marks) return true;
  const at = 2 + Math.floor(Number(id) / 8) * 2;
  return ((Number.parseInt(offer.marks.slice(at, at + 2) || "0", 16) >> (Number(id) % 8)) & 1) === 1;
}

/** Turns numbers of pieces into the marks of an offer, one bit for each. */
export function marksFor(ids: string[]): Hex {
  const bytes = new Uint8Array(Math.floor(Math.max(...ids.map(Number)) / 8) + 1);
  for (const id of ids) bytes[Math.floor(Number(id) / 8)]! |= 1 << (Number(id) % 8);
  return `0x${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export type Stage = "soon" | "early" | "open" | "over";

export function stageOf(collection: Collection, now: number): Stage {
  const { from, until, copies, early } = collection.edition!;
  if ((until > 0 && now >= until) || (copies > 0 && collection.pieces.size >= copies)) return "over";
  if (now >= from) return "open";
  return early && now >= early.from ? "early" : "soon";
}
