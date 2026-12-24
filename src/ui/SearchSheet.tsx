import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { isAddress } from "viem";
import { coverOf, quickCard, useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import { type Collection, leastBid, liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { allPieces } from "../market/view.ts";
import { Art, Price, Swatch, useNow } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Link, usePlace } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { many, short } from "./words.ts";

type Hit = { to: string; key: string } & ({ piece: Piece } | { collection: Collection } | { address: string });

function find(state: State, words: string): Hit[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (isAddress(words, { strict: false })) return [{ to: `/u/${words.toLowerCase()}`, key: words, address: words.toLowerCase() }];
  const fits = (text: string) => wanted.every((w) => text.includes(w));
  const collections = [...state.collections.values()].filter((c) => fits(c.name.toLowerCase())).slice(0, 4);
  const pieces: Piece[] = [];
  for (const piece of allPieces(state)) {
    const card = quickCard(state, piece);
    if (fits([card.name, state.collections.get(piece.collection)?.name, ...card.traits.map((t) => t.value)].join(" ").toLowerCase())) pieces.push(piece);
    if (pieces.length === 24) break;
  }
  return [
    ...collections.map((collection) => ({ to: pathOf(collection), key: collection.address, collection })),
    ...pieces.map((piece) => ({ to: piecePath(state, piece), key: piece.key, piece })),
  ];
}

export function SearchSheet() {
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      const typing = (event.target as HTMLElement).matches?.("input, textarea");
      if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") || (event.key === "/" && !typing)) {
        event.preventDefault();
        panel.set(panel.get() === "search" ? undefined : "search");
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  return (
    <Sheet name="search" title="Search" className="search">
      <Search />
    </Sheet>
  );
}

function Search() {
  const { state, version } = useMarket();
  const { go } = usePlace();
  const [words, setWords] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const hits = useMemo(() => find(state, words.trim()), [state, version, words]);

  const press = (event: KeyboardEvent) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step) {
      event.preventDefault();
      const next = Math.min(Math.max(at + step, 0), hits.length - 1);
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && hits[at]) go(hits[at].to);
  };

  return (
    <>
      <input
        autoFocus value={words} placeholder="Pearl, sunset, rose, or an address" aria-label="Search" spellCheck={false}
        onChange={(event) => { setWords(event.target.value); setAt(0); }} onKeyDown={press}
      />
      {hits.length > 0 ? (
        <ul ref={list} className="hits" data-lenis-prevent>
          {hits.map((hit, i) => (
            <li key={hit.key} className={i === at ? "at" : ""} onMouseMove={() => at !== i && setAt(i)}>
              <Link to={hit.to}>
                {"piece" in hit ? <PieceHit state={state} piece={hit.piece} />
                  : "collection" in hit ? <CollectionHit state={state} collection={hit.collection} />
                  : <><Swatch address={hit.address} size={44} /><strong>{short(hit.address)}</strong></>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sheet-empty">Nothing by that name. Try a colour, a thing or an hour of the day.</p>
      )}
    </>
  );
}

function PieceHit({ state, piece }: { state: State; piece: Piece }) {
  const now = useNow();
  const card = useCard(state, piece);
  const listing = liveListing(state, piece, now);
  return (
    <>
      <Art card={card} />
      <strong>{card.name}</strong>
      <span className="quiet">{state.collections.get(piece.collection)?.name}</span>
      {listing ? <Price value={listing.price} /> : piece.auction && <span>from <Price value={leastBid(piece.auction)} /></span>}
    </>
  );
}

function CollectionHit({ state, collection }: { state: State; collection: Collection }) {
  const first = collection.pieces.values().next().value;
  const card = first && quickCard(state, first);
  const cover = coverOf(collection) ?? card?.small;
  return (
    <>
      {cover ? <Art card={{ name: "", about: "", traits: [], small: cover, color: card?.color }} /> : <Swatch address={collection.address} size={44} />}
      <strong>{collection.name || short(collection.address)}</strong>
      <span className="quiet">Collection, {many(collection.pieces.size, "piece")}</span>
    </>
  );
}
