import { useState } from "react";
import { list, named } from "../market/actions.ts";
import { useCard } from "../market/cards.ts";
import type { Piece, State } from "../market/state.ts";
import { summarize } from "../market/view.ts";
import { Art, Button, useNow } from "./bits.tsx";
import { Choice, LASTS, until } from "./fields.tsx";
import { panel } from "./panels.ts";
import { Sheet } from "./Sheet.tsx";
import { coins, many, readCoins } from "./words.ts";

/** Puts several pieces up for sale in one transaction, each at a price of its own. */
export function PricesSheet(props: { state: State; pieces: Piece[]; onDone: () => void }) {
  return <Sheet name="prices" title="What should they cost" className="side"><Prices {...props} /></Sheet>;
}

function Prices({ state, pieces, onDone }: { state: State; pieces: Piece[]; onDone: () => void }) {
  const now = useNow();
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(pieces.map((p) => [p.key, p.listing ? plain(p.listing.price) : ""])));
  const [same, setSame] = useState("");
  const [days, setDays] = useState<number>(30);
  const [busy, setBusy] = useState(false);
  const fill = (value: (piece: Piece) => string) => setPrices(Object.fromEntries(pieces.map((p) => [p.key, value(p)])));
  const floors = new Map([...new Set(pieces.map((p) => p.collection))].map((c) => [c, summarize(state, state.collections.get(c)!, now).floor]));
  const values = pieces.map((p) => readCoins(prices[p.key] ?? ""));
  const missing = values.filter((v) => v === undefined).length;
  const rest = pieces.reduce((sum, p, i) => sum + ((values[i] ?? 0n) * BigInt(10_000 - state.fee - state.collections.get(p.collection)!.royalty)) / 10_000n, 0n);

  const go = async () => {
    setBusy(true);
    const done = await list(pieces.map((p) => named(state, p)), values as bigint[], until(days));
    setBusy(false);
    if (!done) return;
    panel.set(undefined);
    onDone();
  };

  return (
    <>
      <div className="same">
        <label className="field">
          <span>One price for all</span>
          <input inputMode="decimal" value={same} placeholder="0" onChange={(event) => { setSame(event.target.value); fill(() => event.target.value); }} />
        </label>
        {[...floors.values()].some((f) => f !== undefined) && <Button onClick={() => { setSame(""); fill((p) => { const floor = floors.get(p.collection); return floor ? plain(floor) : (prices[p.key] ?? ""); }); }}>Cheapest of each set</Button>}
      </div>
      <ul className="cart-list prices">
        {pieces.map((piece) => <Row key={piece.key} state={state} piece={piece} value={prices[piece.key] ?? ""} onChange={(value) => setPrices({ ...prices, [piece.key]: value })} />)}
      </ul>
      <footer className="cart-foot">
        <Choice label="For how long" options={LASTS} value={days} onChange={setDays} />
        <div className="total"><span>You get, when all are sold</span><strong>{coins(rest)} <i>ADI</i></strong></div>
        <Button look="main" busy={busy} disabled={missing > 0} onClick={go}>{missing > 0 ? `${many(missing, "price is", "prices are")} missing` : `Put ${pieces.length === 1 ? "it" : `all ${pieces.length}`} up for sale`}</Button>
      </footer>
    </>
  );
}

const plain = (amount: bigint) => coins(amount).replaceAll(",", "");

function Row({ state, piece, value, onChange }: { state: State; piece: Piece; value: string; onChange: (value: string) => void }) {
  const card = useCard(state, piece);
  return (
    <li>
      <span className="thumb"><Art card={card} /></span>
      <div><strong>{card.name}</strong><span className="quiet">{state.collections.get(piece.collection)?.name}</span></div>
      <label className="price-box"><input inputMode="decimal" aria-label={`Price of ${card.name}`} value={value} placeholder="0" onChange={(event) => onChange(event.target.value)} /> ADI</label>
    </li>
  );
}
