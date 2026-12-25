import { type PointerEvent, useMemo, useRef, useState } from "react";
import { formatEther } from "viem";
import { quickCard } from "../market/cards.ts";
import { piecePath } from "../market/paths.ts";
import type { Collection, Sale, State } from "../market/state.ts";
import { DAY, floorSteps } from "../market/view.ts";
import { Art, Price } from "./bits.tsx";
import { Choice } from "./fields.tsx";
import { usePlace } from "./router.tsx";
import { ago, coins, many, when } from "./words.ts";

/** Prices above, what was traded below, and the dates under both. */
const [WIDE, HIGH, LEFT, RIGHT, TOP, BASE, BARS, FOOT] = [1300, 420, 44, 14, 16, 306, 332, 390];

const SPANS = [
  { key: "day", name: "24 hours", length: DAY, bars: 24 },
  { key: "week", name: "7 days", length: 7 * DAY, bars: 28 },
  { key: "month", name: "30 days", length: 30 * DAY, bars: 30 },
  { key: "all", name: "All", length: Infinity, bars: 40 },
] as const;
type Span = (typeof SPANS)[number]["key"];

/** Round steps of 1, 2 or 5 that cover the highest price in about four lines. */
function steps(top: number): number[] {
  const rough = top / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => +(i * step).toPrecision(6));
}

const value = (n: bigint) => Number(formatEther(n));

const label = (time: number, whole: number) =>
  new Date(time * 1000).toLocaleString("en-GB", whole <= 2 * DAY ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });

