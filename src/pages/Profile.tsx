import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type Address, getAddress } from "viem";
import { explorer, isLocal } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { type Named, named, sellTo, unlist } from "../market/actions.ts";
import { quickCard } from "../market/cards.ts";
import { type Found, piecesElsewhere, unknown } from "../market/elsewhere.ts";
import { useLiked } from "../market/liked.ts";
import { slugOf } from "../market/paths.ts";
import { findPerson, webOf } from "../market/people.ts";
import { liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { allPieces, matchOffers, offersFor, sortPieces, summarize } from "../market/view.ts";
import { Art, Button, Copy, Empty, Icon, Price, useNow } from "../ui/bits.tsx";
import { Cloth } from "../ui/Cloth.tsx";
import { Choice } from "../ui/fields.tsx";
import { Grid } from "../ui/Grid.tsx";
import { History } from "../ui/History.tsx";
import { Notices } from "../ui/Notices.tsx";
import { OfferList } from "../ui/Offers.tsx";
import { panel } from "../ui/panels.ts";
import { Face, nameOf } from "../ui/people.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { PricesSheet } from "../ui/PricesSheet.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { SendForm } from "../ui/Trade.tsx";
import { coins, many, short } from "../ui/words.ts";
import { Cover } from "./Collections.tsx";
import { Waiting } from "./Waiting.tsx";

type Tab = "pieces" | "sale" | "made" | "liked" | "offers" | "activity";

export function ProfilePage({ slug }: { slug: string }) {
  const { state, phase } = useMarket();
  const address = findPerson(state, slug);
  if (phase === "loading") return <Waiting />;
  if (address) return <Profile key={address} address={address} />;
  return <Empty title="Nobody goes by that name"><Link to="/explore" className="button main">Look around</Link></Empty>;
}

function Profile({ address }: { address: Address }) {
  const { state, version } = useMarket();
  const now = useNow();
  const me = useWallet().address;
  const liked = useLiked();
  const [query, change] = useQuery();
  const [picked, setPicked] = useState<Set<string>>();
  const mine = address === me;
  const tab = (query.get("show") ?? "pieces") as Tab;
  const set = query.get("set");
  const name = nameOf(state, address);

  useEffect(() => {
    document.title = `${mine ? "My pieces" : name}, Liwa`;
  }, [name, mine]);

  const owned = useMemo(() => sortPieces(state, allPieces(state).filter((p) => p.owner === address), "recent", now), [state, version, address, now]);
  const made = [...state.collections.values()].filter((c) => c.artist === address).sort((a, b) => b.since - a.since);
  const hearts = useMemo(() => (mine ? sortPieces(state, allPieces(state).filter((p) => liked.has(p.key)), "recent", now) : []), [state, version, mine, liked, now]);
  const hearted = mine ? [...state.collections.values()].filter((c) => liked.has(c.address)) : [];
  const offers = [...state.offers.values()].filter((o) => o.maker === address);

  const base = tab === "sale" ? owned.filter((p) => liveListing(state, p, now) || p.auction) : tab === "liked" ? hearts : owned;
  const sets = new Map<string, number>();
  for (const p of base) sets.set(p.collection, (sets.get(p.collection) ?? 0) + 1);
  const pieces = set ? base.filter((p) => slugOf(state.collections.get(p.collection)!) === set) : base;
  const own = tab === "pieces" || tab === "sale";

  const pick = (key: string) =>
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const tabs: [Tab, ReactNode][] = [
    ["pieces", <>Pieces <small>{owned.length}</small></>],
    ["sale", "For sale"],
    ...(made.length > 0 ? [["made", <>{mine ? "Made by you" : "Made"} <small>{made.length}</small></>] as [Tab, ReactNode]] : []),
    ...(mine ? [["liked", <>Liked <small>{hearts.length + hearted.length}</small></>] as [Tab, ReactNode]] : []),
    ["offers", <>Offers <small>{offers.length}</small></>],
    ["activity", "Activity"],
  ];

  return (
    <div className="profile page">
      <Head state={state} address={address} mine={mine} />
      {mine && <Notices state={state} me={address} now={now} />}
      <Numbers state={state} address={address} owned={owned} now={now} />
      <div className="tools">
        <Choice label="What to show" options={tabs} value={tab} onChange={(value) => { setPicked(undefined); change({ show: value === "pieces" ? undefined : value, set: undefined }); }} />
        {sets.size > 1 && (own || tab === "liked") && (
          <div className="sets">
            {[...sets].sort((a, b) => b[1] - a[1]).map(([key, count]) => {
              const collection = state.collections.get(key as Address)!;
              const slug = slugOf(collection);
              return <button key={key} type="button" aria-pressed={slug === set} onClick={() => change({ set: slug === set ? undefined : slug })}><Cover state={state} collection={collection} /> <span className="name">{collection.name || "Unnamed"}</span> <small>{count}</small></button>;
            })}
          </div>
        )}
        {mine && own && owned.length > 1 && (
          <Button className="pick" look={picked ? "main" : "quiet"} onClick={() => setPicked(picked ? undefined : new Set())}>{picked ? "Done" : "Pick several"}</Button>
        )}
      </div>
      {tab === "offers" ? <TheirOffers state={state} address={address} mine={mine} now={now} />
        : tab === "activity" ? <History state={state} happenings={state.happenings.filter((h) => h.who === address || h.other === address).reverse()} withPiece />
        : tab === "made" ? <Made state={state} collections={made} />
        : (
          <>
            {tab === "liked" && hearted.length > 0 && <Made state={state} collections={hearted} />}
            {pieces.length > 0 ? (
              <Grid pieces={pieces}>
                {(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="own" eager={i < 8} picked={picked?.has(piece.key)} onPick={picked && !piece.auction ? () => pick(piece.key) : undefined} />}
              </Grid>
            ) : tab === "liked" ? hearted.length === 0 && <Empty title="No hearts yet"><p>Press the heart on a piece or a collection to find it again here. You also get news when it is put up for sale.</p></Empty>
              : (
                <Empty title={mine ? "Nothing here yet" : "Nothing to see here"}>
                  {mine && <><p>Weave a Sadu for free, or find something that is for sale.</p><p><Link to="/weave" className="button main">Weave one</Link> <Link to="/explore" className="button quiet">Look around</Link></p></>}
                </Empty>
              )}
            {mine && tab === "pieces" && !isLocal && <Elsewhere state={state} owner={address} />}
          </>
        )}
      {picked && picked.size > 0 && <Bulk state={state} pieces={owned.filter((p) => picked.has(p.key))} now={now} onDone={() => setPicked(undefined)} />}
    </div>
  );
}

function Head({ state, address, mine }: { state: State; address: Address; mine: boolean }) {
  const person = state.people.get(address);
  const web = webOf(person);
  return (
    <header className="profile-head">
      <Cloth address={address} />
      <div className="profile-words">
        <Face address={address} size={132} />
        <div>
          <h1>{person?.name || (mine ? "Your collection" : short(address))}</h1>
          {person?.about && <p className="about">{person.about}</p>}
          <p className="profile-links">
            <Copy text={getAddress(address)}>{short(address)} <Icon name="copy" /></Copy>
            {web && <a className="text-button" href={web.href} target="_blank" rel="noreferrer nofollow">{web.hostname.replace(/^www\./, "")} <Icon name="out" /></a>}
            <a className="text-button" href={explorer("address", address)} target="_blank" rel="noreferrer">Explorer <Icon name="out" /></a>
          </p>
        </div>
        {mine && <Button onClick={() => panel.set("about")}><Icon name="pen" /> {person?.name ? "Edit your page" : "Choose a name"}</Button>}
      </div>
    </header>
  );
}

/** What somebody has done here in a few sums. */
function Numbers({ state, address, owned, now }: { state: State; address: Address; owned: Piece[]; now: number }) {
  const floors = new Map([...new Set(owned.map((p) => p.collection))].map((c) => [c, summarize(state, state.collections.get(c)!, now).floor ?? 0n]));
  const worth = owned.reduce((sum, p) => sum + floors.get(p.collection)!, 0n);
  const bought = state.sales.filter((s) => s.buyer === address);
  const sold = state.sales.filter((s) => s.seller === address);
  const total = (sales: typeof bought) => sales.reduce((sum, s) => sum + s.price, 0n);
  return (
    <dl className="stats">
      <div><dt>Pieces</dt><dd>{owned.length}</dd></div>
      <div title="Every piece counted at the cheapest price its collection has today"><dt>Worth at least</dt><dd><Price value={worth} /></dd></div>
      <div><dt>Bought {bought.length}</dt><dd><Price value={total(bought)} /></dd></div>
      <div><dt>Sold {sold.length}</dt><dd><Price value={total(sold)} /></dd></div>
    </dl>
  );
}

function Made({ state, collections }: { state: State; collections: State["collections"] extends Map<unknown, infer C> ? C[] : never }) {
  return (
    <ul className="made-sets">
      {collections.map((c) => (
        <li key={c.address}>
          <Link to={`/c/${slugOf(c)}`}>
            <Cover state={state} collection={c} size={200} />
            <strong>{c.name || short(c.address)}</strong>
            <span>{c.edition ? `Edition, ${many(c.pieces.size, "copy", "copies")} taken` : many(c.pieces.size, "piece")}{c.volume > 0n && `, ${coins(c.volume)} ADI traded`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TheirOffers({ state, address, mine, now }: { state: State; address: Address; mine: boolean; now: number }) {
  const made = [...state.offers.values()].filter((o) => o.maker === address).sort((a, b) => b.since - a.since);
  const pieces = mine ? allPieces(state).filter((p) => p.owner === address && !p.auction) : [];
  const got = pieces.map((piece) => ({ piece, offers: offersFor(state, piece.collection, piece.id, now).filter((o) => o.maker !== address).slice(0, 2) })).filter((x) => x.offers.length > 0);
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
                <OfferList state={state} offers={offers} sell={named(state, piece)} />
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
                <div key={offer.key}>
                  <strong>{piece ? quickCard(state, piece).name : (collection?.name ?? "A collection")}</strong>
                  <OfferList state={state} offers={[offer]} />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/** What lies in the same wallet but comes from contracts the market has not seen yet. */
function Elsewhere({ state, owner }: { state: State; owner: Address }) {
  const [found, setFound] = useState<Found[]>([]);
  useEffect(() => {
    let current = true;
    piecesElsewhere(owner).then((list) => current && setFound(list), () => {});
    return () => {
      current = false;
    };
  }, [owner]);
  const rest = unknown(state, found);
  if (rest.length === 0) return null;
  return (
    <section className="elsewhere">
      <header className="section-head"><h2>Also in your wallet</h2></header>
      <p className="lead">These come from other contracts on ADI Chain. Open one to put it up for sale here.</p>
      <div className="grid small">
        {rest.map((f) => (
          <article key={`${f.collection}/${f.id}`} className="card">
            <Link to={`/c/${f.collection}/${f.id}`} className="card-art"><div className="card-picture"><Art card={{ name: f.name, about: "", traits: [], small: f.picture, broken: !f.picture }} /></div></Link>
            <div className="card-text"><h3><Link to={`/c/${f.collection}/${f.id}`}>{f.name}</Link></h3><p className="card-set">{f.set}</p></div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** What can be done with several pieces at once. */
function Bulk({ state, pieces, now, onDone }: { state: State; pieces: Piece[]; now: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const things: Named[] = pieces.map((p) => named(state, p));
  const listed = things.filter(({ piece }) => liveListing(state, piece, now));
  const matches = matchOffers(state, pieces, pieces[0]?.owner, now);
  const sum = matches.reduce((total, m) => total + m.offer.amount, 0n);
  const run = (work: () => Promise<boolean>) => {
    setBusy(true);
    void work().then((done) => done && onDone()).finally(() => setBusy(false));
  };
  return (
    <>
      <div className="bulk">
        {sending ? <><SendForm state={state} things={things} onDone={onDone} /><Button look="plain" onClick={() => setSending(false)}>Never mind</Button></> : (
          <>
            <strong>{many(pieces.length, "piece")} picked</strong>
            <Button look="main" busy={busy} disabled={pieces.length > 40} onClick={() => panel.set("prices")}>{pieces.length > 40 ? "40 at most" : "Set prices"}</Button>
            {matches.length > 0 && (
              <Button busy={busy} title="The offers stay open until somebody takes them, so this happens at once" onClick={() => run(() => sellTo(matches.map((m) => ({ offer: m.offer, thing: named(state, m.piece) }))))}>
                Sell {matches.length === pieces.length ? "now" : `${matches.length} now`} to offers, {coins(sum)} ADI
              </Button>
            )}
            {listed.length > 0 && <Button busy={busy} onClick={() => run(() => unlist(listed))}>Take {listed.length} off sale</Button>}
            <Button onClick={() => setSending(true)}>Send</Button>
          </>
        )}
      </div>
      <PricesSheet state={state} pieces={pieces} onDone={onDone} />
    </>
  );
}
