import { type ReactNode, useMemo, useState } from "react";
import { explorer } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { faceOf, useCard } from "../market/cards.ts";
import { pathOf, piecePath } from "../market/paths.ts";
import type { Happening, HappeningKind, Piece, State } from "../market/state.ts";
import { bundle } from "../market/view.ts";
import { Art, Button, Price, Swatch, useNow } from "./bits.tsx";
import { aimOf } from "./Offers.tsx";
import { Who } from "./people.tsx";
import { Link } from "./router.tsx";
import { ago, coins, many, when } from "./words.ts";

const STEP = 40;

const KINDS: Record<HappeningKind, string> = {
  create: "Opened",
  mint: "Minted",
  list: "Listed",
  unlist: "Taken off sale",
  sale: "Sold",
  transfer: "Sent",
  offer: "Offer",
  withdraw: "Offer taken back",
  auction: "Auction",
  cancel: "Auction cancelled",
  bid: "Bid",
};

function name(h: Happening): string {
  if (h.kind === "sale" && h.how === "offer") return "Offer accepted";
  if (h.kind === "sale" && h.how === "auction") return "Won at auction";
  if (h.kind === "offer" && !h.id) return h.marks ? "Trait offer" : "Collection offer";
  if (h.kind === "mint" && h.count) return h.count === 1 ? "Copy taken" : `${h.count} copies taken`;
  return KINDS[h.kind];
}

export function History({ state, happenings, withPiece }: { state: State; happenings: Happening[]; withPiece?: boolean }) {
  const [shown, setShown] = useState(STEP);
  const news = useMemo(() => (withPiece ? bundle(happenings) : happenings.map((h) => [h])), [happenings, withPiece]);
  return (
    <>
      <ol className={`history ${withPiece ? "with-piece" : ""}`}>
        {news.slice(0, shown).map((same) => <Row key={`${same[0]!.key}/${same[0]!.kind}`} state={state} same={same} withPiece={withPiece} />)}
      </ol>
      {news.length > shown && <Button className="older" onClick={() => setShown(shown + 2 * STEP)}>Show older</Button>}
    </>
  );
}

function Row({ state, same, withPiece }: { state: State; same: Happening[]; withPiece?: boolean }) {
  const now = useNow();
  const me = useWallet().address;
  const h = same[0]!;
  let people: ReactNode = <Who address={h.who} me={me} />;
  if (h.kind === "sale") people = <><Who address={h.other!} me={me} /> <span className="to">to</span> <Who address={h.who} me={me} /></>;
  if (h.kind === "transfer") people = <><Who address={h.who} me={me} /> <span className="to">to</span> <Who address={h.other!} me={me} /></>;
  return (
    <li className={h.kind}>
      {withPiece && (same.length > 1 ? <Many state={state} same={same} /> : <Thing state={state} h={h} />)}
      <strong className="kind">{name(h)}</strong>
      <span className="sum"><Sum same={same} /></span>
      <span className="people">{people}</span>
      <a className="time" href={explorer("tx", h.tx)} target="_blank" rel="noreferrer" title={when(h.time)}>{ago(h.time, now)}</a>
    </li>
  );
}

/** What was paid for several pieces together, or between which prices they were listed. */
function Sum({ same }: { same: Happening[] }) {
  const amounts = same.flatMap((h) => h.amount ?? []).sort((a, b) => (a < b ? -1 : 1));
  const [low, high] = [amounts[0], amounts.at(-1)];
  if (low === undefined || high === undefined) return null;
  if (same[0]!.kind === "sale") return <Price value={amounts.reduce((sum, a) => sum + a, 0n)} />;
  return low === high ? <Price value={low} /> : <><b>{coins(low)}</b> to <Price value={high} /></>;
}

function Thing({ state, h }: { state: State; h: Happening }) {
  const collection = state.collections.get(h.collection)!;
  const piece = h.id === undefined ? undefined : collection.pieces.get(h.id);
  if (piece) return <One state={state} piece={piece} set={collection.edition ? "Edition" : collection.name} />;
  const face = faceOf(collection);
  const what = h.kind !== "create" ? aimOf(state, { collection: h.collection, any: true, marks: h.marks, left: h.count ?? 1 }) : collection.edition ? "New edition" : "New collection";
  return (
    <Link to={pathOf(collection)} className="thing">
      {face ? <Thumb state={state} piece={face} /> : <Swatch address={collection.address} size={60} />}
      <span><b>{collection.name || "Collection"}</b><small>{what}</small></span>
    </Link>
  );
}

function One({ state, piece, set }: { state: State; piece: Piece; set: string }) {
  const card = useCard(state, piece);
  return (
    <Link to={piecePath(state, piece)} className="thing">
      <Art card={card} />
      <span><b>{card.name}</b><small>{set}</small></span>
    </Link>
  );
}

function Many({ state, same }: { state: State; same: Happening[] }) {
  const collection = state.collections.get(same[0]!.collection)!;
  const pieces = same.flatMap((h) => collection.pieces.get(h.id!) ?? []);
  return (
    <Link to={pathOf(collection)} className="thing">
      <span className="fan">{pieces.slice(0, 4).map((p) => <Thumb key={p.key} state={state} piece={p} />)}</span>
      <span><b>{many(same.length, "piece")}</b><small>{collection.name}</small></span>
    </Link>
  );
}

const Thumb = ({ state, piece }: { state: State; piece: Piece }) => <Art card={useCard(state, piece)} />;
