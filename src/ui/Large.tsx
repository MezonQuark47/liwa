import type { Card } from "../market/cards.ts";
import { Art } from "./bits.tsx";

/** A picture as large as the window. */
export function Large({ card, onClose }: { card: Card; onClose: () => void }) {
  return (
    <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} className="large" aria-label={card.name} onClose={onClose} onClick={onClose}>
      <Art card={card} size="large" eager />
    </dialog>
  );
}
