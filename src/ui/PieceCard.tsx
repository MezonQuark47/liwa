import type { ReactNode } from "react";
import { useWallet } from "../chain/wallet.ts";
import { buy } from "../market/actions.ts";
import { useCard } from "../market/cards.ts";
import { toggle, useCart } from "../market/cart.ts";
import { piecePath } from "../market/paths.ts";
import { liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { Art, Countdown, Icon, Price } from "./bits.tsx";
import { Flying, takeOff } from "./flight.tsx";
import { panel } from "./panels.ts";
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
  picked?: boolean;
  onPick?: () => void;
}

export function PieceCard({ state, piece, now, spot, eager, size, hideSet, picked, onPick }: Props) {
  const card = useCard(state, piece);
  const me = useWallet().address;
  const { go } = usePlace();
  const inCart = useCart().includes(piece.key);
  const listing = liveListing(state, piece, now);
  const path = piecePath(state, piece);
  const forSale = listing && piece.owner !== me;

  const buyNow = () => {
    if (me) void buy([{ piece, name: card.name, image: card.small }]);
    else panel.set("wallet");
  };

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
      <div className="card-text">
        <h3>
          <Link to={path} onClick={() => takeOff(`${spot}|${piece.key}`)}>{card.name}</Link>
        </h3>
        {!hideSet && <p className="card-set">{state.collections.get(piece.collection)?.name || "Unnamed"}</p>}
        <div className="card-line">
          <span className="card-price">{line(piece, listing?.price, now)}</span>
          {!onPick && forSale && (
            <span className="card-acts">
              <button type="button" className="card-buy" onClick={buyNow}>Buy</button>
              <button type="button" className={`card-add ${inCart ? "in" : ""}`} aria-label={inCart ? "Take out of the cart" : "Put in the cart"} onClick={() => toggle(piece.key)}>
                <Icon name={inCart ? "check" : "plus"} />
              </button>
            </span>
          )}
          {!onPick && piece.auction && phaseOf(piece.auction, now) !== "over" && piece.owner !== me && (
            <span className="card-acts">
              <button type="button" className="card-buy" onClick={() => { takeOff(`${spot}|${piece.key}`); go(path); }}>Bid</button>
            </span>
          )}
        </div>
      </div>
    </article>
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
