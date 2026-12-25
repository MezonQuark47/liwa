import { type ReactNode, useEffect, useState } from "react";
import { type Address, BaseError, ContractFunctionRevertedError } from "viem";
import { collectionAbi, marketAbi } from "../chain/abi.ts";
import { client, deployment } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { bid, buy, cancelAuction, give, list, type Named, openAuction, settle, unlist } from "../market/actions.ts";
import { toggle, useCart } from "../market/cart.ts";
import { readPerson } from "../market/people.ts";
import { type Auction, type Collection, leastBid, liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { offersFor, summarize } from "../market/view.ts";
import { Button, Countdown, Icon, Price, Rolling, useNow, useSecond } from "./bits.tsx";
import { Amount, Choice, LASTS, until } from "./fields.tsx";
import { OfferForm, OfferList } from "./Offers.tsx";
import { panel } from "./panels.ts";
import { nameOf, Who } from "./people.tsx";
import { ago, coins, left, many, readCoins, short } from "./words.ts";

interface Props {
  state: State;
  collection: Collection;
  piece: Piece;
  thing: Named;
}

/** Runs something that takes a moment, and tells whether it is still running. */
function useBusy(): [boolean, (work: () => Promise<unknown>) => void] {
  const [busy, setBusy] = useState(false);
  return [busy, (work) => {
    setBusy(true);
    void work().finally(() => setBusy(false));
  }];
}

/** Everything one can do with a piece, depending on who is looking and how it is offered. */
export function Trade(props: Props) {
  const { state, piece } = props;
  const me = useWallet().address;
  const now = useNow();
  const mine = piece.owner === me;
  const offers = offersFor(state, piece.collection, piece.id, now);

  return (
    <div className="trade">
      {piece.auction ? <AuctionBox {...props} auction={piece.auction} mine={mine} /> : mine ? <Owner {...props} /> : <Buyer {...props} best={offers.find((o) => !o.any)?.amount} />}
      {offers.length > 0 && (
        <section className="offer-box">
          <h2>Offers</h2>
          <OfferList state={state} offers={offers.slice(0, 6)} sell={mine && !piece.auction ? props.thing : undefined} />
        </section>
      )}
    </div>
  );
}

function Buyer({ state, collection, piece, thing, best }: Props & { best?: bigint }) {
  const { address, balance } = useWallet();
  const now = useNow();
  const [busy, run] = useBusy();
  const [offering, setOffering] = useState(false);
  const inCart = useCart().includes(piece.key);
  const listing = liveListing(state, piece, now);
  const floor = summarize(state, collection, now).floor;
  const last = piece.sales.at(-1);
  const poor = listing && balance !== undefined && balance < listing.price;

  return (
    <section className="box">
      {listing ? (
        <>
          <div className="box-price">
            <span>Price</span>
            <strong><Rolling value={listing.price} /> <i>ADI</i></strong>
            <small>{listing.until - now < 7 * 86_400 ? `For ${left(listing.until - now)} more` : `Listed ${ago(listing.since, now)}`}</small>
          </div>
          <div className="box-acts">
            <Button look="main" busy={busy} disabled={poor} onClick={() => (address ? run(() => buy([thing])) : panel.set("wallet"))}>
              {poor ? "Not enough ADI in your wallet" : address ? "Buy it now" : "Connect a wallet to buy"}
            </Button>
            <Button className={inCart ? "in" : ""} onClick={() => toggle(piece.key)}><Icon name={inCart ? "check" : "basket"} /> {inCart ? "In the cart" : "Put in the cart"}</Button>
          </div>
        </>
      ) : (
        <div className="box-price">
          <span>Not for sale</span>
          {last ? <strong className="was">{coins(last.price)} <i>ADI</i></strong> : <strong className="was">Never sold</strong>}
          <small>{last ? `was paid ${ago(last.time, now)}` : "The owner may still take an offer."}</small>
        </div>
      )}
      {offering ? (
        <OfferForm state={state} collection={collection} thing={thing} best={best} floor={listing?.price ?? floor} onDone={() => setOffering(false)} />
      ) : (
        <Button look={listing ? "plain" : "main"} onClick={() => (address ? setOffering(true) : panel.set("wallet"))}>Make an offer</Button>
      )}
    </section>
  );
}

function AuctionBox({ piece, thing, auction, mine }: Props & { auction: Auction; mine: boolean }) {
  const { address, balance } = useWallet();
  const now = useSecond();
  const [busy, run] = useBusy();
  const [amount, setAmount] = useState("");
  const phase = phaseOf(auction, now);
  const top = topBid(auction);
  const least = leastBid(auction);
  const value = readCoins(amount || coins(least).replaceAll(",", ""));
  // A rounded number may fall a hair short of what the contract wants.
  const paid = value !== undefined && value < least && least - value < 10n ** 15n ? least : value;
  const problem = paid === undefined ? undefined : paid < least ? `At least ${coins(least)} ADI` : balance !== undefined && paid > balance ? "More than you have" : undefined;

  return (
    <section className="box auction">
      <div className="box-price">
        <span>{phase === "over" ? "The highest bid was" : top ? "Highest bid" : "Bids start at"}</span>
        <strong><Rolling value={top?.amount ?? auction.reserve} /> <i>ADI</i></strong>
        {top && <small>by <Who address={top.who} me={address} size={16} /></small>}
      </div>
      <div className="clock">
        {phase === "waiting" ? <><strong>{lengthName(auction.length)}</strong><span>The clock starts with the first bid</span></>
          : phase === "running" ? <><strong><Countdown ends={auction.ends!} /></strong><span>{auction.ends! - now < 600 ? "A bid now adds ten minutes" : "until it ends"}</span></>
          : <><strong>Over</strong><span>{ago(auction.ends!, now)}</span></>}
      </div>
      {phase === "over" ? (
        <Button look="main" busy={busy} onClick={() => (address ? run(() => settle(thing)) : panel.set("wallet"))}>
          {top?.who === address ? "You won. Take it home" : "Hand it over and pay the seller"}
        </Button>
      ) : mine ? (
        top ? <p className="note">When the time is up, anybody can close the auction and you are paid at once.</p>
          : <Button busy={busy} onClick={() => run(() => cancelAuction(thing))}>Cancel the auction</Button>
      ) : (
        <div className="form">
          <Amount label="Your bid" value={amount} onChange={setAmount} hints={[["Smallest", least], ["Bolder", (least * 12n) / 10n]]} />
          <Button look="main" busy={busy} disabled={paid === undefined || problem !== undefined} onClick={() => (address ? run(async () => { if (await bid(thing, paid)) setAmount(""); }) : panel.set("wallet"))}>
            {!address ? "Connect a wallet to bid" : problem ?? (top?.who === address ? `Raise your bid to ${coins(paid ?? least)} ADI` : `Bid ${coins(paid ?? least)} ADI`)}
          </Button>
          <p className="note">If somebody goes higher, your money comes back by itself.</p>
        </div>
      )}
      {auction.bids.length > 0 && (
        <ol className="bids">
          {[...auction.bids].reverse().slice(0, 5).map((b) => (
            <li key={`${b.time}/${b.amount}`}><Who address={b.who} me={address} /><Price value={b.amount} /><time>{ago(b.time, now)}</time></li>
          ))}
        </ol>
      )}
      {piece.sales.length > 0 && phase !== "over" && <p className="note">Last sold for {coins(piece.sales.at(-1)!.price)} ADI.</p>}
    </section>
  );
}

const lengthName = (seconds: number) => (seconds > 86_400 ? many(Math.round(seconds / 86_400), "day") : many(Math.round(seconds / 3600), "hour"));

const LENGTHS = [[3600, "1 hour"], [21_600, "6 hours"], [86_400, "1 day"], [259_200, "3 days"], [604_800, "7 days"]] as const;

function Owner({ state, collection, piece, thing }: Props) {
  const now = useNow();
  const [busy, run] = useBusy();
  const [mode, setMode] = useState<"price" | "auction" | "send">();
  const listing = liveListing(state, piece, now);
  const stuck = useStuck(collection, piece);
  const close = () => setMode(undefined);

  if (stuck) {
    return (
      <section className="box">
        <div className="box-price"><span>This one is yours</span><strong className="was">To keep</strong></div>
        <p className="note">Its contract does not let it change hands, so it cannot be sold or sent.</p>
      </section>
    );
  }

  return (
    <section className="box">
      {listing ? (
        <div className="box-price">
          <span>You are selling it for</span>
          <strong><Rolling value={listing.price} /> <i>ADI</i></strong>
          <small>{listing.until - now > 0 && `For ${left(listing.until - now)} more`}</small>
        </div>
      ) : (
        <div className="box-price">
          <span>This one is yours</span>
          <small>Since {ago(piece.moved, now)}{piece.sales.at(-1) ? `, for ${coins(piece.sales.at(-1)!.price)} ADI` : ""}</small>
        </div>
      )}
      {mode === "price" ? <SellForm {...{ state, collection, piece, thing }} onDone={close} />
        : mode === "auction" ? <AuctionForm {...{ state, collection, piece, thing }} onDone={close} />
        : mode === "send" ? <SendForm state={state} things={[thing]} onDone={close} />
        : (
          <div className="box-acts">
            <Button look="main" onClick={() => setMode("price")}>{listing ? "Change the price" : "Sell it"}</Button>
            {listing ? <Button busy={busy} onClick={() => run(() => unlist([thing]))}>Take it off sale</Button> : <Button onClick={() => setMode("auction")}>Auction it</Button>}
            <Button look="plain" onClick={() => setMode("send")}>Send it to someone</Button>
          </div>
        )}
      {mode && <Button look="plain" onClick={close}>Never mind</Button>}
    </section>
  );
}

/** Some contracts hand out pieces that can never leave, certificates for example. Offering one would only cost the buyer a fee. */
function useStuck(collection: Collection, piece: Piece): boolean {
  const [stuck, setStuck] = useState(false);
  const outside = collection.kind === "outside";
  useEffect(() => {
    if (!outside) return;
    client.simulateContract({ address: collection.address, abi: collectionAbi, functionName: "transferFrom", args: [piece.owner, deployment.market, BigInt(piece.id)], account: piece.owner })
      .then(() => setStuck(false), (error) => setStuck(error instanceof BaseError && !!error.walk((e) => e instanceof ContractFunctionRevertedError)));
  }, [outside, collection.address, piece.id, piece.owner]);
  return stuck;
}

/** What the seller keeps. For collections from elsewhere the contract is asked what the artist gets. */
export function useShare(state: State, collection: Collection, id: string): { artist: number; market: number } {
  const [artist, setArtist] = useState(collection.royalty);
  const outside = collection.kind === "outside";
  useEffect(() => {
    if (!outside) return;
    client.readContract({ address: deployment.market, abi: marketAbi, functionName: "royaltyOf", args: [collection.address, BigInt(id), 10_000n] })
      .then((answer) => setArtist(Number((answer as readonly [Address, bigint])[1])), () => {});
  }, [outside, collection.address, id]);
  return { artist, market: state.fee };
}

function Share({ value, share, lead }: { value?: bigint; share: { artist: number; market: number }; lead: string }) {
  const rest = 10_000n - BigInt(share.artist + share.market);
  return (
    <p className="share">
      <span>{lead}</span> <strong>{value ? coins((value * rest) / 10_000n) : "0"} <i>ADI</i></strong>
      <small>{share.market / 100}% to the market{share.artist > 0 && `, ${share.artist / 100}% to the artist`}</small>
    </p>
  );
}

function SellForm({ state, collection, piece, thing, onDone }: Props & { onDone: () => void }) {
  const [busy, run] = useBusy();
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState<number>(30);
  const share = useShare(state, collection, piece.id);
  const value = readCoins(amount);
  const { floor } = summarize(state, collection, useNow());
  const last = piece.sales.at(-1)?.price;
  const hints: [string, bigint][] = [];
  if (floor) hints.push(["Cheapest of the set", floor]);
  if (last) hints.push(["What it cost", last]);
  return (
    <div className="form">
      <Amount label="Price" value={amount} onChange={setAmount} hints={hints} autoFocus />
      <Choice label="For how long" options={LASTS} value={days} onChange={setDays} />
      <Share value={value} share={share} lead="You get" />
      <Button look="main" busy={busy} disabled={!value} onClick={() => run(async () => { if (await list([thing], [value!], until(days))) onDone(); })}>Put it up for sale</Button>
    </div>
  );
}

function AuctionForm({ state, collection, piece, thing, onDone }: Props & { onDone: () => void }) {
  const [busy, run] = useBusy();
  const [amount, setAmount] = useState("");
  const [length, setLength] = useState<number>(86_400);
  const share = useShare(state, collection, piece.id);
  const value = readCoins(amount);
  return (
    <div className="form">
      <Amount label="Bids start at" value={amount} onChange={setAmount} autoFocus />
      <Choice label="How long it runs" options={LENGTHS} value={length} onChange={setLength} />
      <Share value={value} share={share} lead="You get at least" />
      <Button look="main" busy={busy} disabled={!value} onClick={() => run(async () => { if (await openAuction(thing, value!, length)) onDone(); })}>Start the auction</Button>
      <p className="note">The clock starts with the first bid. Until then you can cancel.</p>
    </div>
  );
}

/** Takes an address or the name of somebody who has one here. Several pieces go one after the other. */
export function SendForm({ state, things, onDone }: { state: State; things: Named[]; onDone: () => void }) {
  const me = useWallet().address;
  const [busy, run] = useBusy();
  const [text, setText] = useState("");
  const to = readPerson(state, text);
  const good = to && !/^0x0+$/.test(to) && to !== me && !things.some((t) => t.piece.collection === to);
  const many = things.length > 1;
  const send = async () => {
    for (const thing of things) if (!(await give(thing, to!))) return;
    onDone();
  };
  return (
    <div className="form">
      <label className="field"><span>Send {many ? "them" : "it"} to</span><input value={text} onChange={(event) => setText(event.target.value)} placeholder="0x… or a name" spellCheck={false} autoFocus /></label>
      <Button look="main" busy={busy} disabled={!good} onClick={() => run(send)}>{good ? `Send ${many ? "them" : "it"} to ${nameOf(state, to)}` : `Send ${many ? "them" : "it"}`}</Button>
      <p className="note">
        {text.trim() && !good ? "There is nobody by that name or address to send to."
          : good && state.people.get(to)?.name ? `${nameOf(state, to)} is ${short(to)}. Nobody can bring it back.`
          : `Check it twice. Nobody can bring ${many ? "them" : "it"} back.${many ? " Your wallet asks once for each piece." : ""}`}
      </p>
    </div>
  );
}

export const Line = ({ name, children }: { name: string; children: ReactNode }) => <div className="line"><dt>{name}</dt><dd>{children}</dd></div>;
