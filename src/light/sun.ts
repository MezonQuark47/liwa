import { shared } from "../ui/shared.ts";

const [LATITUDE, LONGITUDE] = [24.45, 54.38];
const RAD = Math.PI / 180;

/** Hours since midnight in Abu Dhabi, which has no summer time. */
export const hourThere = (now = Date.now()) => ((now / 3_600_000 + 4) % 24 + 24) % 24;

/** The hour someone has turned the light to, or nothing while it follows the real sun. */
export const chosenHour = shared<number | undefined>(undefined);

/** Where the sun stands over Abu Dhabi today at the given hour: degrees above the horizon, and degrees before or after its highest point. */
export function sunAt(hour: number): { height: number; turn: number } {
  const midnight = Math.floor((Date.now() / 3_600_000 + 4) / 24) * 24 - 4;
  const days = (midnight + hour) / 24 - 10_957.5;
  const g = (357.529 + 0.98560028 * days) * RAD;
  const l = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const lean = 23.439 * RAD;
  const right = Math.atan2(Math.cos(lean) * Math.sin(l), Math.cos(l)) / RAD;
  const up = Math.asin(Math.sin(lean) * Math.sin(l));
  const turn = ((((280.46062 + 360.98564737 * days + LONGITUDE - right + 180) % 360) + 360) % 360) - 180;
  const height = Math.asin(Math.sin(LATITUDE * RAD) * Math.sin(up) + Math.cos(LATITUDE * RAD) * Math.cos(up) * Math.cos(turn * RAD)) / RAD;
  return { height, turn };
}

type Rgb = [number, number, number];

interface Light {
  light: Rgb;
  shade: Rgb;
  /** How far the shapes on the wall lean, from the left in the morning to the right in the evening. */
  lean: number;
  /** Where shadows fall, as a part of how far a thing stands off the wall. */
  x: number;
  y: number;
}

const hex = (value: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16) / 255) as Rgb;
const STOPS: [height: number, light: Rgb, shade: Rgb][] = [
  // After sunset the light that falls through the screens is that of a lamp.
  [-12, hex("#ffe4b4"), hex("#7f8fcd")],
  [-5, hex("#ffdcbc"), hex("#9b93ca")],
  [2, hex("#ffd9b8"), hex("#b897bd")],
  [12, hex("#ffeac6"), hex("#a9b0d4")],
  [30, hex("#fff8e8"), hex("#a6bfe0")],
  [50, hex("#ffffff"), hex("#abcbe4")],
];

export function lightAt(hour: number): Light {
  const { height, turn } = sunAt(hour);
  const next = Math.min(Math.max(STOPS.findIndex((s) => s[0] >= height), 1), STOPS.length - 1);
  const [a, b] = [STOPS[height > STOPS.at(-1)![0] ? STOPS.length - 1 : next - 1]!, STOPS[height > STOPS.at(-1)![0] ? STOPS.length - 1 : next]!];
  const t = a === b ? 0 : Math.min(Math.max((height - a[0]) / (b[0] - a[0]), 0), 1);
  const mix = (x: Rgb, y: Rgb) => x.map((v, i) => v + (y[i]! - v) * t) as Rgb;
  // The lamp stands on the other side, where the sun was half a day before.
  const day = height > -4;
  const side = Math.sin((day ? turn : turn - 180) * RAD);
  const steep = day ? Math.min(Math.max(height, 5), 60) / 60 : 0.55;
  return { light: mix(a[1], b[1]), shade: mix(a[2], b[2]), lean: side * (1.25 - 0.55 * steep), x: -side * (1.5 - steep), y: 0.45 + steep };
}
