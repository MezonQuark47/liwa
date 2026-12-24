import { bytesToHex, type Hex } from "viem";

/** What fits in one contract. The market keeps a picture in up to three of them, more do not fit in a transaction here. */
export const PART = 24_575;
export const MOST_PARTS = 3;

export interface Packed {
  url: string;
  type: string;
  size: number;
  wide: number;
  parts: Hex[];
}

const WIDTHS = [1400, 1200, 1024, 896, 768, 640, 512, 400];
const QUALITIES = [0.92, 0.84, 0.76];

/** Makes a picture small enough to live on the chain, and keeps as much of it as the space allows. */
export async function pack(file: Blob, parts: number): Promise<Packed> {
  const room = parts * PART;
  // Drawings and short animations are kept as they are when they fit.
  if (/svg|gif/.test(file.type) && file.size <= room) return cut(file, 0);
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  for (const width of WIDTHS) {
    const wide = Math.min(width, image.width);
    if (width > image.width && width !== WIDTHS.at(-1) && WIDTHS.some((w) => w < width && w >= image.width)) continue;
    canvas.width = wide;
    canvas.height = Math.round((image.height / image.width) * wide);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of QUALITIES) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
      if (blob && blob.size <= room) return cut(blob, wide);
    }
  }
  throw new Error("too large");
}

async function cut(blob: Blob, wide: number): Promise<Packed> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts: Hex[] = [];
  for (let i = 0; i < bytes.length; i += PART) parts.push(bytesToHex(bytes.subarray(i, i + PART)));
  return { url: URL.createObjectURL(blob), type: blob.type, size: blob.size, wide, parts };
}
