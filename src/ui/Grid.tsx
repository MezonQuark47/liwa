import { type ReactNode, useEffect, useRef, useState, ViewTransition } from "react";
import type { Piece } from "../market/state.ts";

const STEP = 40;

/** Cards that slide to their new places when the filter or the order changes, a page of them at a time. */
export function Grid({ pieces, density = "medium", children }: { pieces: Piece[]; density?: string; children: (piece: Piece, i: number) => ReactNode }) {
  const [shown, setShown] = useState(STEP);
  const end = useRef<HTMLDivElement>(null);
  const more = pieces.length > shown;

  useEffect(() => {
    if (!more || !end.current) return;
    const watcher = new IntersectionObserver(([entry]) => entry!.isIntersecting && setShown((n) => n + STEP), { rootMargin: "900px" });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [more, shown]);

  return (
    <>
      <div className={`grid ${density}`}>
        {pieces.slice(0, shown).map((piece, i) => (
          <ViewTransition key={piece.key} update={{ arrange: "slide", default: "none" }} enter={{ arrange: "rise", default: "none" }} exit={{ arrange: "sink", default: "none" }} default="none">
            <div className="cell">{children(piece, i)}</div>
          </ViewTransition>
        ))}
      </div>
      {more && <div ref={end} />}
    </>
  );
}
