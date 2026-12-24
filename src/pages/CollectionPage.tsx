import { useEffect, useMemo, useState } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { bannerOf, quickCard, useCard } from "../market/cards.ts";
import { put } from "../market/cart.ts";
import { findCollection } from "../market/paths.ts";
import { type Collection, liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { offersFor, type Sort, sortPieces, summarize } from "../market/view.ts";
import { Button, Empty, Icon, Price, useNow, Who } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { type Density, DensityPicker, Menu } from "../ui/Menu.tsx";
import { OfferForm, OfferList } from "../ui/Offers.tsx";
import { panel } from "../ui/panels.ts";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { SalesChart } from "../ui/SalesChart.tsx";
import { coins, many, short } from "../ui/words.ts";
import { SORTS } from "./Explore.tsx";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "offers" | "activity";
const OURS = new Set(["tab", "sort", "size", "sale", "d"]);

export function CollectionPage({ slug }: { slug: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  if (collection) return <Inside key={collection.address} state={state} collection={collection} />;
  if (phase !== "ready") return <Waiting />;
  return <Empty title="There is no such collection"><Link to="/explore" className="button main">Look around</Link></Empty>;
}

function Inside({ state, collection }: { state: State; collection: Collection }) {
  const now = useNow();
  const [query, change] = useQuery();
  const tab = (query.get("tab") ?? "pieces") as Tab;
  const facts = summarize(state, collection, now);
  const offers = offersFor(state, collection.address, undefined, now);
  const name = collection.name || short(collection.address);

  useEffect(() => {
    document.title = `${name}, Liwa`;
  }, [name]);

  return (
    <div className="collection page">
      <Head state={state} collection={collection} name={name} />
      <dl className="stats">
        <div><dt>Cheapest</dt><dd>{facts.floor === undefined ? "None" : <Price value={facts.floor} />}</dd></div>
        <div><dt>Best offer</dt><dd>{facts.bestOffer ? <Price value={facts.bestOffer.amount} /> : "None"}</dd></div>
        <div><dt>Traded</dt><dd><Price value={facts.volume} /></dd></div>
        <div><dt>For sale</dt><dd>{facts.listed} of {collection.pieces.size}</dd></div>
        <div><dt>Owners</dt><dd>{facts.owners}</dd></div>
      </dl>
      <Choice label="What to show" options={[["pieces", "Pieces"], ["offers", <>Offers <small>{offers.length}</small></>], ["activity", "Activity"]] as const} value={tab} onChange={(value) => change({ tab: value === "pieces" ? undefined : value })} />
      {tab === "pieces" ? <Pieces state={state} collection={collection} /> : tab === "offers" ? <Offers state={state} collection={collection} /> : <Activity state={state} collection={collection} floor={facts.floor} now={now} />}
    </div>
  );
}

function Head({ state, collection, name }: { state: State; collection: Collection; name: string }) {
  const banner = bannerOf(collection);
  const some = [...collection.pieces.values()].slice(-6);
  return (
    <header className="collection-head">
      {banner ? <img className="banner" src={banner} alt="" /> : <div className="banner made">{some.map((p) => <BannerPiece key={p.key} state={state} piece={p} />)}</div>}
      <div className="collection-words">
        <h1>{name}</h1>
        {collection.about && <p>{collection.about}</p>}
        <p className="by">
          {collection.artist && <>By <Who address={collection.artist} size={22} /></>}
          <a href={explorer("address", collection.address)} target="_blank" rel="noreferrer">Contract <Icon name="out" /></a>
        </p>
      </div>
    </header>
  );
}

function BannerPiece({ state, piece }: { state: State; piece: Piece }) {
  const card = useCard(state, piece);
  return card.small ? <img src={card.small} alt="" /> : <span />;
}

function Pieces({ state, collection }: { state: State; collection: Collection }) {
  const { version } = useMarket();
  const now = useNow();
  const me = useWallet().address;
  const [query, change] = useQuery();
  const sort = (query.get("sort") ?? "cheap") as Sort;
  const density = (query.get("size") ?? "medium") as Density;
  const onlySale = query.has("sale");
  const chosen = [...query].filter(([key]) => !OURS.has(key));
  const wanted = JSON.stringify(chosen);

  const all = useMemo(() => [...collection.pieces.values()].map((piece) => ({ piece, traits: new Map(quickCard(state, piece).traits.map((t) => [t.name, t.value])) })), [state, version, collection]);
  const pieces = useMemo(() => {
    const fit = all.filter(({ piece, traits }) => (!onlySale || liveListing(state, piece, now)) && chosen.every(([name, value]) => traits.get(name) === value));
    return sortPieces(state, fit.map((x) => x.piece), sort, now);
  }, [all, wanted, onlySale, sort, now]);

  // For every trait, count with the other choices in place, so that no filter leads to an empty wall.
  const groups = useMemo(() => {
    const names = [...new Set(all.flatMap(({ traits }) => [...traits.keys()]))].slice(0, 8);
    return names.map((name) => {
      const counts = new Map<string, number>();
      for (const { piece, traits } of all) {
        const value = traits.get(name);
        if (value === undefined || (onlySale && !liveListing(state, piece, now))) continue;
        const others = chosen.every(([key, v]) => key === name || traits.get(key) === v);
        counts.set(value, (counts.get(value) ?? 0) + (others ? 1 : 0));
      }
      return { name, values: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24) };
    });
  }, [all, wanted, onlySale, now]);

  const sweepable = sortPieces(state, pieces.filter((p) => liveListing(state, p, now) && p.owner !== me), "cheap", now);

  return (
    <div className={`browse ${groups.length ? "" : "bare"}`}>
      {groups.length > 0 && (
        <aside className="filters">
          <label className="switch"><input type="checkbox" checked={onlySale} onChange={() => change({ sale: onlySale ? undefined : "yes" })} /><span /> Only what is for sale</label>
          {groups.map(({ name, values }) => (
            <div key={name} className="filter">
              <h3>{name}</h3>
              <div>
                {values.map(([value, count]) => {
                  const on = query.get(name) === value;
                  return <button key={value} type="button" aria-pressed={on} disabled={count === 0 && !on} onClick={() => change({ [name]: on ? undefined : value })}>{value} <small>{count}</small></button>;
                })}
              </div>
            </div>
          ))}
          {(chosen.length > 0 || onlySale) && <Button look="plain" onClick={() => change({ sale: undefined, ...Object.fromEntries(chosen.map(([key]) => [key, undefined])) })}>Clear all</Button>}
        </aside>
      )}
      <div className="browse-main">
        <div className="tools">
          <p>{many(pieces.length, "piece")}</p>
          {sweepable.length > 1 && <Sweep pieces={sweepable} />}
          <Menu label="Order" options={SORTS} value={sort} onChange={(value) => change({ sort: value })} />
          <DensityPicker value={density} onChange={(value) => change({ size: value === "medium" ? undefined : value })} />
        </div>
        {pieces.length > 0 ? (
          <Grid pieces={pieces} density={density}>
            {(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="set" hideSet eager={i < 6} size={density === "large" ? "medium" : "small"} />}
          </Grid>
        ) : <Empty title="No piece fits all of that" />}
      </div>
    </div>
  );
}

/** Takes the cheapest few into the cart with one move. */
function Sweep({ pieces }: { pieces: Piece[] }) {
  const most = Math.min(pieces.length, 12);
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

function Offers({ state, collection }: { state: State; collection: Collection }) {
  const now = useNow();
  const me = useWallet().address;
  const [offering, setOffering] = useState(false);
  const offers = offersFor(state, collection.address, undefined, now);
  const facts = summarize(state, collection, now);
  const mine = [...collection.pieces.values()].filter((p) => p.owner === me && !p.auction);
  return (
    <div className="collection-offers">
      <div>
        <h2>For any piece</h2>
        {offers.length > 0 ? <OfferList offers={offers} collection={collection} /> : <p className="quiet">Nobody has offered yet.</p>}
        {offers.length > 0 && mine.length > 0 && <p className="note">You own {many(mine.length, "piece")} of this collection. Open one of them to accept an offer with it.</p>}
      </div>
      <div className="box">
        {offering ? <OfferForm collection={collection} best={facts.bestOffer?.amount} floor={facts.floor} onDone={() => setOffering(false)} /> : (
          <>
            <p>Offer a price for any piece of {collection.name || "this collection"}. Whoever wants to sell at that price can take it.</p>
            <Button look="main" onClick={() => (me ? setOffering(true) : panel.set("wallet"))}>Offer for any piece</Button>
          </>
        )}
      </div>
    </div>
  );
}

function Activity({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const news = useMemo(() => state.happenings.filter((h) => h.collection === collection.address).reverse(), [state, state.happenings.length, collection]);
  return (
    <div className="collection-activity">
      <SalesChart state={state} collection={collection} floor={floor} now={now} />
      <History state={state} happenings={news} withPiece />
    </div>
  );
}
