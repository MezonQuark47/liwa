import type { ReactNode } from "react";
import { useWallet } from "../chain/wallet.ts";
import { buy } from "../market/actions.ts";
import { type Card, useCard } from "../market/cards.ts";
import { toggle, useCart } from "../market/cart.ts";
import { piecePath } from "../market/paths.ts";
import { type Listing, liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { Art, Countdown, Icon, Like, Price, Rank } from "./bits.tsx";
import { Flying, takeOff } from "./flight.tsx";
import { useMore } from "./Grid.tsx";
import { panel } from "./panels.ts";
import { Who } from "./people.tsx";
import { Link, usePlace } from "./router.tsx";
import { ago } from "./words.ts";

interface Props {
  state: State;
  piece: Piece;
  now: number;
  /** Tells apart the places on a page where the same piece may show up. */
  spot: string;
  eager?: boolean;
  size?: "small" | "medium" | "large";
  hideSet?: boolean;
  rank?: number;
  picked?: boolean;
  onPick?: () => void;
}

export function PieceCard({ state, piece, now, spot, eager, size, hideSet, rank, picked, onPick }: Props) {
  const card = useCard(state, piece);
  const listing = liveListing(state, piece, now);
  const path = piecePath(state, piece);
  const collection = state.collections.get(piece.collection);

  return (
    <article className={`card ${picked ? "picked" : ""}`}>
      <Link
        to={path}
        className="card-art"
        onClick={(event) => {
          if (onPick) {
            event.preventDefault();
            onPick();
          } else takeOff(`${spot}|${piece.key}`);
        }}
      >
        <Flying spot={spot} pieceKey={piece.key}>
          <div className="card-picture"><Art card={card} eager={eager} size={size} /></div>
        </Flying>
        {onPick && <span className="tick">{picked && <Icon name="check" />}</span>}
      </Link>
      {!onPick && <Like id={piece.key} what={card.name} />}
      <div className="card-text">
        <h3>
          <Link to={path} onClick={() => takeOff(`${spot}|${piece.key}`)}>{card.name}</Link>
          {rank && <Rank place={rank} of={collection!.pieces.size} />}
        </h3>
        {!hideSet && <p className="card-set">{collection?.name || "Unnamed"}</p>}
        <div className="card-line">
          <span className="card-price">{line(piece, listing?.price, now)}</span>
          {!onPick && <Acts state={state} piece={piece} card={card} listing={listing} now={now} spot={spot} />}
        </div>
      </div>
    </article>
  );
}

/** What a visitor can do without opening the page of the piece. */
function Acts({ state, piece, card, listing, now, spot }: { state: State; piece: Piece; card: Card; listing?: Listing; now: number; spot: string }) {
  const me = useWallet().address;
  const { go } = usePlace();
  const inCart = useCart().includes(piece.key);
  if (piece.owner === me) return null;
  if (piece.auction) {
    if (phaseOf(piece.auction, now) === "over") return null;
    return <span className="card-acts"><button type="button" className="card-buy" onClick={() => { takeOff(`${spot}|${piece.key}`); go(piecePath(state, piece)); }}>Bid</button></span>;
  }
  if (!listing) return null;
  return (
    <span className="card-acts">
      <button type="button" className="card-buy" onClick={() => (me ? void buy([{ piece, name: card.name, image: card.small }]) : panel.set("wallet"))}>Buy</button>
      <button type="button" className={`card-add ${inCart ? "in" : ""}`} aria-label={inCart ? "Take out of the cart" : "Put in the cart"} onClick={() => toggle(piece.key)}>
        <Icon name={inCart ? "check" : "plus"} />
      </button>
    </span>
  );
}

function line(piece: Piece, price: bigint | undefined, now: number): ReactNode {
  const { auction } = piece;
  if (auction) {
    const top = topBid(auction);
    if (phaseOf(auction, now) === "over") return "Auction over";
    return top ? <><Price value={top.amount} /> <Countdown ends={auction.ends!} /></> : <>from <Price value={auction.reserve} /></>;
  }
  if (price !== undefined) return <Price value={price} />;
  const last = piece.sales.at(-1);
  return last ? <span className="quiet">Sold for <Price value={last.price} /> {ago(last.time, now)}</span> : <span className="quiet">Not for sale</span>;
}

/** The same pieces as lines of a table, for those who want to compare. */
export function PieceRows({ state, pieces, now, ranks }: { state: State; pieces: Piece[]; now: number; ranks?: Map<string, number> }) {
  const [shown, mark] = useMore(pieces.length);
  const ranked = Boolean(ranks?.size);
  return (
    <>
      <table className="table pieces">
        <thead><tr><th>Piece</th>{ranked && <th>Rarity</th>}<th className="number">Price</th><th className="number">Last sale</th><th>Owner</th><th /></tr></thead>
        <tbody>{pieces.slice(0, shown).map((piece) => <Row key={piece.key} state={state} piece={piece} now={now} rank={ranked ? ranks!.get(piece.id) : undefined} ranked={ranked} />)}</tbody>
      </table>
      {mark}
    </>
  );
}

function Row({ state, piece, now, rank, ranked }: { state: State; piece: Piece; now: number; rank?: number; ranked: boolean }) {
  const card = useCard(state, piece);
  const me = useWallet().address;
  const listing = liveListing(state, piece, now);
  const last = piece.sales.at(-1);
  return (
    <tr className="card">
      <td>
        <Link to={piecePath(state, piece)} className="thing" onClick={() => takeOff(`rows|${piece.key}`)}>
          <Flying spot="rows" pieceKey={piece.key}><Art card={card} /></Flying>
          <b><span className="name">{card.name}</span></b>
        </Link>
      </td>
      {ranked && <td>{rank && <Rank place={rank} of={state.collections.get(piece.collection)!.pieces.size} />}</td>}
      <td className="number">{listing || piece.auction ? line(piece, listing?.price, now) : <span className="quiet">Not for sale</span>}</td>
      <td className="number">{last ? <><Price value={last.price} /> <small>{ago(last.time, now)}</small></> : <span className="quiet">Never sold</span>}</td>
      <td><Who address={piece.owner} me={me} /></td>
      <td className="ends"><span><Acts state={state} piece={piece} card={card} listing={listing} now={now} spot="rows" /><Like id={piece.key} what={card.name} /></span></td>
    </tr>
  );
}
