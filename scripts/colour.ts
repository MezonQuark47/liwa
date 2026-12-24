import sharp from "sharp";

export interface Look {
  color: string;
  /** The whole picture in a few hundred bytes, shown while the real one loads. */
  tiny: string;
}

export async function lookOf(file: string): Promise<Look> {
  const pixels = await sharp(file).resize(48, 48).removeAlpha().raw().toBuffer();
  const tiny = await sharp(file).resize(12).webp({ quality: 50 }).toBuffer();
  return { color: tint(pixels), tiny: tiny.toString("base64") };
}

const HUES = 24;

/** The most telling colour of a picture. Not the average, which is mud for a red sail in front of a blue sky, but the hue with the most colour in it. */
function tint(pixels: Buffer): string {
  const bins = Array.from({ length: HUES }, () => ({ weight: 1e-9, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < pixels.length; i += 3) {
    const [r, g, b] = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    const [x, y, z] = [r, g, b].map((v) => (v / 255) ** 2.2) as [number, number, number];
    const l = Math.cbrt(0.4122 * x + 0.5363 * y + 0.0514 * z);
    const m = Math.cbrt(0.2119 * x + 0.6807 * y + 0.1074 * z);
    const s = Math.cbrt(0.0883 * x + 0.2817 * y + 0.63 * z);
    const [u, v] = [1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
    const hue = ((Math.atan2(v, u) * 180) / Math.PI + 360) % 360;
    // Sand is in nearly every picture here, so it counts for less than what stands in it.
    const weight = Math.hypot(u, v) ** 1.6 * (hue > 45 && hue < 90 ? 0.45 : 1);
    const bin = bins[Math.floor((hue / 360) * HUES) % HUES]!;
    bin.weight += weight;
    bin.r += r * weight;
    bin.g += g * weight;
    bin.b += b * weight;
  }
  const near = (i: number) => bins[(i + HUES) % HUES]!.weight;
  const best = bins.map((bin, i) => bin.weight + 0.5 * (near(i - 1) + near(i + 1)));
  const { weight, r, g, b } = bins[best.indexOf(Math.max(...best))]!;
  return "#" + [r, g, b].map((v) => Math.round(v / weight).toString(16).padStart(2, "0")).join("");
}
