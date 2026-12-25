import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Address, Log } from "viem";
import { collectionAbi } from "../chain/abi.ts";
import { recall, remember } from "../chain/cache.ts";
import { client, deployment, era, isLocal, lower } from "../chain/config.ts";
import { type Fact, readMarket, toFacts } from "./facts.ts";
import { State } from "./state.ts";
import { tidyName } from "./tidy.ts";

export type Phase = "loading" | "ready" | "offline";

export interface Snapshot {
  era: string;
  block: number;
  facts: Fact[];
}

const POLL = 4_000;
const CACHE = `facts/${era}`;

let facts: Fact[] = [];
let seen = new Set<string>();
let state = new State(deployment);
let phase: Phase = "loading";
let block = deployment.block - 1;
let version = 0;
let started = false;
const listeners = new Set<() => void>();

const nameOf = (f: Fact) => `${f.tx}/${f.index}`;
const inOrder = (a: Fact, b: Fact) => a.block - b.block || a.index - b.index;

function tell() {
  version++;
  for (const listener of listeners) listener();
}

function take(more: Fact[]): boolean {
  const fresh = more.filter((f) => !seen.has(nameOf(f)));
  if (fresh.length === 0) return false;
  for (const f of fresh) seen.add(nameOf(f));
  fresh.sort(inOrder);
  const last = facts.at(-1);
  if (!last || inOrder(last, fresh[0]!) < 0) {
    facts.push(...fresh);
    state.add(fresh);
  } else {
    // Something older arrived late, which happens right after our own transaction. Start over in the right order.
    facts = [...facts, ...fresh].sort(inOrder);
    state = new State(deployment);
    state.add(facts);
    for (const { collection, id, owner, since } of visitors.values()) if (!state.piece(collection, id)) state.welcome(collection, id, owner, since);
  }
  greet();
  return true;
}

interface Visitor {
  collection: Address;
  id: string;
  owner: Address;
  since: number;
}

const visitors = new Map<string, Visitor>();
const names = new Map<Address, { name: string; symbol: string } | undefined>();

/** Collections from elsewhere come without a name in our events, so their contracts are asked. */
function greet() {
  for (const collection of state.collections.values()) {
    if (collection.kind !== "outside" || collection.name) continue;
    const { address } = collection;
    if (names.has(address)) {
      Object.assign(collection, names.get(address));
      continue;
    }
    names.set(address, undefined);
    const read = (functionName: "name" | "symbol") => client.readContract({ address, abi: collectionAbi, functionName }).then(tidyName, () => "");
    void Promise.all([read("name"), read("symbol")]).then(([name, symbol]) => {
      names.set(address, { name, symbol });
      greet();
      tell();
    });
  }
}

/** Looks up a piece of any contract, so that it can be shown and sold here. Answers false when there is no such piece. */
export async function visit(collection: Address, id: string): Promise<boolean> {
  try {
    const owner = lower(await client.readContract({ address: collection, abi: collectionAbi, functionName: "ownerOf", args: [BigInt(id)] }));
    const visitor = { collection, id, owner, since: Math.floor(Date.now() / 1000) };
    visitors.set(`${collection}/${id}`, visitor);
    if (!state.piece(collection, id)) state.welcome(collection, id, owner, visitor.since);
    greet();
    tell();
    return true;
  } catch {
    return false;
  }
}

const opened = () => [...state.collections.values()].filter((c) => c.kind === "studio" || c.kind === "edition").map((c) => c.address);
const strays = () => [...state.collections.values()].filter((c) => c.kind === "outside").flatMap((c) => [...c.pieces.values()]);

function restore(snapshot: Snapshot | undefined) {
  if (!snapshot || snapshot.era !== era || snapshot.block <= block) return;
  take(snapshot.facts);
  block = snapshot.block;
}

async function catchUp() {
  const tip = Number(await client.getBlockNumber({ cacheTime: 0 }));
  if (tip < block) {
    // The chain went back, which only happens when the local one is started again.
    if (isLocal) reset();
    return;
  }
  if (tip === block) return;
  const changed = take(await readMarket(block + 1, tip, opened(), strays()));
  block = tip;
  if (changed) {
    tell();
    void remember(CACHE, { era, block, facts } satisfies Snapshot);
  }
}

function reset() {
  facts = [];
  seen = new Set();
  state = new State(deployment);
  block = deployment.block - 1;
}

function setPhase(next: Phase) {
  if (phase === next) return;
  phase = next;
  tell();
}

async function start() {
  if (started) return;
  started = true;
  if (!isLocal) {
    // The file is written when the site is built, so a first visit reads only the blocks since then.
    const file = fetch(`${import.meta.env.BASE_URL}snapshot.json`).then((r) => (r.ok ? (r.json() as Promise<Snapshot>) : undefined)).catch(() => undefined);
    restore(await recall<Snapshot>(CACHE));
    if (facts.length === 0) restore(await file);
    if (facts.length > 0) setPhase("ready");
  }
  let failures = 0;
  for (;;) {
    try {
      if (document.visibilityState === "visible" || phase === "loading") await catchUp();
      failures = 0;
      setPhase("ready");
    } catch {
      if (++failures >= 2) setPhase("offline");
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(POLL * (failures + 1), 30_000)));
  }
}

/** Shows our own transaction at once, without waiting for the next look at the chain. */
export function takeLogs(logs: Log[]) {
  if (take(toFacts(logs))) tell();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useMarket() {
  const current = useSyncExternalStore(subscribe, () => version);
  useEffect(() => void start(), []);
  return useMemo(() => ({ state, phase, version: current }), [current]);
}

/** For code outside React. */
export const peek = () => state;
