/** A chain of our own on this computer, with the real contracts and, if wanted, a month of trading already behind it. */
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  type Abi, type Address, concat, createTestClient, defineChain, type Hex, http, parseEther, parseEventLogs, publicActions, walletActions, zeroAddress,
} from "viem";
import { collectionAbi, editionAbi, marketAbi, namesAbi, offersAbi, pressAbi, saduAbi, studioAbi } from "../src/chain/abi.ts";
import { marksFor } from "../src/market/state.ts";
import { HOME } from "../src/site.ts";
import { DALLAH, HOUSE, partsOf } from "./house.ts";

const root = join(import.meta.dirname, "..");
const DAY = 86_400;

export interface Local {
  rpc: string;
  market: Address;
  offers: Address;
  studio: Address;
  press: Address;
  sadu: Address;
  names: Address;
  block: number;
  house: Address[];
  editions: Address[];
}

export function startAnvil(port: number, startsAt?: number): ChildProcess {
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const name = `@foundry-rs/anvil-${process.platform}-${arch}`;
  const folder = dirname(createRequire(join(root, "contracts/package.json")).resolve(`${name}/package.json`));
  const file = join(folder, "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
  const args = ["--port", String(port), "--chain-id", "99999", "--accounts", "20", "--silent", "--gas-price", "95000000000", "--base-fee", "95000000000"];
  if (startsAt) args.push("--timestamp", String(startsAt));
  return spawn(file, args, { stdio: "ignore" });
}

export function connect(port: number) {
  const rpc = `http://127.0.0.1:${port}`;
  const chain = defineChain({ id: 99999, name: "local", nativeCurrency: { name: "ADI", symbol: "ADI", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  return createTestClient({ mode: "anvil", chain, transport: http(rpc), pollingInterval: 20, cacheTime: 0 }).extend(publicActions).extend(walletActions);
}

export type Client = ReturnType<typeof connect>;

const artifact = (name: string) => {
  const { abi, bytecode } = JSON.parse(readFileSync(join(root, `contracts/out/${name}.sol/${name}.json`), "utf8"));
  return { abi: abi as Abi, bytecode: bytecode.object as Hex };
};

export async function deploy(client: Client, rpc: string): Promise<Local> {
  for (let i = 0; ; i++) {
    try {
      await client.getChainId();
      break;
    } catch (error) {
      if (i > 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const [owner] = (await client.getAddresses()) as [Address];
  const block = Number(await client.getBlockNumber()) + 1;
  const put = async (name: string, args: unknown[]) => {
    const hash = await client.deployContract({ ...artifact(name), args, account: owner });
    return (await client.waitForTransactionReceipt({ hash })).contractAddress!.toLowerCase() as Address;
  };
  const market = await put("Market", [owner, owner]);
  const studio = await put("Studio", [market]);
  const sadu = await put("Sadu", [market]);
  const offers = await put("Offers", [market]);
  const press = await put("Press", [market]);
  const names = await put("Names", []);
  return { rpc, market, offers, studio, press, sadu, names, block, house: [], editions: [] };
}

/** Always the same luck, so that two runs look alike. */
function dice(seed: number) {
  const roll = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    roll,
    between: (a: number, b: number) => a + (b - a) * roll(),
    pick: <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!,
    chance: (p: number) => roll() < p,
  };
}

/** Who the players say they are. Everybody else stays an address. */
const PEOPLE: [name: string, about: string, link: string][] = [
  ["Dune Fox", "Up before the sun, asleep by noon. Collects anything with sand in it.", "dunefox.example"],
  ["Saffron House", "A small room with good light, open on Thursdays.", "saffronhouse.example"],
  ["Karak at Dawn", "", ""],
  ["Old Harbour", "Pearls, ropes and everything that smells of the sea.", ""],
  ["\u0644\u064a\u0644\u0649", "", ""],
  ["Night Falcon", "Only buys after sunset.", ""],
  ["Third Well", "", "thirdwell.example"],
];

const neat = (price: number) => parseEther((Math.max(1, Math.round(price * 20)) / 20).toFixed(2));

export interface Month {
  days?: number;
  tradesPerDay?: number;
  seed?: number;
}

/** Plays a month in which people list, buy, bid, make offers and weave. Ends at the present moment. */
export async function playMonth(client: Client, local: Local, { days = 30, tradesPerDay = 9, seed = 7 }: Month = {}) {
  const { roll, between, pick, chance } = dice(seed);
  const people = (await client.getAddresses()).map((a) => a.toLowerCase() as Address);
  const artist = people[0]!;
  const buyers = people.slice(1, 17);
  const { market, offers, studio, press, sadu, names } = local;
  let clock = Number((await client.getBlock()).timestamp);
  const end = Math.floor(Date.now() / 1000);
  const start = end - days * DAY;

  const send = async (who: Address, address: Address, abi: Abi, functionName: string, args: unknown[], value?: bigint) => {
    clock = Math.max(clock + 1, Math.min(clock, end));
    await client.setNextBlockTimestamp({ timestamp: BigInt(clock) });
    const hash = await client.writeContract({ address, abi, functionName, args, value, account: who, chain: null, gas: 16_000_000n } as never);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${functionName} failed`);
    return receipt;
  };

  // What the players know. The site has to work the same things out from the events alone.
  const owner = new Map<string, Address>();
  const listed = new Map<string, bigint>();
  const worth = new Map<string, number>();
  const base: Record<string, number> = {};
  const split = (key: string) => key.split("/") as [Address, string];

  const list = async (key: string, price: number, time = 60 * DAY) => {
    const [collection, id] = split(key);
    const amount = neat(price);
    await send(owner.get(key)!, market, marketAbi as Abi, "list", [[{ collection, id: BigInt(id), price: amount, until: clock + time }]]);
    listed.set(key, amount);
  };
  const buy = async (who: Address, keys: string[]) => {
    const wants = keys.map((key) => ({ collection: split(key)[0], id: BigInt(split(key)[1]), most: listed.get(key)! }));
    await send(who, market, marketAbi as Abi, "buy", [wants], wants.reduce((sum, w) => sum + w.most, 0n));
    for (const key of keys) {
      owner.set(key, who);
      worth.set(key, Number(listed.get(key)! / 10n ** 14n) / 10_000);
      listed.delete(key);
    }
  };
  const offer = async (who: Address, collection: Address, id: string, any: boolean, price: number, time = 14 * DAY) => {
    const receipt = await send(who, market, marketAbi as Abi, "offer", [collection, BigInt(id), any, clock + time], neat(price));
    return parseEventLogs({ abi: marketAbi, logs: receipt.logs, eventName: "Offered" })[0]!.args.number;
  };
  const allowed = new Set<string>();
  /** An offer for several pieces, or for those with some trait. */
  const ask = async (who: Address, collection: Address, price: number, count: number, ids: string[] = []) => {
    const amount = neat(price);
    const receipt = await send(who, offers, offersAbi as Abi, "ask", [collection, amount, count, clock + 14 * DAY, ids.length ? marksFor(ids) : "0x"], amount * BigInt(count));
    return parseEventLogs({ abi: offersAbi, logs: receipt.logs, eventName: "Asked" })[0]!.args.number;
  };
  const sellTo = async (seller: Address, buyer: Address, number: bigint, keys: string[], price: number) => {
    const [collection] = split(keys[0]!);
    if (!allowed.has(`${collection}/${seller}`)) await send(seller, collection, collectionAbi as Abi, "setApprovalForAll", [offers, true]);
    allowed.add(`${collection}/${seller}`);
    await send(seller, offers, offersAbi as Abi, "sell", [keys.map((key) => ({ number, id: BigInt(split(key)[1]) }))]);
    for (const key of keys) {
      owner.set(key, buyer);
      worth.set(key, price);
      listed.delete(key);
    }
  };
  const introduce = (who: Address, [name, about, link]: (typeof PEOPLE)[number]) => {
    const picture = free(who)[0];
    const [collection, id] = picture ? split(picture) : [zeroAddress, "0"];
    return send(who, names, namesAbi as Abi, "introduce", [name, about, link, collection, BigInt(id)]);
  };

  interface Running {
    address: Address;
    price: bigint;
    left: number;
    each: number;
    daily: number;
    taken: Map<Address, number>;
  }
  const running: Running[] = [];
  const openEdition = async (who: Address, work: { name: string; about: string; image: string }, terms: { price: number; copies: number; each: number; from?: number; until?: number }, daily: number, file: Hex[] = [], guests: Address[] = []) => {
    const price = terms.price ? neat(terms.price) : 0n;
    const early = guests.length ? { price: price / 2n, from: clock, each: terms.each } : { price: 0n, from: 0, each: 0 };
    const receipt = await send(who, press, pressAbi as Abi, "open", [
      { ...work, traits: [] }, file, DALLAH.royalty, { price, copies: terms.copies, each: terms.each, from: terms.from ?? 0, until: terms.until ?? 0 }, early, guests.length ? concat(guests) : "0x",
    ]);
    const address = parseEventLogs({ abi: pressAbi, logs: receipt.logs, eventName: "Opened" })[0]!.args.edition.toLowerCase() as Address;
    running.push({ address, price, left: terms.copies || 10_000, each: terms.each || 10_000, daily, taken: new Map() });
    return address;
  };
  const take = async (edition: Running, who: Address, count: number, price = edition.price, seat = 0) => {
    const before = edition.taken.get(who) ?? 0;
    const n = Math.min(count, edition.left, edition.each - before);
    if (n < 1) return;
    const receipt = await send(who, edition.address, editionAbi as Abi, "take", [BigInt(n), BigInt(seat)], price * BigInt(n));
    edition.left -= n;
    edition.taken.set(who, before + n);
    // Some copies are sold on later, like everything else.
    if (chance(0.25)) {
      const key = `${edition.address}/${parseEventLogs({ abi: editionAbi, logs: receipt.logs, eventName: "Taken" })[0]!.args.first}`;
      owner.set(key, who);
      worth.set(key, Math.max(0.15, Number(price) / 1e18));
    }
  };
  const link = (path: string) => `${HOME}art/${path}-l.webp`;
  const editionDays: Record<number, () => Promise<Address>> = {
    [Math.floor(days * 0.25)]: () => openEdition(buyers[3]!, { name: "Low Tide", about: "The hour when the sea walks out and leaves its things on the sand.", image: link("dana/7") }, { price: 0.2, copies: 40, each: 4 }, 7),
    [Math.floor(days * 0.6)]: async () => {
      const address = await openEdition(artist, DALLAH.work, { price: Number(DALLAH.price), copies: DALLAH.copies, each: DALLAH.each }, 9, partsOf(DALLAH.file));
      local.editions.push(address);
      return address;
    },
    [days - 2]: () => openEdition(buyers[1]!, { name: "First Light, Free for All", about: "Taken from the roof, once, before the call to prayer.", image: link("empty-quarter/9") }, { price: 0, copies: 0, each: 3, until: clock + 3 * DAY }, 16),
  };

  const weave = async (who: Address) => {
    const receipt = await send(who, sadu, saduAbi as Abi, "weave", []);
    const id = parseEventLogs({ abi: saduAbi, logs: receipt.logs, eventName: "Woven" })[0]!.args.id;
    const key = `${sadu}/${id}`;
    owner.set(key, who);
    worth.set(key, 0.4);
    return key;
  };
  const free = (who?: Address) => [...owner.keys()].filter((k) => !who || owner.get(k) === who);

  const sets = JSON.parse(readFileSync(join(root, "art/pieces.json"), "utf8")) as { folder: string; name: string; symbol: string; about: string; royalty: number; cover: number; pieces: { traits: string[] }[] }[];
  const plans = [
    { day: 0, price: [0.8, 2.2] },
    { day: Math.floor(days * 0.15), price: [0.5, 1.6] },
    { day: Math.floor(days * 0.4), price: [1.4, 3.8] },
  ];
  const open = async (index: number) => {
    const set = sets[index]!;
    const receipt = await send(artist, studio, studioAbi as Abi, "create", [{
      name: set.name, symbol: set.symbol, about: set.about, royalty: BigInt(set.royalty),
      cover: `${HOME}art/${set.folder}/${set.cover}-l.webp`, folder: `${HOME}art/${set.folder}/`,
    }]);
    const address = parseEventLogs({ abi: studioAbi, logs: receipt.logs, eventName: "Created" })[0]!.args.collection.toLowerCase() as Address;
    local.house.push(address);
    await send(artist, address, collectionAbi as Abi, "mintFromFolder", [artist, 24n]);
    const [low, high] = plans[index]!.price as [number, number];
    base[address] = low;
    for (let id = 1; id <= 24; id++) {
      const key = `${address}/${id}`;
      owner.set(key, artist);
      worth.set(key, low + (high - low) * roll() ** 2);
      if (!(id === 4 || id === 15)) await list(key, worth.get(key)!);
    }
  };

  clock = Math.max(clock, start);
  for (let day = 0; day < days; day++) {
    const morning = start + day * DAY;
    clock = Math.max(clock, morning);
    for (const [i, plan] of plans.entries()) if (plan.day === day) await open(i);
    await editionDays[day]?.();
    if (day === 4) await introduce(artist, [HOUSE.name, HOUSE.about, ""]);
    const person = PEOPLE[day - 4];
    if (person) await introduce(buyers[(day - 4) * 2 + 1]!, person);
    for (const edition of running) for (let n = Math.round(edition.daily * between(0.4, 1.5)); n > 0; n -= 2) {
      clock += Math.floor(between(20, 400));
      await take(edition, pick(buyers), 1 + Math.floor(between(0, 2.4)));
    }
    const mood = 1 + 0.9 * (day / days) + 0.18 * Math.sin(day * 0.9);
    const count = Math.round(tradesPerDay * (0.6 + 0.8 * roll()));
    for (let n = 0; n < count; n++) {
      clock = Math.max(clock + 60, Math.floor(morning + ((n + roll()) / count) * DAY * 0.97));
      const who = pick(buyers);
      const luck = roll();
      if (day >= 3 && luck < 0.2 && [...owner.keys()].filter((k) => k.startsWith(sadu)).length < 46) {
        try {
          const key = await weave(who);
          if (chance(0.55)) await list(key, between(0.3, 0.9) * mood);
        } catch {
          // This one has woven three already.
        }
      } else if (luck < 0.62 && listed.size > 6) {
        const cheap = [...listed.entries()].filter(([k]) => owner.get(k) !== who).sort((a, b) => Number(a[1] - b[1]) + (roll() - 0.5) * 2e18);
        const keys = cheap.slice(0, chance(0.14) ? 3 : 1).map(([k]) => k);
        if (keys.length === 0) continue;
        await buy(who, keys);
        for (const key of keys) if (chance(0.5)) await list(key, worth.get(key)! * between(1.12, 1.7));
      } else if (luck < 0.76) {
        const mine = free(who).filter((k) => !listed.has(k));
        if (mine.length) await list(pick(mine), Math.max(0.3, worth.get(pick(mine)) ?? 0.5) * between(1.05, 1.5) * (0.8 + mood * 0.2));
      } else if (luck < 0.93) {
        const key = pick(free().filter((k) => owner.get(k) !== who));
        const [collection, id] = split(key);
        const set = sets[local.house.indexOf(collection)];
        if (set && chance(0.4)) {
          const at = Math.floor(roll() * set.pieces[0]!.traits.length);
          const value = set.pieces[Number(id) - 1]!.traits[at];
          const same = chance(0.5) ? set.pieces.flatMap((p, i) => (p.traits[at] === value ? [String(i + 1)] : [])) : [];
          const price = Math.max(0.3, base[collection]! * mood * between(0.75, 1.05));
          const number = await ask(who, collection, price, 1 + Math.floor(between(0, 4)), same);
          const seller = owner.get(key)!;
          if (chance(0.45)) await sellTo(seller, who, number, [key], price);
          continue;
        }
        const any = chance(0.3);
        const price = (any ? (base[collection] ?? 0.35) * mood * between(0.7, 0.95) : worth.get(key)! * between(0.7, 1.15));
        const number = await offer(who, collection, id, any, price);
        if (chance(0.4) && owner.get(key) !== artist) {
          clock += Math.floor(between(1200, 9000));
          await send(owner.get(key)!, market, marketAbi as Abi, "accept", [number, BigInt(id)]);
          owner.set(key, who);
          worth.set(key, price);
          listed.delete(key);
        } else if (chance(0.45)) {
          clock += Math.floor(between(3000, 20000));
          await send(who, market, marketAbi as Abi, "withdrawOffer", [number]);
        }
      } else if (clock < end - 3 * DAY) {
        const mine = free().filter((k) => owner.get(k) !== artist);
        if (mine.length === 0) continue;
        const key = pick(mine);
        const [collection, id] = split(key);
        const seller = owner.get(key)!;
        let bid = Math.max(0.3, worth.get(key)! * 0.8);
        await send(seller, market, marketAbi as Abi, "openAuction", [collection, BigInt(id), neat(bid), DAY]);
        listed.delete(key);
        let winner = seller;
        for (let k = 0; k < 2 + Math.floor(roll() * 4); k++) {
          clock += Math.floor(between(900, 9000));
          winner = pick(buyers.filter((b) => b !== seller && b !== winner));
          await send(winner, market, marketAbi as Abi, "bid", [collection, BigInt(id)], neat(bid));
          bid = bid * between(1.1, 1.35) + 0.05;
        }
        clock += DAY;
        await send(winner, market, marketAbi as Abi, "settle", [collection, BigInt(id)]);
        owner.set(key, winner);
        worth.set(key, bid);
      }
    }
  }

  // Three auctions that are open right now: one nearly over, one with hours to go, one still waiting for its first bid.
  const [desert, attar, dana] = local.house as [Address, Address, Address];
  const stage = [
    { key: `${desert}/4`, reserve: 2, length: 3 * 3600, bids: [2, 2.4, 3.1, 3.6, 4.2] },
    { key: `${desert}/15`, reserve: 1.5, length: 11 * 3600, bids: [1.5, 1.8, 2.6] },
    { key: `${attar}/15`, reserve: 1.2, length: DAY, bids: [] },
    { key: `${dana}/4`, reserve: 3, length: 20 * 3600, bids: [3, 3.3] },
  ];
  clock = Math.max(clock, end - Math.floor(2.55 * 3600));
  for (const { key, reserve, length, bids } of stage) {
    const [collection, id] = split(key);
    await send(owner.get(key)!, market, marketAbi as Abi, "openAuction", [collection, BigInt(id), neat(reserve), length]);
    for (const [i, bid] of bids.entries()) {
      clock += 60 + Math.floor(roll() * 240);
      await send(buyers[(i * 5 + 2) % buyers.length]!, market, marketAbi as Abi, "bid", [collection, BigInt(id)], neat(bid));
    }
  }
  for (const key of [`${attar}/6`, `${attar}/12`, `${dana}/2`, `${desert}/20`]) {
    const [collection, id] = split(key);
    clock += 300;
    await offer(pick(buyers.filter((b) => b !== owner.get(key))), collection, id, false, worth.get(key)! * 0.9);
  }
  // One edition is still to come, and only invited people can start already.
  const guests = [buyers[0]!, buyers[4]!, buyers[9]!];
  await openEdition(buyers[5]!, { name: "Seven Bottles", about: "One for each day, and the last one is always empty by Friday.", image: link("attar/11") }, { price: 0.4, copies: 77, each: 2, from: end + 20 * 3600 }, 0, [], guests);
  await take(running.at(-1)!, guests[1]!, 2, running.at(-1)!.price / 2n, 1);

  clock = Math.max(clock, end);
  await client.setNextBlockTimestamp({ timestamp: BigInt(clock) });
  await client.mine({ blocks: 1 });
}
