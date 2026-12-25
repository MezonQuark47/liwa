import { useState } from "react";
import { useWallet } from "../../chain/wallet.ts";
import type { Collection, Offer, State } from "../../market/state.ts";
import { offersFor, summarize } from "../../market/view.ts";
import { Button, Price, useNow } from "../../ui/bits.tsx";
import { OfferForm, OfferList, SellSheet } from "../../ui/Offers.tsx";
import { panel } from "../../ui/panels.ts";
import { useQuery } from "../../ui/router.tsx";
import { many } from "../../ui/words.ts";

/** Offers that more than one piece can be sold to, and the form for a new one. */
export function Wanted({ state, collection }: { state: State; collection: Collection }) {
  const now = useNow();
  const me = useWallet().address;
  const [query] = useQuery();
  const [name, value] = [query.get("for"), query.get("is")];
  const target = name && value ? { name, value } : undefined;
  const [offering, setOffering] = useState(target !== undefined);
  const [selling, setSelling] = useState<Offer>();
  const offers = offersFor(state, collection.address, undefined, now);
  const facts = summarize(state, collection, now);
  const wanted = offers.reduce((sum, o) => sum + o.left, 0);
  const waiting = offers.reduce((sum, o) => sum + o.amount * BigInt(o.left), 0n);

  return (
    <div className="collection-offers">
      <div>
        <h2>Open offers</h2>
        {offers.length === 0 ? <p className="quiet">Nobody has offered yet.</p> : (
          <>
            <p className="quiet">{many(wanted, "piece is", "pieces are")} wanted, and <Price value={waiting} /> {wanted === 1 ? "waits" : "wait"} to be paid out.</p>
            <OfferList state={state} offers={offers} onSell={(offer) => { setSelling(offer); panel.set("sell"); }} />
          </>
        )}
      </div>
      <div className="box">
        {offering ? <OfferForm state={state} collection={collection} best={facts.bestOffer?.amount} floor={facts.floor} target={target} onDone={() => setOffering(false)} /> : (
          <>
            <p>Say what you would pay, for how many, and whether any piece will do or only some of them. Whoever wants to sell at that price can take it.</p>
            <Button look="main" onClick={() => (me ? setOffering(true) : panel.set("wallet"))}>Make an offer</Button>
          </>
        )}
      </div>
      <SellSheet state={state} offer={selling} />
    </div>
  );
}
