import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { list, type Named, settle, unlist, withdrawOffer } from "../market/actions.ts";
import { quickCard } from "../market/cards.ts";
import { liveListing, phaseOf, type Piece, type State, topBid } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { allPieces, offersFor, sortPieces } from "../market/view.ts";
import { Button, Empty, Icon, Price, useNow } from "../ui/bits.tsx";
import { Cloth } from "../ui/Cloth.tsx";
import { Amount, Choice, LASTS, until } from "../ui/fields.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { OfferList } from "../ui/Offers.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { many, readCoins, short } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "sale" | "offers" | "activity";

export function Profile({ address }: { address: Address }) {
  const { state, phase, version } = useMarket();
  const now = useNow();
  const me = useWallet().address;
  const [query, change] = useQuery();
  const [picked, setPicked] = useState<Set<string>>();
  const mine = address === me;
  const tab = (query.get("show") ?? "pieces") as Tab;

  useEffect(() => {
    document.title = `${mine ? "My pieces" : short(address)}, Liwa`;
  }, [address, mine]);

  const owned = useMemo(() => sortPieces(state, allPieces(state).filter((p) => p.owner === address), "recent", now), [state, version, address, now]);
  const sale = owned.filter((p) => liveListing(state, p, now) || p.auction);
  const offers = [...state.offers.values()].filter((o) => o.maker === address).sort((a, b) => b.since - a.since);

  if (phase === "loading") return <Waiting />;
  const pieces = tab === "sale" ? sale : owned;
  const pick = (key: string) =>
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <div className="profile page">
      <header className="profile-head">
        <Cloth address={address} />
        <div>
          <h1>{mine ? "Your collection" : short(address)}</h1>
          <p>
            {many(owned.length, "piece")}, {sale.length} for sale
            <a href={explorer("address", address)} target="_blank" rel="noreferrer">{mine ? short(address) : "On the explorer"} <Icon name="out" /></a>
          </p>
        </div>
      </header>
      {mine && <Notices state={state} me={address} now={now} />}
      <div className="tools">
        <Choice label="What to show" options={[["pieces", <>All <small>{owned.length}</small></>], ["sale", <>For sale <small>{sale.length}</small></>], ["offers", <>Offers <small>{offers.length}</small></>], ["activity", "Activity"]] as const} value={tab} onChange={(value) => { setPicked(undefined); change({ show: value === "pieces" ? undefined : value }); }} />
        {mine && (tab === "pieces" || tab === "sale") && owned.length > 1 && (
          <Button look={picked ? "main" : "quiet"} onClick={() => setPicked(picked ? undefined : new Set())}>{picked ? "Done" : "Pick several"}</Button>
        )}
      </div>
      {tab === "offers" ? <TheirOffers state={state} address={address} mine={mine} now={now} />
        : tab === "activity" ? <History state={state} happenings={state.happenings.filter((h) => h.who === address || h.other === address).reverse()} withPiece />
        : pieces.length > 0 ? (
          <Grid pieces={pieces}>
            {(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="own" eager={i < 8} picked={picked?.has(piece.key)} onPick={picked && !piece.auction ? () => pick(piece.key) : undefined} />}
          </Grid>
        ) : (
          <Empty title={mine ? "Nothing here yet" : "Nothing to see here"}>
            {mine && <><p>Weave a Sadu for free, or find something that is for sale.</p><p><Link to="/weave" className="button main">Weave one</Link> <Link to="/explore" className="button quiet">Look around</Link></p></>}
          </Empty>
        )}
      {picked && picked.size > 0 && <Bulk state={state} pieces={owned.filter((p) => picked.has(p.key))} now={now} onDone={() => setPicked(undefined)} />}
    </div>
  );
}

const named = (state: State, piece: Piece): Named => {
  const card = quickCard(state, piece);
  return { piece, name: card.name, image: card.small };
};

