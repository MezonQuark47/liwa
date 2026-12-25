import { useMemo, useState } from "react";
import { useWallet } from "../../chain/wallet.ts";
import { quickCard } from "../../market/cards.ts";
import { MOST, put } from "../../market/cart.ts";
import { type Collection, liveListing, type Piece, type State, topBid } from "../../market/state.ts";
import { useMarket } from "../../market/store.ts";
import { sortTraits, type Target } from "../../market/traits.ts";
import { type Sort, sortPieces } from "../../market/view.ts";
import { Button, Empty, useNow } from "../../ui/bits.tsx";
import { Switch, Typed } from "../../ui/fields.tsx";
import { Grid } from "../../ui/Grid.tsx";
import { type Density, DensityPicker, Menu } from "../../ui/Menu.tsx";
import { panel } from "../../ui/panels.ts";
import { PieceCard, PieceRows } from "../../ui/PieceCard.tsx";
import { useQuery } from "../../ui/router.tsx";
import { coins, many, readCoins } from "../../ui/words.ts";
import { SORTS } from "../Explore.tsx";

/** Traits are named by the artists, so in the address they are kept apart from our own words. */
const TRAIT = "t.";
export const traitQuery = ({ name, value }: Target) => new URLSearchParams({ [TRAIT + name]: value }).toString();

/** With fewer pieces than this there is nothing to narrow down. */
const FEW = 8;

