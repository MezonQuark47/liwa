import { type ReactNode, useEffect, useMemo } from "react";
import { faceOf, isHouse, useCard } from "../market/cards.ts";
import { pathOf } from "../market/paths.ts";
import { type Collection, type Stage, stageOf, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { onShow } from "../market/view.ts";
import { Art, Countdown, Like, Price, useNow } from "../ui/bits.tsx";
import { Who } from "../ui/people.tsx";
import { Link } from "../ui/router.tsx";
import { ago, sizeOf, when } from "../ui/words.ts";
import { Progress } from "./collection/EditionTop.tsx";
import { Waiting } from "./Waiting.tsx";

/** Editions in the order somebody would want to see them: what can be taken now, what comes next, what is over. */
export function sortEditions(state: State, now: number): Record<"open" | "soon" | "over", Collection[]> {
  const all = onShow(state).filter((c) => c.edition);
  const at = (...stages: Stage[]) => all.filter((c) => stages.includes(stageOf(c, now)));
  return {
    open: at("open", "early").sort((a, b) => Number(isHouse(b.address)) - Number(isHouse(a.address)) || b.since - a.since),
    soon: at("soon").sort((a, b) => a.edition!.from - b.edition!.from),
    over: at("over").sort((a, b) => b.since - a.since),
  };
}

export function Editions() {
  const { state, phase, version } = useMarket();
  const now = useNow();
  const { open, soon, over } = useMemo(() => sortEditions(state, now), [state, version, now]);

  useEffect(() => {
    document.title = "Editions, Liwa";
  }, []);

  if (phase === "loading") return <Waiting />;
  const [first, ...rest] = open;
  return (
    <div className="editions page">
      <header className="page-head">
        <h1>Editions</h1>
        <p>One picture, many numbered copies</p>
      </header>
      {first ? <Feature state={state} collection={first} /> : <p className="lead">Nothing is open at the moment. <Link to="/create?as=edition">Open the first one</Link></p>}
      <Shelf title="Also open" state={state} collections={rest} now={now} />
      <Shelf title="Coming up" state={state} collections={soon} now={now} />
      <Shelf title="Over" state={state} collections={over} now={now} />
      {first && <p className="lead end-line">Anybody can open an edition: choose the price, the number of copies and how long it runs. <Link to="/create?as=edition">Make one</Link></p>}
    </div>
  );
}

function Shelf({ title, state, collections, now }: { title: string; state: State; collections: Collection[]; now: number }) {
  if (collections.length === 0) return null;
  return (
    <section className="edition-shelf">
      <header className="section-head"><h2>{title}</h2></header>
      <div className="grid large">{collections.map((c) => <EditionCard key={c.address} state={state} collection={c} now={now} />)}</div>
    </section>
  );
}

/** The one edition worth the whole width of a page. */
export function Feature({ state, collection, lead }: { state: State; collection: Collection; lead?: ReactNode }) {
  const card = useCard(state, faceOf(collection)!);
  const { price, until } = collection.edition!;
  return (
    <section className="feature">
      <Link to={pathOf(collection)} aria-label={collection.name}><div className="card-picture"><Art card={card} size="large" eager={!lead} /></div></Link>
      <div>
        {lead}
        <h2 className={sizeOf(collection.name)}><Link to={pathOf(collection)}>{collection.name}</Link></h2>
        <p className="owner">By <Who address={collection.artist!} size={22} /></p>
        <p>{collection.about}</p>
        <Progress collection={collection} />
        <Link to={pathOf(collection)} className="button main">{price > 0n ? <>Take a copy for <Price value={price} /></> : "Take a copy, it is free"}</Link>
        {until > 0 && <p className="quiet">Ends in <Countdown ends={until} /></p>}
      </div>
    </section>
  );
}

function EditionCard({ state, collection, now }: { state: State; collection: Collection; now: number }) {
  const card = useCard(state, faceOf(collection)!);
  const stage = stageOf(collection, now);
  const { price, from, until, early } = collection.edition!;
  return (
    <article className={`card edition-card ${stage}`}>
      <Link to={pathOf(collection)} className="card-art"><div className="card-picture"><Art card={card} size="medium" /></div></Link>
      <Like id={collection.address} what={collection.name} />
      <div className="card-text">
        <h3><Link to={pathOf(collection)}>{collection.name}</Link><span>{price > 0n ? <Price value={price} /> : "Free"}</span></h3>
        <p className="card-set">By <Who address={collection.artist!} size={16} /></p>
        {stage !== "soon" && <Progress collection={collection} />}
        <p className="edition-when">
          {stage === "soon" ? <>Opens {when(early?.from ?? from)}</>
            : stage === "early" ? <>For everybody in <Countdown ends={from} /></>
            : stage === "over" ? (until > 0 && until <= now ? `Ended ${ago(until, now)}` : "All copies are taken")
            : until > 0 ? <>Ends in <Countdown ends={until} /></>
            : "Open until the last copy"}
        </p>
      </div>
    </article>
  );
}
