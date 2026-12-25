import type { Address } from "viem";
import { named, settle, withdrawOffer } from "../market/actions.ts";
import { quickCard } from "../market/cards.ts";
import { dueFor } from "../market/news.ts";
import { type State, topBid } from "../market/state.ts";
import { Button, Price } from "./bits.tsx";

/** Things that wait for their owner, each with the button that settles it. */
export function Notices({ state, me, now }: { state: State; me: Address; now: number }) {
  const { over, old } = dueFor(state, me, now);
  if (old.length === 0 && over.length === 0) return null;
  return (
    <ul className="notices">
      {over.map(({ piece, won }) => (
        <li key={piece.key}>
          <p>{won ? "You won" : "Your auction is over:"} <b>{quickCard(state, piece).name}</b>, <Price value={topBid(piece.auction!)!.amount} /></p>
          <Button look="main" onClick={() => void settle(named(state, piece))}>{won ? "Take it home" : "Close it and be paid"}</Button>
        </li>
      ))}
      {old.map((offer) => (
        <li key={offer.key}>
          <p>Your offer ran out. <Price value={offer.amount * BigInt(offer.left)} /> is waiting for you.</p>
          <Button look="main" onClick={() => void withdrawOffer(offer)}>Take it back</Button>
        </li>
      ))}
    </ul>
  );
}