export function Browse({ state, collection }: { state: State; collection: Collection }) {
  const { version } = useMarket();
  const now = useNow();
  const me = useWallet().address;
  const [query, change] = useQuery();
  const sort = (query.get("sort") ?? "cheap") as Sort;
  const density = (query.get("size") ?? "medium") as Density;
  const asked = query.toString();
  const { groups, ranks } = sortTraits(state, collection);

  const all = useMemo(() => [...collection.pieces.values()].map((piece) => {
    const { name, traits } = quickCard(state, piece);
    return { piece, name: name.toLowerCase(), traits: new Map(traits.map((t) => [t.name, t.value])) };
  }), [state, version, collection]);

  const { pieces, counts, chosen, owned } = useMemo(() => {
    const [from, to] = [readCoins(query.get("from") ?? ""), readCoins(query.get("to") ?? "")];
    const words = (query.get("q") ?? "").toLowerCase();
    const chosen = new Map([...new Set(query.keys())].filter((key) => key.startsWith(TRAIT)).map((key) => [key.slice(TRAIT.length), query.getAll(key)]));
    const fits = ({ piece, name }: (typeof all)[number]) => {
      const listing = liveListing(state, piece, now);
      const price = listing?.price ?? (piece.auction ? (topBid(piece.auction)?.amount ?? piece.auction.reserve) : undefined);
      if (query.has("sale") && !listing && !piece.auction) return false;
      if (query.has("mine") && piece.owner !== me) return false;
      if ((from !== undefined && (price === undefined || price < from)) || (to !== undefined && (price === undefined || price > to))) return false;
      return name.includes(words);
    };
    const near = all.filter(fits);
    const agrees = (traits: Map<string, string>, except?: string) => [...chosen].every(([name, values]) => name === except || values.includes(traits.get(name) ?? ""));
    // For every trait, count with the other choices in place, so that no filter leads to an empty wall.
    const counts = new Map([...groups.keys()].slice(0, 8).map((name) => {
      const values = new Map([...groups.get(name)!.keys()].map((value) => [value, 0]));
      for (const { traits } of near) {
        const value = traits.get(name);
        if (value !== undefined && agrees(traits, name)) values.set(value, values.get(value)! + 1);
      }
      return [name, [...values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24)] as const;
    }));
    const pieces = sortPieces(state, near.filter(({ traits }) => agrees(traits)).map((x) => x.piece), sort, now, ranks);
    return { pieces, counts, chosen, owned: all.some(({ piece }) => piece.owner === me) };
  }, [all, asked, sort, now, me, groups, ranks]);

  const sweepable = sortPieces(state, pieces.filter((p) => liveListing(state, p, now) && p.owner !== me), "cheap", now);
  const narrowed = ["sale", "mine", "from", "to", "q"].filter((key) => query.has(key)).concat([...chosen.keys()].map((name) => TRAIT + name));
  const toggle = (name: string, value: string) => {
    const values = chosen.get(name) ?? [];
    change({ [TRAIT + name]: values.includes(value) ? values.filter((v) => v !== value) : [...values, value] });
  };
  const orders = ranks.size > 0 ? [...SORTS.slice(0, 3), ["rare", "Rarest first"] as const, ...SORTS.slice(3)] : SORTS;
  const bare = groups.size === 0 && collection.pieces.size <= FEW;

  return (
    <div className={`browse ${bare ? "bare" : ""}`}>
      {!bare && (
        <aside className="filters">
          <Typed className="narrow" type="search" value={query.get("q") ?? ""} placeholder={`Find in ${collection.name || "here"}`} aria-label="Find a piece" onChange={(q) => change({ q: q || undefined })} />
          <div className="switches">
            <Switch on={query.has("sale")} onChange={(on) => change({ sale: on ? "yes" : undefined })}>Only what is for sale</Switch>
            {owned && <Switch on={query.has("mine")} onChange={(on) => change({ mine: on ? "yes" : undefined })}>Only mine</Switch>}
          </div>
          <div className="filter between">
            <h3>Price in ADI</h3>
            <div>
              <Typed inputMode="decimal" value={query.get("from") ?? ""} placeholder="From" aria-label="Lowest price" onChange={(from) => change({ from: from || undefined })} />
              <Typed inputMode="decimal" value={query.get("to") ?? ""} placeholder="To" aria-label="Highest price" onChange={(to) => change({ to: to || undefined })} />
            </div>
          </div>
          {[...counts].map(([name, values]) => (
            <div key={name} className="filter">
              <h3>{name}</h3>
              <div>
                {values.map(([value, count]) => {
                  const on = chosen.get(name)?.includes(value) ?? false;
                  return <button key={value} type="button" aria-pressed={on} disabled={count === 0 && !on} onClick={() => toggle(name, value)}>{value} <small>{count}</small></button>;
                })}
              </div>
            </div>
          ))}
          {narrowed.length > 0 && <Button look="plain" onClick={() => change(Object.fromEntries(narrowed.map((key) => [key, undefined])))}>Clear all</Button>}
        </aside>
      )}
      <div className="browse-main">
        <div className="tools">
          <p>{many(pieces.length, collection.edition ? "copy" : "piece", collection.edition ? "copies" : undefined)}</p>
          {sweepable.length > 1 && <Sweep pieces={sweepable} />}
          <Menu label="Order" options={orders} value={sort} onChange={(value) => change({ sort: value })} />
          <DensityPicker value={density} onChange={(value) => change({ size: value === "medium" ? undefined : value })} />
        </div>
        {pieces.length === 0 ? <Empty title="No piece fits all of that" />
          : density === "rows" ? <PieceRows state={state} pieces={pieces} now={now} ranks={ranks} />
          : (
            <Grid pieces={pieces} density={density}>
              {(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="set" hideSet rank={density === "small" ? undefined : ranks.get(piece.id)} eager={i < 6} size={density === "large" ? "medium" : "small"} />}
            </Grid>
          )}
      </div>
    </div>
  );
}

/** Takes the cheapest few into the cart with one move. */
function Sweep({ pieces }: { pieces: Piece[] }) {
  const most = Math.min(pieces.length, MOST);
  const [count, setCount] = useState(0);
  const n = Math.min(count, most);
  const sum = pieces.slice(0, n).reduce((total, p) => total + p.listing!.price, 0n);
  return (
    <div className={`sweep ${n ? "on" : ""}`}>
      <label>
        <span>{n ? `The ${n} cheapest` : "Take the cheapest"}</span>
        <input type="range" min={0} max={most} value={n} style={{ "--part": n / most } as object} onChange={(event) => setCount(Number(event.target.value))} />
      </label>
      {n > 0 && <Button look="main" onClick={() => { put(pieces.slice(0, n).map((p) => p.key)); setCount(0); panel.set("cart"); }}>Into the cart, {coins(sum)} ADI</Button>}
    </div>
  );
}
