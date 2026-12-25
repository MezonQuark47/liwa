import { useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { makeOffer, type Named, named, sellTo, withdrawOffer } from "../market/actions.ts";
import { useCard } from "../market/cards.ts";
import { type Collection, covers, liveListing, marksFor, type Offer, type Piece, type State } from "../market/state.ts";
import { markedTrait, sortTraits, type Target } from "../market/traits.ts";
import { sortPieces } from "../market/view.ts";
import { Art, Button, Icon, Price, useNow } from "./bits.tsx";
import { Amount, Choice, LASTS, Stepper, until } from "./fields.tsx";
import { Menu } from "./Menu.tsx";
import { panel } from "./panels.ts";
import { Who } from "./people.tsx";
import { Sheet } from "./Sheet.tsx";
import { coins, left, many, readCoins } from "./words.ts";

/** What comes after the price: "for any Dana", "each for 3 with Hour: Night". */
export function aimOf(state: State, { collection: address, any, marks, left }: Pick<Offer, "collection" | "any" | "marks" | "left">): string {
  if (!any) return "for this piece";
  const collection = state.collections.get(address);
  const trait = marks && collection && markedTrait(state, collection, marks);
  if (trait) return `${left > 1 ? `each for ${left}` : "for one"} with ${trait.name}: ${trait.value}`;
  if (marks) return left > 1 ? `each for ${left} of the chosen pieces` : "for one of the chosen pieces";
  return left > 1 ? `each for any ${left} of ${collection?.name || "the collection"}` : `for any ${collection?.name || "piece"}`;
}

interface ListProps {
  state: State;
  offers: Offer[];
  /** The piece that would be sold, on pages about a single one. */
  sell?: Named;
  /** On pages about more than one piece the owner chooses first. */
  onSell?: (offer: Offer) => void;
}

/** Open offers, with the one thing the viewer can do about each of them. */
export function OfferList({ state, offers, sell, onSell }: ListProps) {
  const me = useWallet().address;
  const now = useNow();
  const act = (offer: Offer) => {
    if (offer.maker === me) return <Button onClick={() => void withdrawOffer(offer)}>Take back</Button>;
    if (offer.until < now || !(sell || onSell)) return <span />;
    if (sell) return <Button onClick={() => void sellTo([{ thing: sell, offer }])}>Accept</Button>;
    return sellable(state, offer, me).length > 0 ? <Button onClick={() => onSell!(offer)}>Sell to it</Button> : <span />;
  };
  return (
    <ul className="offers">
      {offers.map((offer) => (
        <li key={offer.key}>
          <Price value={offer.amount} />
          <span className="quiet">{aimOf(state, offer)}</span>
          <Who address={offer.maker} me={me} />
          <span className="time">{offer.until < now ? "over" : `${left(offer.until - now)} left`}</span>
          {act(offer)}
        </li>
      ))}
    </ul>
  );
}

/** What somebody owns that an offer is good for. */
function sellable(state: State, offer: Offer, me: string | undefined): Piece[] {
  if (!me) return [];
  return [...(state.collections.get(offer.collection)?.pieces.values() ?? [])].filter((p) => p.owner === me && !p.auction && covers(offer, p.id));
}

/** Lets an owner choose which of their pieces go to an offer. */
export function SellSheet({ state, offer }: { state: State; offer?: Offer }) {
  return (
    <Sheet name="sell" title="Sell to this offer" className="side">
      {offer && <Pick key={offer.key} state={state} offer={offer} />}
    </Sheet>
  );
}

function Pick({ state, offer }: { state: State; offer: Offer }) {
  const me = useWallet().address;
  const pieces = sellable(state, offer, me);
  const [picked, setPicked] = useState<string[]>(pieces.length === 1 ? [pieces[0]!.key] : []);
  const [busy, setBusy] = useState(false);
  const collection = state.collections.get(offer.collection)!;
  const rest = 10_000n - BigInt(state.fee + collection.royalty);
  const things = pieces.filter((p) => picked.includes(p.key)).map((p) => named(state, p));
  const toggle = (key: string) => setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key].slice(-offer.left));

  const go = async () => {
    setBusy(true);
    if (await sellTo(things.map((thing) => ({ thing, offer })))) panel.set(undefined);
    setBusy(false);
  };

  return (
    <>
      <p className="quiet"><Who address={offer.maker} /> pays <Price value={offer.amount} /> {aimOf(state, offer)}.</p>
      <ul className="picks">
        {pieces.map((piece) => <PickOne key={piece.key} state={state} piece={piece} on={picked.includes(piece.key)} onToggle={() => toggle(piece.key)} />)}
      </ul>
      <footer className="cart-foot">
        <div className="total"><span>You get</span><strong>{coins((offer.amount * BigInt(things.length) * rest) / 10_000n)} <i>ADI</i></strong></div>
        <Button look="main" busy={busy} disabled={things.length === 0} onClick={go}>{things.length === 0 ? "Choose what to sell" : `Sell ${things.length === 1 ? things[0]!.name : many(things.length, "piece")}`}</Button>
        <p className="note">{state.fee / 100}% goes to the market{collection.royalty > 0 && ` and ${collection.royalty / 100}% to the artist`}. {offer.at === "offers" && "The first time, your wallet asks twice: once to allow such sales, once to sell."}</p>
      </footer>
    </>
  );
}

