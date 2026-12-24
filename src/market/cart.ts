import { deployment } from "../chain/config.ts";
import { shared } from "../ui/shared.ts";
import { liveListing, type Piece, type State } from "./state.ts";

const KEY = `liwa/cart/${deployment.market}`;
/** More than this does not fit in one transaction. */
export const MOST = 40;

const cart = shared<string[]>(JSON.parse(localStorage.getItem(KEY) ?? "[]"));

function change(keys: string[]) {
  localStorage.setItem(KEY, JSON.stringify(keys));
  cart.set(keys);
}

export const useCart = cart.use;
export const drop = (keys: string[]) => change(cart.get().filter((k) => !keys.includes(k)));
export const put = (keys: string[]) => change([...new Set([...cart.get(), ...keys])].slice(0, MOST));
export const toggle = (key: string) => (cart.get().includes(key) ? drop([key]) : put([key]));

/** What is in the cart, split into what can still be bought and what someone else was faster with. */
export function sortCart(state: State, keys: string[], now: number, me?: string) {
  const good: Piece[] = [];
  const gone: Piece[] = [];
  for (const key of keys) {
    const [collection, id] = key.split("/") as [string, string];
    const piece = state.piece(collection, id);
    if (piece) (liveListing(state, piece, now) && piece.owner !== me ? good : gone).push(piece);
  }
  return { good, gone };
}
