import { type PointerEvent, useMemo, useRef, useState } from "react";
import { formatEther } from "viem";
import { quickCard } from "../market/cards.ts";
import { piecePath } from "../market/paths.ts";
import type { Collection, Sale, State } from "../market/state.ts";
import { DAY } from "../market/view.ts";
import { Art, Price } from "./bits.tsx";
import { usePlace } from "./router.tsx";
import { ago, coins } from "./words.ts";

const [WIDE, HIGH, LEFT, RIGHT, TOP, BOTTOM] = [1300, 360, 44, 14, 16, 30];

/** Three equal parts each. The shortest that holds every sale is shown, or a young market would huddle at the right edge. */
const SPANS = [
  { name: "24 hours", part: 8, unit: 3_600, ago: "h ago", now: "now" },
  { name: "6 days", part: 2, unit: DAY, ago: "days ago", now: "today" },
  { name: "30 days", part: 10, unit: DAY, ago: "days ago", now: "today" },
];

/** Round steps of 1, 2 or 5 that cover the highest price in about four lines. */
function steps(top: number): number[] {
  const rough = top / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => +(i * step).toPrecision(6));
}

/** Every sale of the last thirty days as a dot, and where the cheapest piece stands today. */
export function SalesChart({ state, collection, floor, now }: { state: State; collection: Collection; floor?: bigint; now: number }) {
  const { go } = usePlace();
  const svg = useRef<SVGSVGElement>(null);
  const [near, setNear] = useState<number>();

  const { dots, lines, y, span } = useMemo(() => {
    const sales = collection.sales.filter((s) => s.time >= now - 30 * DAY);
    const span = SPANS.find((s) => sales.every((sale) => sale.time >= now - 3 * s.part * s.unit))!;
    const from = now - 3 * span.part * span.unit;
    const value = (n: bigint) => Number(formatEther(n));
    const marks = steps(Math.max(...sales.map((s) => value(s.price)), floor ? value(floor) : 0, 0.01));
    const top = marks.at(-1)!;
    const y = (n: number) => TOP + (1 - n / top) * (HIGH - TOP - BOTTOM);
    const x = (t: number) => LEFT + ((t - from) / (now - from)) * (WIDE - LEFT - RIGHT);
    return { dots: sales.map((sale) => ({ sale, x: x(sale.time), y: y(value(sale.price)) })), lines: marks, y, span };
  }, [collection, collection.sales.length, floor, now]);

  if (dots.length < 3) return null;

  const seek = (event: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const [px, py] = [((event.clientX - box.left) / box.width) * WIDE, ((event.clientY - box.top) / box.height) * HIGH];
    let best = -1;
    let least = 90 ** 2;
    dots.forEach((dot, i) => {
      const d = (dot.x - px) ** 2 + (dot.y - py) ** 2;
      if (d < least) [best, least] = [i, d];
    });
    setNear(best < 0 ? undefined : best);
  };
  const open = (sale: Sale) => go(piecePath(state, sale));
  const hot = near === undefined ? undefined : dots[near];

  return (
    <figure className="chart">
      <figcaption>Sales in the last {span.name}</figcaption>
      <div className="chart-plot">
        <svg ref={svg} viewBox={`0 0 ${WIDE} ${HIGH}`} role="img" aria-label={`${dots.length} sales in the last ${span.name}. They are listed below.`}
          onPointerMove={seek} onPointerLeave={() => setNear(undefined)} onClick={() => hot && open(hot.sale)} className={hot ? "hot" : ""}>
          {lines.map((n) => (
            <g key={n}>
              <line className="rule" x1={LEFT} x2={WIDE - RIGHT} y1={y(n)} y2={y(n)} />
              <text x={LEFT - 10} y={y(n) + 4} textAnchor="end">{n}</text>
            </g>
          ))}
          {[3, 2, 1, 0].map((parts) => (
            <text key={parts} x={LEFT + (1 - parts / 3) * (WIDE - LEFT - RIGHT)} y={HIGH - 4} textAnchor={parts === 0 ? "end" : parts === 3 ? "start" : "middle"}>
              {parts === 0 ? span.now : `${parts * span.part} ${span.ago}`}
            </text>
          ))}
          {floor !== undefined && (
            <g className="floor-line">
              <line x1={LEFT} x2={WIDE - RIGHT} y1={y(Number(formatEther(floor)))} y2={y(Number(formatEther(floor)))} />
              <text x={LEFT + 6} y={y(Number(formatEther(floor))) - 7}>Cheapest now {coins(floor)}</text>
            </g>
          )}
          {dots.map((dot, i) => <circle key={dot.sale.key} cx={dot.x} cy={dot.y} r={near === i ? 10 : 6} className={near === i ? "on" : ""} />)}
        </svg>
        {hot && <Tip state={state} sale={hot.sale} now={now} x={hot.x / WIDE} y={hot.y / HIGH} />}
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
