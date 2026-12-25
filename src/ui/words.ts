import { formatEther, getAddress, parseEther } from "viem";

/** 1.85, 1,204.5, 0.0021. Never more digits than anyone would read. */
export function coins(amount: bigint): string {
  const value = Number(formatEther(amount));
  if (value === 0) return "0";
  if (value < 0.0001) return "<0.0001";
  return value.toLocaleString("en-US", { maximumFractionDigits: value >= 1000 ? 1 : value >= 10 ? 2 : value >= 0.1 ? 3 : 4 });
}

export function readCoins(text: string): bigint | undefined {
  const clean = text.trim().replace(",", ".");
  if (!/^\d*\.?\d*$/.test(clean) || !/\d/.test(clean)) return undefined;
  const value = parseEther(clean as `${number}`);
  return value > 0n && value < 2n ** 96n ? value : undefined;
}

export const short = (address: string) => {
  const full = getAddress(address);
  return `${full.slice(0, 6)}…${full.slice(-4)}`;
};

export function ago(time: number, now: number): string {
  const s = Math.max(0, now - time);
  if (s < 50) return "just now";
  if (s < 3000) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 79_200) return `${Math.max(1, Math.round(s / 3600))} h ago`;
  const days = Math.max(1, Math.round(s / 86_400));
  if (days < 14) return days === 1 ? "yesterday" : `${days} days ago`;
  return new Date(time * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: days > 300 ? "numeric" : undefined });
}

export function left(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  if (s >= 2 * 86_400) return `${Math.round(s / 86_400)} days`;
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** 0.4%, 3%, 17%. */
export function share(part: number, whole: number): string {
  const percent = whole === 0 ? 0 : (part / whole) * 100;
  return `${percent > 0 && percent < 1 ? percent.toFixed(1) : Math.round(percent)}%`;
}

export const when = (time: number) => new Date(time * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Long names are set smaller, so that what stands below keeps its place. */
export const sizeOf = (name: string) => (name.length > 26 ? "long" : undefined);

export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
