import { useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { buy, type Named } from "../market/actions.ts";
import { quickCard, useCard } from "../market/cards.ts";
import { drop, sortCart, useCart } from "../market/cart.ts";
import { piecePath } from "../market/paths.ts";
import type { Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Button, Icon, Price, Rolling, useNow } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Link } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { many } from "./words.ts";

export function CartSheet() {
  return (
    <Sheet name="cart" title="Cart" className="side">
      <Contents />
    </Sheet>
  );
}

function Contents() {
  const { state } = useMarket();
  const { address } = useWallet();
  const keys = useCart();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const { good, gone } = sortCart(state, keys, now, address);
  const total = good.reduce((sum, p) => sum + p.listing!.price, 0n);

  const pay = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    const things: Named[] = good.map((piece) => {
      const card = quickCard(state, piece);
      return { piece, name: card.name, image: card.small };
    });
    if (await buy(things)) {
      drop(good.map((p) => p.key));
      panel.set(undefined);
    }
    setBusy(false);
  };

  if (keys.length === 0) {
    return (
      <div className="sheet-empty">
        <p>Nothing here yet. Press the plus on a piece to put it in, then pay for everything at once.</p>
        <Link to="/explore" className="button main">Look around</Link>
      </div>
    );
  }
  return (
    <>
      <ul className="cart-list">
        {good.map((piece) => <Row key={piece.key} state={state} piece={piece} />)}
        {gone.length > 0 && (
          <li className="cart-gone">
            <span>{many(gone.length, "piece is", "pieces are")} no longer for sale</span>
            <button type="button" className="text-button" onClick={() => drop(gone.map((p) => p.key))}>Remove</button>
          </li>
        )}
      </ul>
      <footer className="cart-foot">
        <div className="total">
          <span>{many(good.length, "piece")}</span>
          <strong><Rolling value={total} /> <i>ADI</i></strong>
        </div>
        <Button look="main" busy={busy} disabled={good.length === 0} onClick={pay}>
          {address ? (good.length > 1 ? "Buy all of them" : "Buy") : "Connect a wallet to buy"}
        </Button>
        <p className="note">One transaction for everything. If somebody else is faster with a piece, you get the others and the change back.</p>
      </footer>
    </>
  );
}

function Row({ state, piece }: { state: State; piece: Piece }) {
  const card = useCard(state, piece);
  return (
    <li>
      <Link to={piecePath(state, piece)} className="thumb"><Art card={card} /></Link>
      <div>
        <strong>{card.name}</strong>
        <span className="quiet">{state.collections.get(piece.collection)?.name}</span>
      </div>
      <Price value={piece.listing!.price} />
      <button type="button" className="round small" aria-label={`Take ${card.name} out`} onClick={() => drop([piece.key])}><Icon name="close" /></button>
    </li>
  );
}
