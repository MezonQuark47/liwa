import { useEffect, useMemo } from "react";
import { formatEther } from "viem";
import { coverOf, faceOf, isHouse, useCard } from "../market/cards.ts";
import { useLiked } from "../market/liked.ts";
import { pathOf } from "../market/paths.ts";
import type { Collection, Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { DAY, floorAt, HOUR, onShow, type Summary, summarize, type Trend, trend } from "../market/view.ts";
import { Art, Change, Icon, Like, Price, Swatch, useNow } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { House, nameOf } from "../ui/people.tsx";
import { Link, usePlace, useQuery } from "../ui/router.tsx";
import { many, share } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

const SPANS = { day: DAY, week: 7 * DAY, month: 30 * DAY, all: Infinity };
type Span = keyof typeof SPANS;
type Column = "floor" | "change" | "offer" | "volume" | "sales" | "owners";

interface Line {
  collection: Collection;
  facts: Summary;
  trend: Trend;
}

const POINTS = 28;

/** What a column sorts by. Whatever has no value goes to the end. */
const weigh: Record<Column, (line: Line) => number> = {
  floor: ({ facts }) => (facts.floor === undefined ? -1 : Number(facts.floor)),
  change: ({ trend }) => trend.change ?? -Infinity,
  offer: ({ facts }) => Number(facts.bestOffer?.amount ?? -1n),
  volume: ({ trend }) => Number(trend.volume),
  sales: ({ trend }) => trend.sales,
  owners: ({ facts }) => facts.owners,
};

export function Collections() {
  const { state, phase, version } = useMarket();
  const now = useNow();
  const liked = useLiked();
  const [query, change] = useQuery();
  const span = (query.get("time") ?? "week") as Span;
  const column = (query.get("by") ?? "volume") as Column;
  const up = query.has("up");
  const followed = query.has("liked");

  useEffect(() => {
    document.title = "Collections, Liwa";
  }, []);

  const lines = useMemo(() => {
    const since = SPANS[span] === Infinity ? 0 : now - SPANS[span];
    const all = onShow(state).filter((c) => c.pieces.size > 0 && c.name).map((collection) => {
      const facts = summarize(state, collection, now);
      return { collection, facts, trend: trend(collection, facts.floor, since) };
    });
    const by = weigh[column];
    // On a quiet day many have the same number, and then the ones with more behind them go first.
    return all.sort((a, b) => (up ? by(a) - by(b) : by(b) - by(a)) || Number(b.collection.volume - a.collection.volume) || Number(isHouse(b.collection.address)) - Number(isHouse(a.collection.address)) || b.facts.owners - a.facts.owners || b.collection.pieces.size - a.collection.pieces.size);
  }, [state, version, now, span, column, up]);

  if (phase === "loading") return <Waiting />;
  const shown = followed ? lines.filter((l) => liked.has(l.collection.address)) : lines;
  const pieces = lines.reduce((sum, l) => sum + l.collection.pieces.size, 0);

  const head = (key: Column, name: string) => (
    <th className="number" aria-sort={column === key ? (up ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => change({ by: key === "volume" ? undefined : key, up: column === key && !up ? "yes" : undefined })}>{name}<Icon name="down" /></button>
    </th>
  );

  return (
    <div className="collections page">
      <header className="page-head">
        <h1>Collections</h1>
        <p>{many(lines.length, "collection")}, {many(pieces, "piece")}</p>
      </header>
      <div className="tools">
        <Choice label="Since when" options={[["day", "24 hours"], ["week", "7 days"], ["month", "30 days"], ["all", "All time"]] as const} value={span} onChange={(value) => change({ time: value === "week" ? undefined : value })} />
        <Choice label="Which ones" options={[["all", "All"], ["liked", "The ones I like"]] as const} value={followed ? "liked" : "all"} onChange={(value) => change({ liked: value === "liked" ? "yes" : undefined })} />
      </div>
      {shown.length === 0 ? <p className="lead">Press the heart next to a collection, and it is kept here for you.</p> : (
        <table className="table ranking">
          <thead>
            <tr>
              <th className="place" aria-label="Place" />
              <th>Collection</th>
              {head("floor", "Cheapest")}{head("change", "Change")}{head("offer", "Best offer")}{head("volume", "Traded")}{head("sales", "Sales")}{head("owners", "Owners")}
              <th className="number">Last 7 days</th>
              <th aria-label="Like" />
            </tr>
          </thead>
          <tbody>{shown.map((line, i) => <Row key={line.collection.address} state={state} line={line} place={i + 1} now={now} />)}</tbody>
        </table>
      )}
    </div>
  );
}

function Row({ state, line: { collection, facts, trend }, place, now }: { state: State; line: Line; place: number; now: number }) {
  const { go } = usePlace();
  const size = collection.pieces.size;
  return (
    <tr onClick={() => go(pathOf(collection))}>
      <td className="place">{place}</td>
      <td>
        <Link to={pathOf(collection)} className="thing" onClick={(event) => event.stopPropagation()}>
          <Cover state={state} collection={collection} size={72} />
          <span>
            <b><span className="name">{collection.name || "Unnamed"}</span>{isHouse(collection.address) && <House />}</b>
            <small>{collection.edition ? "Edition" : many(size, "piece")}{collection.artist && ` by ${nameOf(state, collection.artist)}`}</small>
          </span>
        </Link>
      </td>
      <td className="number">{facts.floor === undefined ? <span className="quiet">None</span> : <Price value={facts.floor} />}</td>
      <td className="number"><Change value={trend.change} /></td>
      <td className="number">{facts.bestOffer ? <Price value={facts.bestOffer.amount} /> : <span className="quiet">None</span>}</td>
      <td className="number">{trend.volume > 0n ? <Price value={trend.volume} /> : <span className="quiet">Nothing</span>}</td>
      <td className="number">{trend.sales}</td>
      <td className="number">{facts.owners} <small>{share(facts.owners, size)}</small></td>
      <td className="number"><FloorLine collection={collection} now={now} /></td>
      <td className="ends" onClick={(event) => event.stopPropagation()}><Like id={collection.address} what={collection.name} /></td>
    </tr>
  );
}

/** How the cheapest price went over the last week. */
function FloorLine({ collection, now }: { collection: Collection; now: number }) {
  const hour = Math.floor(now / HOUR);
  const path = useMemo(() => {
    const values = Array.from({ length: POINTS }, (_, i) => {
      const floor = floorAt(collection, now - ((POINTS - 1 - i) * 7 * DAY) / (POINTS - 1));
      return floor === undefined ? undefined : Number(formatEther(floor));
    });
    const known = values.filter((v) => v !== undefined);
    if (known.length === 0) return undefined;
    const [low, high] = [Math.min(...known), Math.max(...known)];
    const y = (v: number) => (high === low ? 18 : 32 - ((v - low) / (high - low)) * 28);
    let d = "";
    values.forEach((v, i) => {
      if (v !== undefined) d += `${i > 0 && values[i - 1] !== undefined ? "L" : "M"}${(2 + (i / (POINTS - 1)) * 116).toFixed(1)} ${y(v).toFixed(1)}`;
    });
    const last = values.at(-1);
    return { d, end: last === undefined ? undefined : y(last) };
  }, [collection, hour, collection.asked.length, collection.sales.length]);
  if (!path) return null;
  return (
    <svg className="spark" viewBox="0 0 124 36" width="124" height="36" aria-hidden>
      <path d={path.d} />
      {path.end !== undefined && <circle cx="118" cy={path.end} r="3.500" />}
    </svg>
  );
}

/** The cover its artist gave it, or else what the collection looks like inside. */
export function Cover({ state, collection, size = 26 }: { state: State; collection: Collection; size?: number }) {
  const cover = coverOf(collection)?.replace("-l.webp", "-s.webp");
  if (cover) return <img className="cover" src={cover} alt="" width={size} height={size} />;
  const face = faceOf(collection);
  return face ? <FaceCover state={state} face={face} size={size} /> : <Swatch address={collection.address} size={size} />;
}

function FaceCover({ state, face, size }: { state: State; face: Piece; size: number }) {
  const card = useCard(state, face);
  return <span className="cover" style={{ width: size, height: size }}><Art card={card} /></span>;
}
