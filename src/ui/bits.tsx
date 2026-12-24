import { type ButtonHTMLAttributes, memo, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Card } from "../market/cards.ts";
import { Link } from "./router.tsx";
import { coins, left, short } from "./words.ts";

function clock(every: number) {
  const listeners = new Set<() => void>();
  const read = () => Math.floor(Date.now() / 1000 / every) * every;
  let now = read();
  let timer: ReturnType<typeof setInterval> | undefined;
  return () =>
    useSyncExternalStore((listener) => {
      listeners.add(listener);
      now = read();
      timer ??= setInterval(() => {
        const next = read();
        if (next === now) return;
        now = next;
        for (const each of listeners) each();
      }, 250);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    }, () => now);
}

/** Seconds since 1970, ticking every second, or only four times a minute for whole pages. */
export const useSecond = clock(1);
export const useNow = clock(15);

export function Price({ value, big }: { value: bigint; big?: boolean }) {
  return (
    <span className={big ? "price big" : "price"}>
      {coins(value)} <i>ADI</i>
    </span>
  );
}

/** Digits that turn like a counter when the price changes. */
export function Rolling({ value }: { value: bigint }) {
  const text = coins(value);
  return (
    <span className="rolling" aria-label={text}>
      {[...text].map((char, i) =>
        /\d/.test(char) ? (
          <span key={text.length - i} className="digit" aria-hidden>
            {char}
            <span style={{ transform: `translateY(${-Number(char)}em)` }}>
              {Array.from({ length: 10 }, (_, n) => <span key={n}>{n}</span>)}
            </span>
          </span>
        ) : (
          <span key={text.length - i} aria-hidden>{char}</span>
        ),
      )}
    </span>
  );
}

export function Countdown({ ends }: { ends: number }) {
  const now = useSecond();
  const rest = ends - now;
  return <time className={rest < 600 ? "countdown soon" : "countdown"}>{rest > 0 ? left(rest) : "over"}</time>;
}

const DYES = ["#b3261e", "#e8762c", "#26479e", "#efb02e", "#128a87", "#d6516f", "#5f7a35", "#5b2a63", "#74c7bd", "#f3e3c8", "#3a2018", "#8ab4e8"];
const MOTIFS = ["M0 0h12L0 12z", "M6 1l5 5-5 5-5-5z", "M0 4h12v4H0z", "M0 0l6 6 6-6v5l-6 6-6-6z", "M0 0h6v6H0zM6 6h6v6H6z", "M0 12L6 2l6 10z", "M4 0h4v12H4z", "M3 3h6v6H3z", "M0 0h12v3H0zM0 6h12v3H0z", "M0 0h5v5H0zM7 0h5v5H7zM0 7h5v5H0zM7 7h5v5H7z"];

/** Everybody gets a small patch of cloth of their own, from their address. */
export const Swatch = memo(({ address, size = 24 }: { address: string; size?: number }) => {
  const byte = (i: number) => Number.parseInt(address.slice(2 + i * 2, 4 + i * 2), 16);
  const ground = byte(3) % DYES.length;
  const figure = (ground + 1 + (byte(9) % (DYES.length - 1))) % DYES.length;
  return (
    <svg className="swatch" width={size} height={size} viewBox="0 0 12 12" aria-hidden>
      <path fill={DYES[ground]} d="M0 0h12v12H0z" />
      <path fill={DYES[figure]} d={MOTIFS[byte(15) % MOTIFS.length]} transform={`rotate(${(byte(18) % 4) * 90} 6 6)`} />
    </svg>
  );
});

export function Who({ address, me, size }: { address: string; me?: string; size?: number }) {
  return (
    <Link to={`/u/${address}`} className="who">
      <Swatch address={address} size={size ?? 20} />
      {address === me ? "You" : short(address)}
    </Link>
  );
}

const shown = new Set<string>();

/** A picture that is never an empty box: first its colour, then a blur of it, then itself. */
export function Art({ card, size = "small", eager, className = "" }: { card: Card; size?: "small" | "medium" | "large"; eager?: boolean; className?: string }) {
  const src = card[size];
  const image = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(() => (src ? shown.has(src) : false));
  useEffect(() => {
    if (src && image.current?.complete && image.current.naturalWidth > 0) {
      shown.add(src);
      setReady(true);
    }
  }, [src]);
  return (
    <span className={`art ${className}`} style={{ backgroundColor: card.color, backgroundImage: card.tiny && !ready ? `url(${card.tiny})` : undefined }}>
      {src && (
        <img
          ref={image}
          src={src}
          alt={card.name}
          draggable={false}
          decoding="async"
          loading={eager ? "eager" : "lazy"}
          className={ready ? "ready" : ""}
          onLoad={() => {
            shown.add(src);
            setReady(true);
          }}
        />
      )}
      {card.broken && <em>This picture could not be found</em>}
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: "main" | "quiet" | "plain"; busy?: boolean };

export function Button({ look = "quiet", busy, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button ${look} ${busy ? "busy" : ""} ${className}`} disabled={disabled || busy} {...rest}>
      {children}
    </button>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

const ICONS = {
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8",
  close: "M5 5l14 14M19 5L5 19",
  plus: "M12 5v14M5 12h14",
  check: "M4.5 12.5l5 5 10-11",
  down: "M6 9.5l6 6 6-6",
  out: "M8 16L18 6M9 6h9v9",
  back: "M14 5l-7 7 7 7",
  next: "M10 5l7 7-7 7",
  basket: "M4 9h16l-1.8 10H5.800zM8 9l3-5M16 9l-3-5",
  filter: "M4 7h16M7 12h10M10 17h4",
  copy: "M9 9h10v10H9zM5 15V5h10",
  expand: "M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6",
  send: "M4 12L20 5l-5 15-3.500-6.500z",
} as const;
