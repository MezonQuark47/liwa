import { addTransitionType, startTransition, useEffect, useMemo, useState, ViewTransition } from "react";
import { isAddress } from "viem";
import { explorer, lower } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { type Card, readAgain, useCard } from "../market/cards.ts";
import { findCollection, pathOf, piecePath } from "../market/paths.ts";
import { type Collection, liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket, visit } from "../market/store.ts";
import { sortTraits } from "../market/traits.ts";
import { offersFor, sortPieces, summarize } from "../market/view.ts";
import { Art, Copy, Empty, Icon, Like, Price, Rank, useNow } from "../ui/bits.tsx";
import { changeCourse } from "../ui/flight.tsx";
import { History } from "../ui/History.tsx";
import { Large } from "../ui/Large.tsx";
import { Who } from "../ui/people.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, usePlace } from "../ui/router.tsx";
import { Line, Trade } from "../ui/Trade.tsx";
import { many, share, short, sizeOf } from "../ui/words.ts";
import { traitQuery } from "./collection/Browse.tsx";
import { Waiting } from "./Waiting.tsx";

export function ItemPage({ slug, id }: { slug: string; id: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  const piece = collection?.pieces.get(id);
  // Pieces of other contracts are looked up by their address, so that anything can be sold here.
  const foreign = !piece && (!collection || collection.kind === "outside") && isAddress(slug, { strict: false }) && /^\d{1,78}$/.test(id);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (foreign && phase === "ready") void visit(lower(slug), id).then((found) => setGone(!found));
  }, [foreign, phase, slug, id]);
  if (collection && piece) return <Item key={piece.key} state={state} collection={collection} piece={piece} />;
  if (phase !== "ready" || (foreign && !gone)) return <Waiting />;
  return <Empty title="There is no such piece"><p>It may have been minted a moment ago. Give it a few seconds.</p><Link to="/explore" className="button main">Look around</Link></Empty>;
}

/** The arrow keys walk through the set. */
function useWalk(state: State, collection: Collection, piece: Piece) {
  const { go } = usePlace();
  const ids = useMemo(() => [...collection.pieces.keys()].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)), [collection, collection.pieces.size]);
  const at = ids.indexOf(piece.id);
  const step = (by: 1 | -1) => {
    const next = collection.pieces.get(ids[(at + by + ids.length) % ids.length]!)!;
    startTransition(() => {
      addTransitionType(by > 0 ? "onward" : "backward");
      changeCourse(next.key);
      go(piecePath(state, next), { replace: true });
    });
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).matches("input, textarea") || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });
  return step;
}

function Item({ state, collection, piece }: { state: State; collection: Collection; piece: Piece }) {
  const card = useCard(state, piece);
  const me = useWallet().address;
  const [large, setLarge] = useState(false);
  const step = useWalk(state, collection, piece);
  const news = state.happenings.filter((h) => h.id === piece.id && h.collection === piece.collection && h.kind !== "withdraw").reverse();

  useEffect(() => {
    document.title = `${card.name}, Liwa`;
  }, [card.name]);

  return (
    <div className="item">
      <div className="item-top">
        <div className="item-art">
          <ViewTransition name={`art-${piece.key}`} share={{ onward: "onward", backward: "backward", default: "fly" }} enter={{ onward: "onward", backward: "backward", default: "none" }} exit={{ onward: "onward", backward: "backward", default: "none" }} default="none">
            <button type="button" className="item-picture" aria-label="See it large" onClick={() => setLarge(true)}><Art card={card} size="large" eager /></button>
          </ViewTransition>
          <button type="button" className="round step back" aria-label="The one before" onClick={() => step(-1)}><Icon name="back" /></button>
          <button type="button" className="round step next" aria-label="The next one" onClick={() => step(1)}><Icon name="next" /></button>
        </div>
        <div className="item-side">
          <div className="item-line">
            <p className="crumb"><Link to={pathOf(collection)}>{collection.name || short(collection.address)}</Link></p>
            <p className="item-acts">
              <Like id={piece.key} what={card.name} />
              <Copy text={window.location.href}><Icon name="link" /> Copy the link</Copy>
              {!piece.work && !piece.seed && <button type="button" className="text-button" title="Ask the contract for the text and the picture again" onClick={() => void readAgain(piece)}><Icon name="again" /> Read again</button>}
            </p>
          </div>
          <h1 className={sizeOf(card.name)}>{card.name}</h1>
          <p className="owner">Belongs to <Who address={piece.owner} me={me} size={22} /></p>
          <AtAGlance state={state} collection={collection} piece={piece} />
          <Trade state={state} collection={collection} piece={piece} thing={{ piece, name: card.name, image: card.small }} />
        </div>
      </div>
      <div className="item-below">
        <section className="item-about">
          {card.about && <p className="about">{card.about}</p>}
          <Traits state={state} collection={collection} card={card} />
          <Facts collection={collection} piece={piece} />
        </section>
        <section>
          <h2>Its story so far</h2>
          <History state={state} happenings={news} />
        </section>
      </div>
      <More state={state} collection={collection} piece={piece} />
      {large && <Large card={card} onClose={() => setLarge(false)} />}
    </div>
  );
}

