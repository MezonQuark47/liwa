import { addTransitionType, startTransition, useEffect, useMemo, useState, ViewTransition } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { type Card, useCard } from "../market/cards.ts";
import { findCollection, pathOf, piecePath } from "../market/paths.ts";
import type { Collection, Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { sortPieces } from "../market/view.ts";
import { Art, Empty, Icon, useNow, Who } from "../ui/bits.tsx";
import { changeCourse } from "../ui/flight.tsx";
import { History } from "../ui/History.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, usePlace } from "../ui/router.tsx";
import { Line, Trade } from "../ui/Trade.tsx";
import { many, short } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

export function ItemPage({ slug, id }: { slug: string; id: string }) {
  const { state, phase } = useMarket();
  const collection = findCollection(state, slug);
  const piece = collection?.pieces.get(id);
  if (collection && piece) return <Item key={piece.key} state={state} collection={collection} piece={piece} />;
  if (phase !== "ready") return <Waiting />;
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
          <p className="crumb"><Link to={pathOf(collection)}>{collection.name || short(collection.address)}</Link></p>
          <h1>{card.name}</h1>
          <p className="owner">Belongs to <Who address={piece.owner} me={me} size={22} /></p>
          <Trade state={state} collection={collection} piece={piece} thing={{ piece, name: card.name, image: card.small }} />
        </div>
      </div>
      <div className="item-below">
        <section className="item-about">
          {card.about && <p className="about">{card.about}</p>}
          <Traits collection={collection} card={card} />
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

function Traits({ collection, card }: { collection: Collection; card: Card }) {
  if (card.traits.length === 0) return null;
  return (
    <ul className="traits">
      {card.traits.map(({ name, value }) => (
        <li key={name}>
          <Link to={`${pathOf(collection)}?${new URLSearchParams({ [name]: value })}`}><span>{name}</span><strong>{value}</strong></Link>
        </li>
      ))}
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
  const others = sortPieces(state, [...collection.pieces.values()].filter((p) => p !== piece), "cheap", now).slice(0, 10);
  if (others.length === 0) return null;
  return (
    <section className="more">
      <header><h2>More from {collection.name || "this collection"}</h2><Link to={pathOf(collection)}>All {many(collection.pieces.size, "piece")}</Link></header>
      <div className="strip" data-lenis-prevent-touch>
        {others.map((p) => <PieceCard key={p.key} state={state} piece={p} now={now} spot="more" hideSet />)}
      </div>
    </section>
  );
}

function Large({ card, onClose }: { card: Card; onClose: () => void }) {
  return (
    <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} className="large" aria-label={card.name} onClose={onClose} onClick={onClose}>
      <Art card={card} size="large" eager />
    </dialog>
  );
}
