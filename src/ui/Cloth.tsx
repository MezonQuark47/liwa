import { memo } from "react";

const THREADS = ["#9b1f1b", "#e0702c", "#223a86", "#dc9a1c", "#157a80", "#c4485a", "#55652f", "#5a2f1d", "#6fc0b9", "#e9a13b"];
const LIGHT = "#f3e6cf";
const DARK = "#16100e";

/** A wide woven band made from an address. Nobody else has the same one. */
export const Cloth = memo(({ address }: { address: string }) => {
  const byte = (i: number) => Number.parseInt(address.slice(2 + (i % 20) * 2, 4 + (i % 20) * 2), 16);
  const thread = (i: number) => THREADS[byte(i) % THREADS.length]!;
  const ground = thread(3);
  const shapes: { d: string; fill: string }[] = [];
  const band = (y: number, high: number, fill: string) => shapes.push({ d: `M0 ${y}h240v${high}H0z`, fill });

  band(0, 40, ground);
  let y = 0;
  for (let i = 0; y < 13; i++) {
    const high = 1 + (byte(i) % 3);
    const fill = i % 3 === 0 ? DARK : i % 3 === 1 ? thread(i + 5) : LIGHT;
    band(y, high, fill);
    band(40 - y - high, high, fill);
    // Every other stripe is split into teeth, as on a tent wall.
    if (high > 1) {
      const step = 2 + (byte(i + 9) % 3);
      const teeth = Array.from({ length: Math.ceil(240 / (step * 2)) }, (_, k) => `M${k * step * 2} ${y}h${step}v${high}h-${step}z M${k * step * 2} ${40 - y - high}h${step}v${high}h-${step}z`);
      shapes.push({ d: teeth.join(""), fill: i % 2 ? ground : DARK });
    }
    y += high;
  }
  band(y, 40 - 2 * y, DARK);
  const half = 20 - y;
  const kind = byte(12) % 3;
  const wide = half * 2 + 4 + (byte(13) % 4) * 2;
  const figure: string[] = [];
  for (let x = 0; x < 240; x += wide) {
    for (let row = -half + 1; row < half; row++) {
      const reach = kind === 0 ? half - Math.abs(row) : kind === 1 ? Math.abs(row) + 1 : Math.abs(row) % 2 ? half - 1 : half - Math.abs(row);
      if (reach > 0) figure.push(`M${x + wide / 2 - reach} ${20 + row}h${reach * 2}v1h-${reach * 2}z`);
    }
  }
  shapes.push({ d: figure.join(""), fill: LIGHT });
  const heart = Array.from({ length: Math.ceil(240 / wide) }, (_, i) => `M${i * wide + wide / 2 - 2} 19h4v2h-4z`);
  shapes.push({ d: heart.join(""), fill: thread(16) });

  return (
    <svg className="cloth" viewBox="0 0 240 40" preserveAspectRatio="xMidYMid slice" shapeRendering="crispEdges" aria-hidden>
      {shapes.map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}
    </svg>
  );
});
