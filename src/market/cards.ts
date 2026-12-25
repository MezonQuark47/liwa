/** What a piece looks like and says about itself. Ours are known when the site is built, the rest is read from the chain. */
import { useEffect, useSyncExternalStore } from "react";
import { type Address, BaseError, type Hex, hexToBytes, HttpRequestError, TimeoutError } from "viem";
import looks from "../art.json";
import sets from "../../art/pieces.json";
import { collectionAbi } from "../chain/abi.ts";
import { recall, remember } from "../chain/cache.ts";
import { client, deployment, isLocal } from "../chain/config.ts";
import { HOME } from "../site.ts";
import { clothFrom } from "./sadu.ts";
import type { Collection, Piece, State } from "./state.ts";
import { tidyWork } from "./tidy.ts";

export interface Trait {
  name: string;
  value: string;
}

export interface Card {
  name: string;
  about: string;
  traits: Trait[];
  /** Pictures from small to large. The same one three times when there is only one. */
  small?: string;
  medium?: string;
  large?: string;
  color?: string;
  tiny?: string;
  /** Set when the text or the picture could not be found. */
  broken?: boolean;
}

interface Stored {
  name: string;
  about: string;
  traits: Trait[];
  link?: string;
  file?: Blob;
  small?: Blob;
}

/** All copies of an edition show one picture, which is read only once. */
const shelfOf = (piece: Piece) => piece.work?.shared ?? piece.key;
const numbered = (card: Card, piece: Piece): Card => (piece.work?.shared && piece.id ? { ...card, name: `${card.name} #${piece.id}` } : card);

const loaded = new Map<string, Card>();
const listeners = new Map<string, Set<() => void>>();

const houseSet = (collection: Collection | undefined) =>
  collection?.folder.startsWith(`${HOME}art/`) ? sets.find((s) => `${HOME}art/${s.folder}/` === collection.folder) : undefined;

export const own = (link: string) => (link.startsWith(HOME) ? import.meta.env.BASE_URL + link.slice(HOME.length) : link);

const known = new Map<string, Card>();

/** Everything that can be said without asking the chain. */
export function quickCard(state: State, piece: Piece): Card {
  const done = loaded.get(shelfOf(piece)) ?? known.get(piece.key);
  if (done) return numbered(done, piece);
  const collection = state.collections.get(piece.collection);
  const set = houseSet(collection);
  const entry = set?.pieces[Number(piece.id) - 1];
  if (set && entry) {
    const look = (looks as Record<string, { color: string; tiny: string }[]>)[set.folder]?.[Number(piece.id) - 1];
    const path = `${import.meta.env.BASE_URL}art/${set.folder}/${piece.id}`;
    const card = {
      name: entry.name, about: set.about, traits: set.traits.map((name, i) => ({ name, value: entry.traits[i]! })),
      small: `${path}-s.webp`, medium: `${path}-m.webp`, large: `${path}-l.webp`,
      color: look?.color, tiny: look ? `data:image/webp;base64,${look.tiny}` : undefined,
    };
    known.set(piece.key, card);
    return card;
  }
  if (piece.seed) {
    const card = { name: `Sadu #${piece.id}`, about: "A weaving in the manner of al-sadu, drawn thread by thread by the contract itself.", ...clothFrom(piece.seed) };
    known.set(piece.key, card);
    return card;
  }
  if (piece.work) {
    const { name, about, image, traits, file } = piece.work;
    const link = file.length === 0 ? safeLink(image) : undefined;
    return numbered({ name: name || `#${piece.id}`, about, traits, small: link, medium: link, large: link }, piece);
  }
  return { name: `${collection?.name || "Piece"} #${piece.id}`, about: "", traits: [] };
}

export function useCard(state: State, piece: Piece): Card {
  const key = shelfOf(piece);
  useSyncExternalStore((listener) => {
    const set = listeners.get(key) ?? new Set();
    listeners.set(key, set.add(listener));
    return () => set.delete(listener);
  }, () => loaded.get(key));
  const card = quickCard(state, piece);
  const missing = !card.small && !card.broken;
  useEffect(() => {
    if (missing) void ask(piece);
  }, [missing, key]);
  return card;
}

/** What stands for a collection that has no cover: the picture of an edition, or else its first piece. */
export function faceOf({ address, edition, artist, since, pieces }: Collection): Piece | undefined {
  if (!edition) return pieces.values().next().value;
  return { key: address, collection: address, id: "", owner: artist!, minted: since, moved: since, sales: [], work: edition.work };
}

const asked = new Set<string>();
const shelfKey = (piece: Piece) => `card/${deployment.market}/${shelfOf(piece)}`;

