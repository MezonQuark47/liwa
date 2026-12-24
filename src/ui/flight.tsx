import { type ReactNode, useSyncExternalStore, ViewTransition } from "react";
import { shared } from "./shared.ts";

/**
 * A picture flies from its card to the page of the piece, and back. The browser wants every flying name to be
 * used once per page, so only the card that was clicked carries one.
 */
const clicked = shared<string | undefined>(undefined);

export const takeOff = (spot: string) => clicked.set(spot);

/** The page of a piece was reached some other way, by the arrow keys for example. The card to fly back to is another one now. */
export function changeCourse(key: string) {
  const spot = clicked.get();
  if (spot) clicked.set(`${spot.slice(0, spot.indexOf("|"))}|${key}`);
}

export function Flying({ spot, pieceKey, children }: { spot: string; pieceKey: string; children: ReactNode }) {
  const mine = `${spot}|${pieceKey}`;
  const flies = useSyncExternalStore(clicked.subscribe, () => clicked.get() === mine);
  return (
    <ViewTransition name={flies ? `art-${pieceKey}` : undefined} share="fly" default="none">
      {children}
    </ViewTransition>
  );
}