/** Every sale as a dot, how the cheapest price moved between them, and how much was traded when. */
export function SalesChart({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const { go } = usePlace();
  const svg = useRef<SVGSVGElement>(null);
  const [chosen, choose] = useState<Span>();
  const [near, setNear] = useState<{ dot?: number; bar?: number }>({});

  // The shortest that holds every sale comes first, or a young market would huddle at the right edge.
  const span = SPANS.find((s) => (chosen ? s.key === chosen : collection.sales.every((sale) => sale.time >= now - s.length)))!;

  const { dots, bars, line, marks, x, y, from } = useMemo(() => {
    const first = Math.min(collection.sales[0]?.time ?? now, collection.asked[0]?.since ?? now);
    const from = Math.min(Math.max(now - span.length, first - (now - first) * 0.03), now - 3600);
    const sales = collection.sales.filter((s) => s.time >= from);
    const floors = floorSteps(collection, from, now);
    const marks = steps(Math.max(...sales.map((s) => value(s.price)), ...floors.map((f) => (f.floor ? value(f.floor) : 0)), 0.01));
    const y = (n: number) => TOP + (1 - n / marks.at(-1)!) * (BASE - TOP);
    const x = (t: number) => LEFT + ((t - from) / (now - from)) * (WIDE - LEFT - RIGHT);

    let line = "";
    floors.forEach(({ time, floor }, i) => {
      const end = x(floors[i + 1]?.time ?? now).toFixed(1);
      if (floor === undefined) return;
      const joined = i > 0 && floors[i - 1]!.floor !== undefined;
      line += `${joined ? "L" : "M"}${x(time).toFixed(1)} ${y(value(floor)).toFixed(1)}H${end}`;
    });

    const wide = (now - from) / span.bars;
    const sums = Array.from({ length: span.bars }, (_, i) => ({ volume: 0n, count: 0, from: from + i * wide, to: from + (i + 1) * wide }));
    for (const s of sales) {
      const sum = sums[Math.min(Math.floor((s.time - from) / wide), span.bars - 1)]!;
      sum.volume += s.price;
      sum.count++;
    }
    const most = sums.reduce((m, s) => (s.volume > m ? s.volume : m), 1n);
    const bars = sums.map((s) => ({ ...s, x: x(s.from) + 1, wide: x(s.to) - x(s.from) - 2, high: s.volume > 0n ? Math.max((value(s.volume) / value(most)) * (FOOT - BARS), 2) : 0 }));
    return { dots: sales.map((sale) => ({ sale, x: x(sale.time), y: y(value(sale.price)) })), bars, line, marks, x, y, from };
  }, [collection, collection.sales.length, collection.asked.length, floor, now, span]);

  if (collection.sales.length === 0 && collection.asked.length < 2) return null;

  const seek = (event: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const [px, py] = [((event.clientX - box.left) / box.width) * WIDE, ((event.clientY - box.top) / box.height) * HIGH];
    if (py > BASE + 12) {
      const bar = bars.findIndex((b) => px >= b.x && px <= b.x + b.wide + 2);
      return setNear({ bar: bars[bar]?.count ? bar : undefined });
    }
    let dot: number | undefined;
    let least = 90 ** 2;
    dots.forEach((d, i) => {
      const far = (d.x - px) ** 2 + (d.y - py) ** 2;
      if (far < least) [dot, least] = [i, far];
    });
    setNear({ dot });
  };
  const hot = near.dot === undefined ? undefined : dots[near.dot];
  const bar = near.bar === undefined ? undefined : bars[near.bar];

  return (
    <figure className="chart">
      <figcaption>
        <ul className="legend"><li className="dot">One sale</li><li className="floor">The cheapest price</li><li className="bar">Traded</li></ul>
        <Choice label="Since when" options={SPANS.map((s) => [s.key, s.name] as const)} value={span.key} onChange={choose} />
      </figcaption>
      <div className="chart-plot">
        <svg ref={svg} viewBox={`0 0 ${WIDE} ${HIGH}`} role="img" aria-label={`${many(dots.length, "sale")}. They are listed below.`}
          onPointerMove={seek} onPointerLeave={() => setNear({})} onClick={() => hot && go(piecePath(state, hot.sale))} className={hot ? "hot" : ""}>
          {marks.map((n) => (
            <g key={n}>
              <line className="rule" x1={LEFT} x2={WIDE - RIGHT} y1={y(n)} y2={y(n)} />
              <text x={LEFT - 10} y={y(n) + 4} textAnchor="end">{n}</text>
            </g>
          ))}
          <line className="rule" x1={LEFT} x2={WIDE - RIGHT} y1={FOOT} y2={FOOT} />
          {bars.map((b, i) => b.high > 0 && <rect key={i} x={b.x} width={b.wide} y={FOOT - b.high} height={b.high} rx={Math.min(3, b.high / 2)} className={near.bar === i ? "on" : ""} />)}
          {[0, 1, 2, 3].map((part) => {
            const time = from + ((now - from) * part) / 3;
            return <text key={part} x={x(time)} y={HIGH - 6} textAnchor={part === 0 ? "start" : part === 3 ? "end" : "middle"}>{part === 3 ? "now" : label(time, now - from)}</text>;
          })}
          <path className="floor-line" d={line} />
          {dots.map((d, i) => <circle key={d.sale.key} cx={d.x} cy={d.y} r={near.dot === i ? 10 : 6} className={near.dot === i ? "on" : ""} />)}
        </svg>
        {hot && <Tip state={state} sale={hot.sale} now={now} x={hot.x / WIDE} y={hot.y / HIGH} />}
        {bar && (
          <div className={`tip plain ${bar.x / WIDE > 0.7 ? "left" : ""}`} style={{ left: `${((bar.x + bar.wide / 2) / WIDE) * 100}%`, top: `${((FOOT - bar.high) / HIGH) * 100}%` }}>
            <div><span><b>{coins(bar.volume)}</b> ADI, {many(bar.count, "sale")}</span><small>until {when(Math.round(bar.to))}</small></div>
          </div>
        )}
      </div>
    </figure>
  );
}

function Tip({ state, sale, now, x, y }: { state: State; sale: Sale; now: number; x: number; y: number }) {
  const piece = state.piece(sale.collection, sale.id)!;
  const card = quickCard(state, piece);
  return (
    <div className={`tip ${x > 0.7 ? "left" : ""}`} style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
      <Art card={card} />
      <div>
        <Price value={sale.price} />
        <span>{card.name}</span>
        <small>{ago(sale.time, now)}</small>
      </div>
    </div>
  );
}
