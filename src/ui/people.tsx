import type { Address } from "viem";
import { getAddress } from "viem";
import { useCard } from "../market/cards.ts";
import { personPath } from "../market/people.ts";
import type { Piece, State } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { Art, Icon, Swatch } from "./bits.tsx";
import { Link } from "./router.tsx";
import { short } from "./words.ts";

/** The piece somebody chose as their picture, for as long as it is theirs. Everybody else has their patch of cloth. */
export function Face({ address, size = 24 }: { address: string; size?: number }) {
  const { state } = useMarket();
  const picture = state.people.get(address as Address)?.picture;
  const piece = picture && state.piece(picture.collection, picture.id);
  return piece && piece.owner === address ? <Portrait state={state} piece={piece} size={size} /> : <Swatch address={address} size={size} />;
}

function Portrait({ state, piece, size }: { state: State; piece: Piece; size: number }) {
  const card = useCard(state, piece);
  return <span className="portrait" style={{ width: size, height: size }}><Art card={card} /></span>;
}

export const nameOf = (state: State, address: string) => state.people.get(address as Address)?.name || short(address);

export function Who({ address, me, size = 20 }: { address: string; me?: string; size?: number }) {
  const { state } = useMarket();
  return (
    <Link to={personPath(state, address)} className="who" title={getAddress(address)}>
      <Face address={address} size={size} />
      <span className="name">{address === me ? "You" : nameOf(state, address)}</span>
    </Link>
  );
}

/** Tells our own collections from others that only have the same name. */
export const House = () => <span className="house" role="img" aria-label="Made by Liwa itself" title="Made by Liwa itself"><Icon name="check" /></span>;
