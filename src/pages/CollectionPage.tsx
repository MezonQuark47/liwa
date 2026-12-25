import { useEffect, useMemo } from "react";
import { explorer } from "../chain/config.ts";
import { bannerOf, isHouse, useCard } from "../market/cards.ts";
import { findCollection } from "../market/paths.ts";
import type { Collection, HappeningKind, Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { sortTraits } from "../market/traits.ts";
import { DAY, offersFor, summarize, trend } from "../market/view.ts";
import { Change, Copy, Empty, Icon, Like, Price, useNow } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { History } from "../ui/History.tsx";
import { House, Who } from "../ui/people.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { SalesChart } from "../ui/SalesChart.tsx";
import { short, sizeOf } from "../ui/words.ts";
import { GROUPS, KindChoice } from "./Activity.tsx";
import { Browse } from "./collection/Browse.tsx";
import { EditionTop } from "./collection/EditionTop.tsx";
import { Owners } from "./collection/Owners.tsx";
import { Traits } from "./collection/Traits.tsx";
import { Wanted } from "./collection/Wanted.tsx";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "offers" | "traits" | "owners" | "activity";

export function CollectionPage({ slug }: { slug: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  if (collection) return <Inside key={collection.address} state={state} collection={collection} />;
  if (phase !== "ready") return <Waiting />;
  return <Empty title="There is no such collection"><Link to="/explore" className="button main">Look around</Link></Empty>;
}

function Inside({ state, collection }: { state: State; collection: Collection }) {
  const name = collection.name || short(collection.address);
  useEffect(() => {
    document.title = `${name}, Liwa`;
  }, [name]);

  return (
    <div className={collection.edition ? "edition page" : "collection page"}>
      {collection.edition ? <EditionTop state={state} collection={collection} /> : <Head state={state} collection={collection} name={name} />}
      {collection.pieces.size > 0 && <Tabs state={state} collection={collection} />}
    </div>
  );
}

function Tabs({ state, collection }: { state: State; collection: Collection }) {
  const now = useNow();
  const [query, change] = useQuery();
  const tab = (query.get("tab") ?? "pieces") as Tab;
  const facts = summarize(state, collection, now);
  const offers = offersFor(state, collection.address, undefined, now).length;
  const { groups } = sortTraits(state, collection);
  const tabs = [
    ["pieces", collection.edition ? "Copies" : "Pieces"],
    ["offers", offers > 0 ? <>Offers <small>{offers}</small></> : "Offers"],
    ...(groups.size > 0 ? [["traits", "Traits"] as const] : []),
    ["owners", "Owners"],
    ["activity", "Activity"],
  ] as const;

  return (
    <>
      <dl className="stats">
        <div><dt>Cheapest</dt><dd>{facts.floor === undefined ? "None" : <><Price value={facts.floor} /> <Change value={trend(collection, facts.floor, now - DAY).change || undefined} /></>}</dd></div>
        <div><dt>Best offer</dt><dd>{facts.bestOffer ? <Price value={facts.bestOffer.amount} /> : "None"}</dd></div>
        <div><dt>Traded</dt><dd><Price value={facts.volume} /></dd></div>
        <div><dt>For sale</dt><dd>{facts.listed} of {collection.pieces.size}</dd></div>
        <div><dt>Owners</dt><dd>{facts.owners}</dd></div>
      </dl>
      <Choice label="What to show" options={tabs} value={tab} onChange={(value) => change({ tab: value === "pieces" ? undefined : value, kind: undefined, for: undefined, is: undefined })} />
      {tab === "offers" ? <Wanted state={state} collection={collection} />
        : tab === "traits" ? <Traits state={state} collection={collection} />
        : tab === "owners" ? <Owners state={state} collection={collection} />
        : tab === "activity" ? <Activity state={state} collection={collection} floor={facts.floor} now={now} />
        : <Browse state={state} collection={collection} />}
    </>
  );
}

function Head({ state, collection, name }: { state: State; collection: Collection; name: string }) {
  const banner = bannerOf(collection);
  const some = [...collection.pieces.values()].slice(-6);
  return (
    <header className="collection-head">
      {banner ? <img className="banner" src={banner} alt="" /> : <div className="banner made">{some.map((p) => <BannerPiece key={p.key} state={state} piece={p} />)}</div>}
      <div className="collection-words">
        <h1 className={sizeOf(name)}>{name}</h1>
        {collection.about && <p>{collection.about}</p>}
        <p className="by">
          {collection.artist && <>By <Who address={collection.artist} size={22} /></>}
          {isHouse(collection.address) && <House />}
          <Like id={collection.address} what={name} />
          <Copy text={window.location.href}><Icon name="link" /> Copy the link</Copy>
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

function Activity({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const [query] = useQuery();
  const kinds: HappeningKind[] | undefined = GROUPS[query.get("kind") ?? "all"];
  const news = useMemo(
    () => state.happenings.filter((h) => h.collection === collection.address && (!kinds || kinds.includes(h.kind))).reverse(),
    [state, state.happenings.length, collection, kinds],
  );
  return (
    <div className="collection-activity">
      <SalesChart state={state} collection={collection} floor={floor} now={now} />
      <KindChoice />
      <History key={query.get("kind")} state={state} happenings={news} withPiece />
    </div>
  );
}