/** The numbers somebody compares before they decide. */
function AtAGlance({ state, collection, piece }: { state: State; collection: Collection; piece: Piece }) {
  const now = useNow();
  const best = offersFor(state, collection.address, piece.id, now)[0];
  const { floor } = summarize(state, collection, now);
  const last = piece.sales.at(-1);
  const rank = sortTraits(state, collection).ranks.get(piece.id);
  return (
    <dl className="glance">
      <div><dt>Best offer</dt><dd>{best ? <Price value={best.amount} /> : "None"}</dd></div>
      <div><dt>Last sale</dt><dd>{last ? <Price value={last.price} /> : "Never sold"}</dd></div>
      <div><dt>Cheapest here</dt><dd>{floor === undefined ? "None" : <Price value={floor} />}</dd></div>
      {rank && <div><dt>Rarity</dt><dd><Rank place={rank} of={collection.pieces.size} /> <small>of {collection.pieces.size}</small></dd></div>}
    </dl>
  );
}

function Traits({ state, collection, card }: { state: State; collection: Collection; card: Card }) {
  const now = useNow();
  if (card.traits.length === 0) return null;
  const { groups } = sortTraits(state, collection);
  const total = collection.pieces.size;
  return (
    <ul className="traits">
      {card.traits.map(({ name, value }) => {
        const same = groups.get(name)?.get(value) ?? [];
        const [cheapest] = sortPieces(state, same.filter((p) => liveListing(state, p, now)), "cheap", now);
        const inside = <><span>{name}</span><strong>{value}</strong>{same.length > 0 && total > 1 && <small>{share(same.length, total)} have it</small>}{cheapest && total > 1 && <small>from <Price value={cheapest.listing!.price} /></small>}</>;
        return <li key={name}>{same.length > 0 ? <Link to={`${pathOf(collection)}?${traitQuery({ name, value })}`}>{inside}</Link> : <div>{inside}</div>}</li>;
      })}
    </ul>
  );
}

function Facts({ collection, piece }: { collection: Collection; piece: Piece }) {
  const kept = collection.kind === "sadu" ? "Drawn by the contract" : piece.work ? (piece.work.file.length > 0 ? "Whole, on the chain" : "At a link given by the artist") : collection.folder ? "In a folder on the web" : "Wherever its contract says";
  return (
    <dl className="facts">
      <Line name="Contract"><a href={explorer("address", collection.address)} target="_blank" rel="noreferrer">{short(collection.address)} <Icon name="out" /></a></Line>
      <Line name="Number">{piece.id}</Line>
      <Line name="Picture">{kept}</Line>
      {collection.artist && <Line name="Artist"><Who address={collection.artist} /></Line>}
      {collection.royalty > 0 && <Line name="Artist's share">{collection.royalty / 100}% of every sale</Line>}
    </dl>
  );
}

function More({ state, collection, piece }: { state: State; collection: Collection; piece: Piece }) {
  const now = useNow();
  // Copies all look alike, so only those with a price are worth showing.
  const others = sortPieces(state, [...collection.pieces.values()].filter((p) => p !== piece && (!collection.edition || liveListing(state, p, now))), "cheap", now).slice(0, 10);
  if (others.length === 0) return null;
  return (
    <section className="more">
      <header><h2>{collection.edition ? "Other copies for sale" : `More from ${collection.name || "this collection"}`}</h2><Link to={pathOf(collection)}>All {collection.edition ? many(collection.pieces.size, "copy", "copies") : many(collection.pieces.size, "piece")}</Link></header>
      <div className="strip" data-lenis-prevent-touch>
        {others.map((p) => <PieceCard key={p.key} state={state} piece={p} now={now} spot="more" hideSet />)}
      </div>
    </section>
  );
}
