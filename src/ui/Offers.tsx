import { useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { accept, makeOffer, type Named, withdrawOffer } from "../market/actions.ts";
import type { Collection, Offer } from "../market/state.ts";
import { Button, Price, useNow, Who } from "./bits.tsx";
import { Amount, Choice, LASTS, until } from "./fields.tsx";
import { panel } from "./panels.ts";
import { coins, left, readCoins } from "./words.ts";

/** Open offers, with the one thing the viewer can do about each of them. */
export function OfferList({ offers, collection, sell }: { offers: Offer[]; collection?: Collection; sell?: Named }) {
  const me = useWallet().address;
  const now = useNow();
  return (
    <ul className="offers">
      {offers.map((offer) => (
        <li key={offer.number}>
          <Price value={offer.amount} />
          <span className="quiet">{offer.any ? `for any ${collection?.name || "piece"}` : "for this piece"}</span>
          <Who address={offer.maker} me={me} />
          <span className="time">{offer.until < now ? "over" : `${left(offer.until - now)} left`}</span>
          {offer.maker === me ? <Button onClick={() => void withdrawOffer(offer)}>Take back</Button>
            : sell && offer.until >= now ? <Button onClick={() => void accept(offer, sell)}>Accept</Button>
            : <span />}
        </li>
      ))}
    </ul>
  );
}

export function OfferForm({ collection, thing, best, floor, onDone }: { collection: Collection; thing?: Named; best?: bigint; floor?: bigint; onDone: () => void }) {
  const { address, balance } = useWallet();
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState<number>(7);
  const [busy, setBusy] = useState(false);
  const value = readCoins(amount);
  const short = value !== undefined && balance !== undefined && value > balance;

  const go = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    if (await makeOffer(collection.address, thing, collection.name || "piece", value!, until(days))) onDone();
    setBusy(false);
  };

  const hints: [string, bigint][] = [];
  if (best) hints.push(["Beat the best", (best * 105n) / 100n]);
  if (floor) hints.push(["Cheapest", floor], ["10% under it", (floor * 9n) / 10n]);

  return (
    <div className="form">
      <Amount label={thing ? "Your offer" : `Your offer for any ${collection.name || "piece"}`} value={amount} onChange={setAmount} hints={hints} autoFocus />
      <Choice label="How long it stands" options={LASTS} value={days} onChange={setDays} />
      <Button look="main" busy={busy} disabled={!value || short} onClick={go}>{!address ? "Connect a wallet" : value ? `Offer ${coins(value)} ADI` : "Make the offer"}</Button>
      <p className="note">{short ? "That is more than there is in your wallet." : "The market keeps the money until the offer is accepted. You can take it back whenever you want."}</p>
    </div>
  );
}
