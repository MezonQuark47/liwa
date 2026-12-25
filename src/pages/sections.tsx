import type { ReactNode } from "react";
import { deployment, FAUCET } from "../chain/config.ts";
import { coverOf, isHouse, useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import { type Collection, liveListing, type Piece, type State } from "../market/state.ts";
import { onShow, openAuctions, piecesOnShow, type Running, sortPieces, summarize } from "../market/view.ts";
import { Art, Countdown, Price } from "../ui/bits.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link } from "../ui/router.tsx";
import { many, sizeOf } from "../ui/words.ts";
import { Feature, sortEditions } from "./Editions.tsx";
import { Loom } from "./Weave.tsx";

export interface HomeProps {
  state: State;
  now: number;
}

export function Head({ title, to, more }: { title: string; to?: string; more?: ReactNode }) {
  return <header className="section-head"><h2>{title}</h2>{to && <Link to={to}>{more}</Link>}</header>;
}

/** Our own collections first. On an open market anyone can flood the lists, and the front page should survive that. */
const trusted = (collection: Collection) => isHouse(collection.address) || collection.sales.length > 2;
export const front = (state: State, pieces: Piece[]) => pieces.filter((p) => trusted(state.collections.get(p.collection)!));

export function Closing({ state, now }: HomeProps) {
  const running = openAuctions(state, now).filter((r) => front(state, [r.piece]).length > 0).slice(0, 4);
  if (running.length === 0) return null;
  return (
    <section className="closing">
      <Head title="Going once, going twice" to="/explore?show=auctions" more="All auctions" />
      <div className="closing-row">{running.map((r) => <Lot key={r.piece.key} state={state} {...r} />)}</div>
    </section>
  );
}

function Lot({ state, piece, auction }: { state: State } & Running) {
  const card = useCard(state, piece);
  const top = auction.bids.at(-1);
  return (
    <Link to={piecePath(state, piece)} className="lot" onClick={() => takeOff(`lot|${piece.key}`)}>
      <Flying spot="lot" pieceKey={piece.key}><div className="card-picture"><Art card={card} size="medium" /></div></Flying>
      <div className="lot-words">
        <h3>{card.name}</h3>
        <p><span>{top ? "Highest bid" : "Bids start at"}</span><Price value={top?.amount ?? auction.reserve} /></p>
        <p><span>{auction.ends ? "Ends in" : "First bid starts the clock"}</span>{auction.ends && <Countdown ends={auction.ends} />}</p>
      </div>
    </Link>
  );
}

export function Sets({ state, now }: HomeProps) {
  const sets = onShow(state)
    .filter((c) => c.pieces.size > 0 && c.name && !c.edition && trusted(c) && c.address !== deployment.sadu && c.address !== deployment.fanous)
    .sort((a, b) => Number(isHouse(b.address)) - Number(isHouse(a.address)) || (a.volume === b.volume ? deployment.house.indexOf(a.address) - deployment.house.indexOf(b.address) : a.volume < b.volume ? 1 : -1))
    .slice(0, 5);
  return (
    <section className="sets-section">
      {sets.map((c) => <SetRow key={c.address} state={state} collection={c} now={now} />)}
    </section>
  );
}

function SetRow({ state, collection, now }: HomeProps & { collection: Collection }) {
  const facts = summarize(state, collection, now);
  // What is up for auction has a place of its own on this page.
  const shown = sortPieces(state, [...collection.pieces.values()].filter((p) => !p.auction), "cheap", now).slice(0, 4);
  const first = collection.pieces.values().next().value!;
  const card = useCard(state, first);
  return (
    <article className="set">
      <Link to={pathOf(collection)} className="set-cover"><img src={coverOf(collection) ?? card.large} alt="" loading="lazy" /></Link>
      <div className="set-words">
        <h2 className={sizeOf(collection.name)}><Link to={pathOf(collection)}>{collection.name}</Link></h2>
        <p>{collection.about}</p>
        <p className="set-facts">
          {many(collection.pieces.size, "piece")}{facts.floor !== undefined && <>, from <Price value={facts.floor} /></>}
        </p>
      </div>
      <div className="set-pieces">{shown.map((p) => <PieceCard key={p.key} state={state} piece={p} now={now} spot="set-row" hideSet />)}</div>
    </article>
  );
}

/** The edition that can be taken at the moment. Ours, or one that enough people wanted. */
export function OpenEdition({ state, now }: HomeProps) {
  const open = sortEditions(state, now).open.find((c) => isHouse(c.address) || c.edition!.taken.size > 4);
  return open ? <Feature state={state} collection={open} lead={<p className="quiet">Open edition, <Link to="/editions">see all of them</Link></p>} /> : null;
}

export function Fresh({ state, now }: HomeProps) {
  const pieces = sortPieces(state, front(state, piecesOnShow(state)).filter((p) => liveListing(state, p, now)), "recent", now).slice(0, 10);
  if (pieces.length === 0) return null;
  return (
    <section>
      <Head title="Just put up for sale" to="/explore" more="Everything for sale" />
      <div className="grid medium">{pieces.map((p) => <PieceCard key={p.key} state={state} piece={p} now={now} spot="fresh" />)}</div>
    </section>
  );
}

export function LoomInvite({ state, now }: HomeProps) {
  const sadu = state.collections.get(deployment.sadu);
  const last = sadu && [...sadu.pieces.values()].at(-1);
  return (
    <section className="invite">
      <div>
        <h2>Weave one yourself</h2>
        <p>One thousand cloths in the manner of al-sadu. The contract draws every thread, and weaving one is free.</p>
        <Link to="/weave" className="button main">Go to the loom</Link>
        {sadu && <p className="quiet">{sadu.pieces.size} are woven so far</p>}
      </div>
      {last && <Loom key={last.key} state={state} piece={last} now={now} />}
    </section>
  );
}

export function StudioInvite({ state }: HomeProps) {
  const lantern = deployment.fanous && state.piece(deployment.fanous, "1");
  return lantern ? <Lantern state={state} piece={lantern} /> : null;
}

function Lantern({ state, piece }: { state: State; piece: Piece }) {
  const card = useCard(state, piece);
  return (
    <section className="invite studio">
      <Link to={piecePath(state, piece)} aria-label={card.name} onClick={() => takeOff(`studio|${piece.key}`)}>
        <Flying spot="studio" pieceKey={piece.key}><div className="card-picture"><Art card={card} size="large" /></div></Flying>
      </Link>
      <div>
        <h2>Leave a picture on the chain</h2>
        <p>The whole picture, not a link to it. This lantern was read from three contracts a moment ago, and yours can hang next to it.</p>
        <Link to="/create" className="button main">Make something</Link>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-brand"><span>Liwa</span><span lang="ar">ليوا</span></div>
      <p>Named after the oasis where the date palms end and the Empty Quarter begins.</p>
      <nav>
        <Link to="/explore">Explore</Link>
        <Link to="/collections">Collections</Link>
        <Link to="/editions">Editions</Link>
        <Link to="/activity">Activity</Link>
        <Link to="/weave">Weave</Link>
        <Link to="/create">Create</Link>
        <a href={FAUCET} target="_blank" rel="noreferrer">Free test ADI</a>
        <a href="https://github.com/MezonQuark47/liwa" target="_blank" rel="noreferrer">Source</a>
      </nav>
      <p className="quiet">Runs on ADI Chain Testnet. Coins here have no value.</p>
    </footer>
  );
}