/** Asks the contract once more, for pieces whose text or picture can change. */
export async function readAgain(piece: Piece) {
  await remember(shelfKey(piece), undefined);
  asked.delete(shelfOf(piece));
  await ask(piece);
}

async function ask(piece: Piece) {
  const key = shelfOf(piece);
  if (asked.has(key)) return;
  asked.add(key);
  try {
    // The local chain starts over with other pieces under the same numbers.
    const stored = isLocal ? undefined : await recall<Stored>(shelfKey(piece));
    const card = stored ?? (piece.work ? await fromWork(piece) : await fromUri(await uriOf(piece), piece));
    show(piece, card);
    if (!stored) void remember(shelfKey(piece), card);
  } catch (error) {
    // When it was the network that did not answer, the next look at the piece asks again.
    if (error instanceof BaseError && error.walk((e) => e instanceof HttpRequestError || e instanceof TimeoutError)) asked.delete(key);
    else if (!loaded.has(key)) settle(key, { name: `#${piece.id}`, about: "", traits: [], broken: true });
  }
}

/** One question for each piece. Drawing a single Sadu takes a third of what the network does for a question, so they cannot share one. */
const uriOf = (piece: Piece) => client.readContract({ address: piece.collection, abi: collectionAbi, functionName: "tokenURI", args: [BigInt(piece.id)] });

function show(piece: Piece, stored: Stored) {
  const large = stored.file ? URL.createObjectURL(stored.file) : stored.link;
  const small = stored.small ? URL.createObjectURL(stored.small) : large;
  const color = piece.seed && clothFrom(piece.seed).color;
  settle(shelfOf(piece), { name: stored.name, about: stored.about, traits: stored.traits, small, medium: large, large, color, broken: !large });
}

function settle(key: string, card: Card) {
  loaded.set(key, card);
  for (const listener of listeners.get(key) ?? []) listener();
}

async function fromWork(piece: Piece): Promise<Stored> {
  const { name, about, image, traits, file } = piece.work!;
  if (file.length === 0) return { name, about, traits, link: safeLink(image) };
  const parts = await Promise.all(file.map((address) => client.getCode({ address })));
  const blob = new Blob(parts.map((code) => hexToBytes(code as Hex).slice(1)), { type: /^image\/[\w.+-]+$/.test(image) ? image : "image/webp" });
  return { name, about, traits, file: blob };
}

async function fromUri(uri: string, piece: Piece): Promise<Stored> {
  const json = uri.startsWith("data:") ? JSON.parse(await (await fetch(uri)).text()) : await (await fetch(safeLink(uri)!)).json();
  const traits = Array.isArray(json.attributes)
    ? json.attributes.filter((t: { value?: unknown }) => t?.value !== undefined).map((t: { trait_type?: string; value: unknown }) => ({ name: String(t.trait_type ?? "Trait"), value: String(t.value) }))
    : [];
  const about = tidyWork({ name: String(json.name || `#${piece.id}`), about: String(json.description ?? ""), traits });
  const image = String(json.image ?? json.image_url ?? "");
  if (!image.startsWith("data:image/")) return { ...about, link: safeLink(image) };
  const file = await (await fetch(image)).blob();
  return { ...about, file, small: file.type.includes("svg") ? await flatten(file) : undefined };
}

/** Drawing a cloth of a few hundred threads again for every frame would make scrolling stutter, so grids get a flat copy. */
async function flatten(file: Blob): Promise<Blob | undefined> {
  const text = (await file.text()).replace("<svg ", '<svg width="776" height="768" ');
  const link = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = link;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 720;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, -4, 0, 727.5, 720);
    return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? undefined), "image/webp", 0.9));
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(link);
  }
}

/** Only links a picture can safely come from. */
export function safeLink(link: string): string | undefined {
  if (link.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${link.slice(7).replace(/^ipfs\//, "")}`;
  if (/^data:image\//.test(link) || /^https?:\/\//.test(link)) return own(link);
  return undefined;
}

export function coverOf(collection: Collection): string | undefined {
  const set = houseSet(collection);
  if (set) return `${import.meta.env.BASE_URL}art/${set.folder}/${set.cover}-l.webp`;
  return safeLink(collection.cover);
}

export function bannerOf(collection: Collection): string | undefined {
  const set = houseSet(collection);
  return set ? `${import.meta.env.BASE_URL}art/${set.folder}/${set.banner}-l.webp` : safeLink(collection.cover);
}

export const isHouse = (address: Address) =>
  deployment.house.includes(address) || address === deployment.sadu || address === deployment.fanous || (deployment.editions?.includes(address) ?? false);