/** Things that wait for the owner: money in old offers, and auctions that are over. */
function Notices({ state, me, now }: { state: State; me: Address; now: number }) {
  const old = [...state.offers.values()].filter((o) => o.maker === me && o.until < now);
  const over = allPieces(state).filter((p) => p.auction && phaseOf(p.auction, now) === "over" && (p.auction.seller === me || topBid(p.auction)?.who === me));
  if (old.length === 0 && over.length === 0) return null;
  return (
    <ul className="notices">
      {over.map((piece) => {
        const won = topBid(piece.auction!)?.who === me;
        return (
          <li key={piece.key}>
            <p>{won ? "You won" : "Your auction is over:"} <b>{quickCard(state, piece).name}</b>, <Price value={topBid(piece.auction!)!.amount} /></p>
            <Button look="main" onClick={() => void settle(named(state, piece))}>{won ? "Take it home" : "Close it and be paid"}</Button>
          </li>
        );
      })}
      {old.map((offer) => (
        <li key={offer.number}>
          <p>Nobody took your offer in time. <Price value={offer.amount} /> is waiting for you.</p>
          <Button look="main" onClick={() => void withdrawOffer(offer)}>Take it back</Button>
        </li>
      ))}
    </ul>
  );
}

function TheirOffers({ state, address, mine, now }: { state: State; address: Address; mine: boolean; now: number }) {
  const made = [...state.offers.values()].filter((o) => o.maker === address).sort((a, b) => b.since - a.since);
  const pieces = mine ? allPieces(state).filter((p) => p.owner === address && !p.auction) : [];
  const got = pieces.map((piece) => ({ piece, offers: offersFor(state, piece.collection, piece.id, now).slice(0, 2) })).filter((x) => x.offers.length > 0);
  return (
    <div className="their-offers">
      {mine && (
        <section>
          <h2>For your pieces</h2>
          {got.length === 0 && <p className="quiet">No offers at the moment.</p>}
          <div className="got">
            {got.map(({ piece, offers }) => (
              <div key={piece.key}>
                <PieceCard state={state} piece={piece} now={now} spot="offered" />
                <OfferList offers={offers} collection={state.collections.get(piece.collection)} sell={named(state, piece)} />
              </div>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2>{mine ? "Made by you" : "Offers made"}</h2>
        {made.length === 0 ? <p className="quiet">None that are still open.</p> : (
          <div className="made">
            {made.map((offer) => {
              const collection = state.collections.get(offer.collection);
              const piece = offer.any ? undefined : collection?.pieces.get(offer.id);
              return (
                <div key={offer.number}>
                  <strong>{piece ? quickCard(state, piece).name : `Any ${collection?.name ?? "piece"}`}</strong>
                  <OfferList offers={[offer]} collection={collection} />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function Bulk({ state, pieces, now, onDone }: { state: State; pieces: Piece[]; now: number; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState<number>(30);
  const [busy, setBusy] = useState(false);
  const price = readCoins(amount);
  const things = pieces.map((p) => named(state, p));
  const listed = things.filter(({ piece }) => liveListing(state, piece, now));
  const run = (work: () => Promise<boolean>) => {
    setBusy(true);
    void work().then((done) => done && onDone()).finally(() => setBusy(false));
  };
  return (
    <div className="bulk">
      <strong>{many(pieces.length, "piece")} picked</strong>
      <Amount label="Price for each" value={amount} onChange={setAmount} />
      <Choice label="For how long" options={LASTS} value={days} onChange={setDays} />
      <Button look="main" busy={busy} disabled={!price || pieces.length > 40} onClick={() => run(() => list(things, things.map(() => price!), until(days)))}>Put {pieces.length === 1 ? "it" : "them"} up for sale</Button>
      {listed.length > 0 && <Button busy={busy} onClick={() => run(() => unlist(listed))}>Take {listed.length} off sale</Button>}
    </div>
  );
}
