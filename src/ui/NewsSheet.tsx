import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { useWallet } from "../chain/wallet.ts";
import { faceOf, useCard } from "../market/cards.ts";
import { useLiked } from "../market/liked.ts";
import { dueFor, markSeen, type News, newsFor, useSeen } from "../market/news.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import type { Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Icon, Price, useNow } from "./bits.tsx";
import { Notices } from "./Notices.tsx";
import { panel } from "./panels.ts";
import { nameOf } from "./people.tsx";
import { Link } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { ago, many } from "./words.ts";

/** The bell in the header, with how many things are new. */
export function Bell({ me }: { me: Address }) {
  const { state, version } = useMarket();
  const liked = useLiked();
  const seen = useSeen(me);
  const now = useNow();
  const fresh = useMemo(() => newsFor(state, me, liked).filter((n) => n.same[0]!.time > seen).length, [state, version, me, liked, seen]);
  const due = dueFor(state, me, now);
  const count = fresh + due.over.length + due.old.length;
  return (
    <button type="button" className="round" aria-label={count > 0 ? `News, ${count} new` : "News"} onClick={() => panel.set("news")}>
      <Icon name="bell" />
      {count > 0 && <b key={count} className="count">{count > 99 ? "99" : count}</b>}
    </button>
  );
}

export function NewsSheet() {
  const me = useWallet().address;
  return <Sheet name="news" title="News" className="side">{me ? <All me={me} /> : <p className="sheet-empty">Connect a wallet to see what happened to your pieces.</p>}</Sheet>;
}

function All({ me }: { me: Address }) {
  const { state, version } = useMarket();
  const liked = useLiked();
  const now = useNow();
  const seen = useSeen(me);
  // What was new when the panel opened stays marked until it closes.
  const [before] = useState(seen);
  const news = useMemo(() => newsFor(state, me, liked), [state, version, me, liked]);
  const latest = news[0]?.same[0]!.time ?? 0;
  useEffect(() => {
    if (latest > seen) markSeen(me, latest);
  }, [latest, me]);
  const due = dueFor(state, me, now);

  if (news.length + due.over.length + due.old.length === 0) {
    return <p className="sheet-empty">Nothing yet. When a piece of yours is sold or somebody bids more than you, it says so here. The same goes for everything with a heart.</p>;
  }
  return (
    <>
      <Notices state={state} me={me} now={now} />
      <ul className="news">
        {news.map((item) => <One key={`${item.same[0]!.key}/${item.kind}`} state={state} item={item} now={now} fresh={item.same[0]!.time > before} />)}
      </ul>
    </>
  );
}

function One({ state, item, now, fresh }: { state: State; item: News; now: number; fresh: boolean }) {
  const [first] = item.same;
  const collection = state.collections.get(first!.collection)!;
  const piece = first!.id === undefined ? undefined : collection.pieces.get(first!.id);
  const face = (item.kind !== "taken" && piece) || faceOf(collection);
  if (!face) return null;
  return (
    <li className={fresh ? "fresh" : ""}>
      <Link to={item.same.length === 1 && piece && item.kind !== "taken" ? piecePath(state, piece) : pathOf(collection)}>
        <Line state={state} item={item} face={face} set={collection.name || "this collection"} />
        <time>{ago(first!.time, now)}</time>
      </Link>
    </li>
  );
}

function Line({ state, item: { kind, same }, face, set }: { state: State; item: News; face: Piece; set: string }) {
  const card = useCard(state, face);
  const h = same[0]!;
  const what = <b>{same.length === 1 ? card.name : `${many(same.length, "piece")} of ${set}`}</b>;
  const price = <Price value={same.reduce((sum, one) => sum + (one.amount ?? 0n), 0n)} />;
  const verb = same.length === 1 ? "was" : "were";
  const says: Record<News["kind"], ReactNode> = {
    sold: h.how === "auction" ? <>{what} went to the highest bidder for {price}</> : <>{what} {verb} sold for {price}</>,
    accepted: <>Your offer was taken: {what} {same.length === 1 ? "is" : "are"} yours for {price}</>,
    won: <>You won {what} for {price}</>,
    outbid: <>Somebody bid more than you for {what}: {price}</>,
    bid: <>A bid of {price} for {what}</>,
    offer: <>An offer of {price} for {what}</>,
    sent: <>{nameOf(state, h.who)} sent you {what}</>,
    taken: <>{nameOf(state, h.who)} took {many(h.count ?? 1, "copy", "copies")} of <b>{set}</b>{h.amount ? <> for {price}</> : ""}</>,
    wanted: h.kind === "auction" ? <>{what}, which you like, is up for auction</> : <>{what}, which you like, {same.length === 1 ? "is" : "are"} for sale at {price}</>,
    fresh: <>New in <b>{set}</b>: {what}</>,
  };
  return <><Art card={card} /><p>{says[kind]}</p></>;
}
