import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Address, isAddress } from "viem";
import { lower } from "../chain/config.ts";
import { Cover } from "../pages/Collections.tsx";
import { quickCard, useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import { personPath } from "../market/people.ts";
import { type Collection, leastBid, liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { onShow, piecesOnShow } from "../market/view.ts";
import { Art, Price, useNow } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Face, nameOf } from "./people.tsx";
import { Link, usePlace } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { many, short } from "./words.ts";

type Hit = { to: string; key: string } & ({ piece: Piece } | { collection: Collection } | { address: Address });

function find(state: State, words: string): Hit[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const person = (address: Address): Hit => ({ to: personPath(state, address), key: address, address });
  if (isAddress(words, { strict: false })) {
    const collection = state.collections.get(lower(words));
    return collection ? [{ to: pathOf(collection), key: collection.address, collection }] : [person(lower(words))];
  }
  const fits = (text: string) => wanted.every((w) => text.includes(w));
  const collections = onShow(state).filter((c) => fits(c.name.toLowerCase())).slice(0, 4);
  const pieces: Piece[] = [];
  for (const piece of piecesOnShow(state)) {
    const card = quickCard(state, piece);
    if (fits([card.name, state.collections.get(piece.collection)?.name, ...card.traits.map((t) => t.value)].join(" ").toLowerCase())) pieces.push(piece);
    if (pieces.length === 24) break;
  }
  const people = wanted.length === 0 ? [] : [...state.people].filter(([, { name }]) => name && fits(name.toLowerCase())).slice(0, 4);
  return [
    ...collections.map((collection) => ({ to: pathOf(collection), key: collection.address, collection })),
    ...people.map(([address]) => person(address)),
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
        autoFocus value={words} placeholder="Pearl, sunset, rose, or somebody's name" aria-label="Search" spellCheck={false}
        onChange={(event) => { setWords(event.target.value); setAt(0); }} onKeyDown={press}
      />
      {hits.length > 0 ? (
        <ul ref={list} className="hits" data-lenis-prevent>
          {hits.map((hit, i) => (
            <li key={hit.key} className={i === at ? "at" : ""} onMouseMove={() => at !== i && setAt(i)}>
              <Link to={hit.to}>
                {"piece" in hit ? <PieceHit state={state} piece={hit.piece} />
                  : "collection" in hit ? <CollectionHit state={state} collection={hit.collection} />
                  : <><Face address={hit.address} size={48} /><strong>{nameOf(state, hit.address)}</strong><span className="quiet">Person, {short(hit.address)}</span></>}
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
  const { edition, pieces } = collection;
  return (
    <>
      <Cover state={state} collection={collection} size={48} />
      <strong>{collection.name || short(collection.address)}</strong>
      <span className="quiet">{edition ? `Edition, ${many(pieces.size, "copy", "copies")}` : `Collection, ${many(pieces.size, "piece")}`}</span>
    </>
  );
}
