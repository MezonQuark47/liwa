import { type ReactNode, useState } from "react";
import { explorer } from "../../chain/config.ts";
import { useWallet } from "../../chain/wallet.ts";
import { closeEdition, takeCopies } from "../../market/actions.ts";
import { type Card, faceOf, useCard } from "../../market/cards.ts";
import { useSeat } from "../../market/guests.ts";
import { type Collection, type Stage, stageOf, type State } from "../../market/state.ts";
import { Art, Button, Copy, Countdown, Icon, Like, Rolling, useSecond } from "../../ui/bits.tsx";
import { Stepper } from "../../ui/fields.tsx";
import { Large } from "../../ui/Large.tsx";
import { panel } from "../../ui/panels.ts";
import { Who } from "../../ui/people.tsx";
import { Link } from "../../ui/router.tsx";
import { Line } from "../../ui/Trade.tsx";
import { ago, coins, many, short, sizeOf, when } from "../../ui/words.ts";

/** The contract takes no more than this in one go. */
const AT_ONCE = 20;

export function EditionTop({ state, collection }: { state: State; collection: Collection }) {
  const card = useCard(state, faceOf(collection)!);
  const [large, setLarge] = useState(false);
  const edition = collection.edition!;
  const { copies, each, early, from, until } = edition;
  return (
    <div className="item-top edition-top">
      <div className="item-art">
        <button type="button" className="item-picture" aria-label="See it large" onClick={() => setLarge(true)}><Art card={card} size="large" eager /></button>
      </div>
      <div className="item-side">
        <p className="crumb"><Link to="/editions">Edition</Link></p>
        <h1 className={sizeOf(collection.name)}>{collection.name}</h1>
        <p className="owner">By <Who address={collection.artist!} size={22} /></p>
        {collection.about && <p className="about">{collection.about}</p>}
        <Take collection={collection} card={card} />
        <dl className="facts">
          <Line name="Copies">{copies > 0 ? `${copies.toLocaleString("en-US")}, each with its number` : "As many as are taken until it ends"}</Line>
          <Line name="For one person">{each > 0 ? `${each} at most` : "No limit"}</Line>
          {early && <Line name="Invited people">from {when(early.from)}, {early.price > 0n ? `${coins(early.price)} ADI each` : "for free"}{early.each > 0 && `, ${early.each} at most`}</Line>}
          {from > collection.since && <Line name="Opens for everybody">{when(from)}</Line>}
          {until > 0 && <Line name="Ends">{when(until)}</Line>}
          {collection.royalty > 0 && <Line name="Artist's share">{collection.royalty / 100}% of every later sale</Line>}
          <Line name="Contract"><a href={explorer("address", collection.address)} target="_blank" rel="noreferrer">{short(collection.address)} <Icon name="out" /></a></Line>
        </dl>
        <p className="item-acts"><Like id={collection.address} what={collection.name} /><Copy text={window.location.href}><Icon name="link" /> Copy the link</Copy></p>
      </div>
      {large && <Large card={card} onClose={() => setLarge(false)} />}
    </div>
  );
}

function Take({ collection, card }: { collection: Collection; card: Card }) {
  const edition = collection.edition!;
  const { address, balance } = useWallet();
  const now = useSecond();
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const seat = useSeat(edition.early?.guests, address);
  const stage = stageOf(collection, now);
  const early = stage === "early" ? edition.early : undefined;
  const { price, each } = early ?? edition;
  const mine = (address && edition.taken.get(address)) || 0;
  const most = Math.min(AT_ONCE, edition.copies ? edition.copies - collection.pieces.size : AT_ONCE, each ? each - mine : AT_ONCE);
  const n = Math.min(count, Math.max(most, 1));
  const cost = price * BigInt(n);

  const problem = stage === "over" ? (edition.copies > 0 && collection.pieces.size >= edition.copies ? "All copies are taken" : "This edition is over")
    : stage === "soon" ? "It is not open yet"
    : !address ? undefined
    : early && seat === undefined ? "Only invited people can start now"
    : most < 1 ? "You have as many as one person may take"
    : balance !== undefined && balance < cost ? "Not enough ADI in your wallet"
    : undefined;

  const go = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    if (await takeCopies(collection.address, collection.name, n, seat ?? 0, cost, card.small)) setCount(1);
    setBusy(false);
  };

  return (
    <section className="box auction take">
      <div className="box-price">
        <span>{early ? "For invited people" : "One copy"}</span>
        <strong>{price > 0n ? <><Rolling value={price} /> <i>ADI</i></> : "Free"}</strong>
      </div>
      <Clock collection={collection} stage={stage} now={now} />
      <Progress collection={collection} />
      <div className="take-acts">
        {most > 1 && !problem && <Stepper label="How many" value={n} most={most} onChange={setCount} />}
        <Button look="main" busy={busy} disabled={problem !== undefined} onClick={go}>
          {problem ?? (!address ? "Connect a wallet" : `Take ${n === 1 ? "one" : n}${price > 0n ? ` for ${coins(cost)} ADI` : ", it is free"}`)}
        </Button>
      </div>
      <p className="note">
        {mine > 0 && `You have taken ${mine}. `}
        {early && seat !== undefined && `You are on the list. Everybody else can start in ${Math.ceil((edition.from - now) / 3600)} hours. `}
        {stage !== "over" && (price > 0n ? `${edition.fee / 100}% goes to the market, the rest to the artist at once.` : "The copy goes straight to your wallet. You pay only the network fee.")}
      </p>
      {collection.artist === address && stage !== "over" && <EndIt collection={collection} card={card} />}
    </section>
  );
}

function Clock({ collection, stage, now }: { collection: Collection; stage: Stage; now: number }) {
  const { early, from, until, copies } = collection.edition!;
  const [clock, words]: [ReactNode, string] = stage === "soon" ? [<Countdown ends={early?.from ?? from} />, early ? "until invited people can start" : "until it opens"]
    : stage === "early" ? [<Countdown ends={from} />, "until everybody can start"]
    : stage === "over" ? ["Over", until > 0 && now >= until ? ago(until, now) : `all ${copies} are taken`]
    : until > 0 ? [<Countdown ends={until} />, "until it ends"]
    : ["Open", "until the last copy is gone"];
  return <div className="clock"><strong>{clock}</strong><span>{words}</span></div>;
}

/** How many copies are gone, as a bar that fills up. An edition without a limit only has a count. */
export function Progress({ collection }: { collection: Collection }) {
  const { copies } = collection.edition!;
  const taken = collection.pieces.size;
  return (
    <div className="progress">
      {copies > 0 && <span style={{ "--part": taken / copies } as object} />}
      <p><b>{taken}</b>{copies > 0 ? ` of ${copies.toLocaleString("en-US")} taken` : ` taken so far`}</p>
    </div>
  );
}

/** Ending an edition cannot be undone, so it is asked twice. */
function EndIt({ collection, card }: { collection: Collection; card: Card }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <Button look="plain" onClick={() => setSure(true)}>End the edition</Button>;
  return (
    <div className="end-it">
      <p>There will never be more than the {many(collection.pieces.size, "copy", "copies")} taken so far.</p>
      <Button onClick={() => void closeEdition(collection.address, collection.name, card.small)}>End it now</Button>
      <Button look="plain" onClick={() => setSure(false)}>Never mind</Button>
    </div>
  );
}
