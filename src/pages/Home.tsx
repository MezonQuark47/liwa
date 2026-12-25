import { type CSSProperties, type PointerEvent, useEffect, useMemo, useRef } from "react";
import { quickCard } from "../market/cards.ts";
import { piecePath } from "../market/paths.ts";
import { liveListing, type Piece, type State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { openAuctions, piecesOnShow, sortPieces, spread } from "../market/view.ts";
import { Closing, Fresh, front, type HomeProps, LoomInvite, OpenEdition, Sets, StudioInvite } from "./sections.tsx";
import { Waiting } from "./Waiting.tsx";
import { Art, Countdown, Price, useNow } from "../ui/bits.tsx";
import { Flying, takeOff } from "../ui/flight.tsx";
import { Link } from "../ui/router.tsx";
import { chosenHour, hourThere, sunAt } from "../light/sun.ts";

export function Home() {
  const { state, phase } = useMarket();
  const now = useNow();
  useEffect(() => {
    document.title = "Liwa, the art market of ADI Chain";
  }, []);

  if (phase === "loading" || (phase === "offline" && state.collections.size === 0)) return <Waiting />;
  const props = { state, now };
  return (
    <div className="home">
      <Wall {...props} />
      <Sets {...props} />
      <Closing {...props} />
      <OpenEdition {...props} />
      <Fresh {...props} />
      <LoomInvite {...props} />
      <StudioInvite {...props} />
    </div>
  );
}

/** Four pictures of different sizes around the words, as they would hang in a courtyard. */
function Wall({ state, now }: HomeProps) {
  const { version } = useMarket();
  const pieces = useMemo(() => {
    const sale = [...openAuctions(state, now).map((r) => r.piece), ...sortPieces(state, piecesOnShow(state).filter((p) => liveListing(state, p, now)), "dear", now)];
    return spread(front(state, sale).filter((p) => quickCard(state, p).tiny)).slice(0, 4);
  }, [state, version]);

  return (
    <section className="wall">
      <div className="wall-words">
        <h1>Good art, good light</h1>
        <p>Liwa is the art market of ADI Chain. Buy, bid, or make something of your own.</p>
        <Link to="/explore" className="button main">See what is for sale</Link>
      </div>
      {pieces.map((piece, i) => <Hung key={piece.key} state={state} piece={piece} spot={i} />)}
      <Dial />
    </section>
  );
}

function Hung({ state, piece, spot }: { state: State; piece: Piece; spot: number }) {
  const card = quickCard(state, piece);
  const now = useNow();
  const listing = liveListing(state, piece, now);
  const { auction } = piece;
  return (
    <Link to={piecePath(state, piece)} className={`hanging at-${spot}`} onClick={() => takeOff(`wall|${piece.key}`)}>
      <Flying spot="wall" pieceKey={piece.key}><div className="hung"><Art card={card} size={spot === 0 ? "large" : "medium"} eager /></div></Flying>
      <span className="plaque">
        <b>{card.name}</b>
        {auction ? <span><Price value={auction.bids.at(-1)?.amount ?? auction.reserve} />{auction.ends && <> <Countdown ends={auction.ends} /></>}</span> : listing && <Price value={listing.price} />}
      </span>
    </Link>
  );
}

const two = (n: number) => String(Math.floor(n)).padStart(2, "0");

/** The way of the sun over the day. Take it by the hand to see the wall at another hour. */
function Dial() {
  const chosen = chosenHour.use();
  useNow();
  const hour = chosen ?? hourThere();
  const track = useRef<SVGSVGElement>(null);
  const x = (h: number) => 10 + (h / 24) * 240;
  const y = (h: number) => 52 - sunAt(h).height * 0.46;
  const path = Array.from({ length: 49 }, (_, i) => `${i ? "L" : "M"}${x(i / 2).toFixed(1)} ${y(i / 2).toFixed(1)}`).join("");
  const turn = (event: PointerEvent) => {
    if (event.type === "pointermove" && !(event.buttons & 1)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = track.current!.getBoundingClientRect();
    chosenHour.set(Math.min(Math.max(((event.clientX - box.left) / box.width) * 26 - 1, 0), 23.99));
  };
  return (
    <div className="dial" style={{ "--at": hour / 24 } as CSSProperties}>
      <p>
        <b>{two(hour)}:{two((hour % 1) * 60)}</b> in Abu Dhabi
        {chosen === undefined ? <span>{sunAt(hour).height > -4 ? "The light on this page follows the real sun there" : "The sun has set there, so a lamp is lit"}</span> : <button type="button" className="text-button" onClick={() => chosenHour.set(undefined)}>Back to now</button>}
      </p>
      <svg ref={track} viewBox="0 0 260 104" onPointerDown={turn} onPointerMove={turn} role="slider" aria-label="Hour of the day" aria-valuemin={0} aria-valuemax={24} aria-valuenow={Math.round(hour)} tabIndex={0}
        onKeyDown={(event) => { const by = event.key === "ArrowRight" ? 0.5 : event.key === "ArrowLeft" ? -0.5 : 0; if (by) { event.stopPropagation(); chosenHour.set((hour + by + 24) % 24); } }}>
        <path className="ground" d="M10 52h240" />
        <path className="way" d={path} />
        <circle cx={x(hour)} cy={y(hour)} r="9" />
      </svg>
    </div>
  );
}