export function PickOne({ state, piece, on, onToggle }: { state: State; piece: Piece; on: boolean; onToggle: () => void }) {
  const card = useCard(state, piece);
  return (
    <li className={on ? "picked" : ""}>
      <button type="button" aria-pressed={on} aria-label={card.name} onClick={onToggle}>
        <Art card={card} />
        <span className="tick">{on && <Icon name="check" />}</span>
      </button>
      <small>{card.name}</small>
    </li>
  );
}

interface FormProps {
  state: State;
  collection: Collection;
  thing?: Named;
  best?: bigint;
  floor?: bigint;
  target?: Target;
  onDone: () => void;
}

export function OfferForm({ state, collection, thing, best, floor, target, onDone }: FormProps) {
  const { address, balance } = useWallet();
  const now = useNow();
  const [amount, setAmount] = useState("");
  const [trait, setTrait] = useState(target);
  const [count, setCount] = useState(1);
  const [days, setDays] = useState<number>(7);
  const [busy, setBusy] = useState(false);
  const price = readCoins(amount);
  const total = price && price * BigInt(count);
  const short = total !== undefined && balance !== undefined && total > balance;
  const { groups } = sortTraits(state, collection);
  const fitting = trait && groups.get(trait.name)?.get(trait.value);
  const name = thing?.name ?? (trait ? `${collection.name}, ${trait.value}` : `any ${collection.name || "piece"}`);

  const go = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    const wish = { collection: collection.address, name, piece: thing?.piece, image: thing?.image, marks: fitting && marksFor(fitting.map((p) => p.id)) };
    if (await makeOffer(wish, price!, count, until(days))) onDone();
    setBusy(false);
  };

  const hints: [string, bigint][] = [];
  if (best && !trait) hints.push(["Beat the best", (best * 105n) / 100n]);
  const cheapest = fitting ? sortPieces(state, fitting.filter((p) => liveListing(state, p, now)), "cheap", now)[0]?.listing?.price : floor;
  if (cheapest) hints.push(["Cheapest", cheapest], ["10% under it", (cheapest * 9n) / 10n]);

  return (
    <div className="form">
      {!thing && groups.size > 0 && collection.kind !== "outside" && <Aim groups={groups} name={collection.name} target={trait} onChange={setTrait} />}
      <Amount label={thing ? "Your offer" : count > 1 ? "For each piece" : `For ${name}`} value={amount} onChange={setAmount} hints={hints} autoFocus />
      {!thing && <div className="line-up"><span>How many you would take</span><Stepper label="How many you would take" value={count} most={100} onChange={setCount} /></div>}
      <Choice label="How long it stands" options={LASTS} value={days} onChange={setDays} />
      <Button look="main" busy={busy} disabled={address !== undefined && (!price || short)} onClick={go}>
        {!address ? "Connect a wallet" : !price ? "Make the offer" : count > 1 ? `Offer ${coins(price)} ADI each, ${coins(total!)} in all` : `Offer ${coins(price)} ADI`}
      </Button>
      <p className="note">
        {short ? "That is more than there is in your wallet."
          : `The money waits in the contract until ${thing ? "the offer is accepted" : "somebody sells to you"}. You can take back what is left whenever you want.`}
        {fitting && !short && ` It is good for the ${many(fitting.length, "piece")} that ${fitting.length === 1 ? "has" : "have"} this trait today.`}
      </p>
    </div>
  );
}

const ANY = "";

/** Whether any piece will do, or only those that share a trait. */
function Aim({ groups, name, target, onChange }: { groups: Map<string, Map<string, Piece[]>>; name: string; target?: Target; onChange: (target?: Target) => void }) {
  return (
    <div className="aim">
      <button type="button" aria-pressed={!target} onClick={() => onChange(undefined)}>Any {name}</button>
      {[...groups].slice(0, 6).map(([trait, values]) => (
        <Menu
          key={trait} label={trait} value={target?.name === trait ? target.value : ANY} className={target?.name === trait ? "on" : ""}
          options={[[ANY, trait], ...[...values].map(([value, pieces]) => [value, <>{value} <small>{pieces.length}</small></>] as const)]}
          onChange={(value) => onChange(value === ANY ? undefined : { name: trait, value })}
        />
      ))}
    </div>
  );
}
