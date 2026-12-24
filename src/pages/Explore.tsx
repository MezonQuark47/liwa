import { useEffect, useMemo } from "react";
import { coverOf, quickCard } from "../market/cards.ts";
import { slugOf } from "../market/paths.ts";
import { type Collection, liveListing, phaseOf, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { allPieces, type Sort, sortPieces } from "../market/view.ts";
import { Empty, Swatch, useNow } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { Grid } from "../ui/Grid.tsx";
import { type Density, DensityPicker, Menu } from "../ui/Menu.tsx";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link, useQuery } from "../ui/router.tsx";
import { many } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

export const SORTS: readonly (readonly [Sort, string])[] = [
  ["recent", "Newest first"],
  ["cheap", "Cheapest first"],
  ["dear", "Dearest first"],
  ["ending", "Ending soonest"],
  ["sold", "Last sold"],
];

type Show = "sale" | "auctions" | "all";

const fits = (state: State, show: Show, now: number) => (piece: Piece) => {
  const auction = piece.auction && phaseOf(piece.auction, now) !== "over";
  if (show === "all") return true;
  return show === "auctions" ? auction : auction || liveListing(state, piece, now) !== undefined;
};

export function Explore() {
  const { state, phase, version } = useMarket();
  const now = useNow();
  const [query, change] = useQuery();
  const show = (query.get("show") ?? "sale") as Show;
  const sort = (query.get("sort") ?? (show === "auctions" ? "ending" : "recent")) as Sort;
  const density = (query.get("size") ?? "medium") as Density;
  const slug = query.get("set");

  useEffect(() => {
    document.title = "Explore, Liwa";
  }, []);

  const { pieces, counts } = useMemo(() => {
    const wanted = allPieces(state).filter(fits(state, show, now));
    const counts = new Map<string, number>();
    for (const p of wanted) counts.set(p.collection, (counts.get(p.collection) ?? 0) + 1);
    const chosen = slug ? wanted.filter((p) => slugOf(state.collections.get(p.collection)!) === slug) : wanted;
    return { pieces: sortPieces(state, chosen, sort, now), counts };
  }, [state, version, show, sort, slug, now]);

  if (phase === "loading") return <Waiting />;
  const sets = [...state.collections.values()].filter((c) => (counts.get(c.address) ?? 0) > 0).sort((a, b) => counts.get(b.address)! - counts.get(a.address)!);

  return (
    <div className="explore page">
      <header className="page-head">
        <h1>{show === "auctions" ? "Up for auction" : show === "all" ? "Everything" : "For sale now"}</h1>
        <p>{many(pieces.length, "piece")}</p>
      </header>
      <div className="tools">
        <Choice label="What to show" options={[["sale", "For sale"], ["auctions", "Auctions"], ["all", "Everything"]] as const} value={show} onChange={(value) => change({ show: value === "sale" ? undefined : value, sort: undefined })} />
        <div className="sets">
          {sets.map((c) => (
            <button key={c.address} type="button" aria-pressed={slugOf(c) === slug} onClick={() => change({ set: slugOf(c) === slug ? undefined : slugOf(c) })}>
              <Cover state={state} collection={c} /> {c.name || "Unnamed"} <small>{counts.get(c.address)}</small>
            </button>
          ))}
        </div>
        <Menu label="Order" options={SORTS} value={sort} onChange={(value) => change({ sort: value })} />
        <DensityPicker value={density} onChange={(value) => change({ size: value === "medium" ? undefined : value })} />
      </div>
      {pieces.length > 0 ? (
        <Grid pieces={pieces} density={density}>
          {(piece, i) => <PieceCard state={state} piece={piece} now={now} spot="explore" eager={i < 8} size={density === "large" ? "medium" : "small"} />}
        </Grid>
      ) : (
        <Empty title={show === "auctions" ? "No auction is running" : "Nothing is for sale right now"}>
          <p>{show === "auctions" ? "Own something? Start one from its page." : "Look at everything there is, or make something of your own."}</p>
          <Link to="/create" className="button main">Create something</Link>
        </Empty>
      )}
    </div>
  );
}

export function Cover({ state, collection, size = 26 }: { state: State; collection: Collection; size?: number }) {
  const first = collection.pieces.values().next().value;
  const cover = coverOf(collection)?.replace("-l.webp", "-s.webp") ?? (first && quickCard(state, first).small);
  return cover ? <img className="cover" src={cover} alt="" width={size} height={size} /> : <Swatch address={collection.address} size={size} />;
}
