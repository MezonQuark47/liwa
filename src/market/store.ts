import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Address, Log } from "viem";
import { recall, remember } from "../chain/cache.ts";
import { client, deployment, isLocal } from "../chain/config.ts";
import { type Fact, readMarket, toFacts } from "./facts.ts";
import { State } from "./state.ts";

export type Phase = "loading" | "ready" | "offline";

interface Snapshot {
  market: Address;
  block: number;
  facts: Fact[];
}

const POLL = 4_000;
const CACHE = `facts/${deployment.market}`;

let facts: Fact[] = [];
let seen = new Set<string>();
let state = new State(deployment.market, deployment.sadu);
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
    state = new State(deployment.market, deployment.sadu);
    state.add(facts);
  }
  return true;
}

const opened = () => [...state.collections.values()].filter((c) => c.kind === "studio").map((c) => c.address);

function restore(snapshot: Snapshot | undefined) {
  if (!snapshot || snapshot.market !== deployment.market || snapshot.block <= block) return;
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
  const changed = take(await readMarket(block + 1, tip, opened()));
  block = tip;
  if (changed) {
    tell();
    void remember(CACHE, { market: deployment.market, block, facts } satisfies Snapshot);
  }
}

function reset() {
  facts = [];
  seen = new Set();
  state = new State(deployment.market, deployment.sadu);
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
