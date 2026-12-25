import type { Address } from "viem";
import { useWallet } from "../../chain/wallet.ts";
import { useCard } from "../../market/cards.ts";
import { slugOf } from "../../market/paths.ts";
import { personPath } from "../../market/people.ts";
import type { Collection, Piece, State } from "../../market/state.ts";
import { Art, useNow } from "../../ui/bits.tsx";
import { useMore } from "../../ui/Grid.tsx";
import { Who } from "../../ui/people.tsx";
import { Link } from "../../ui/router.tsx";
import { ago, many, share } from "../../ui/words.ts";

const SHOWN = 6;

export function Owners({ state, collection }: { state: State; collection: Collection }) {
  const me = useWallet().address;
  const now = useNow();
  const holders = new Map<Address, Piece[]>();
  for (const piece of collection.pieces.values()) holders.set(piece.owner, [...(holders.get(piece.owner) ?? []), piece]);
  const owners = [...holders].sort((a, b) => b[1].length - a[1].length);
  const [shown, mark] = useMore(owners.length);
  const total = collection.pieces.size;

  return (
    <div className="owners">
      <p className="lead">{many(owners.length, "person holds", "people hold")} {many(total, collection.edition ? "copy" : "piece", collection.edition ? "copies" : undefined)}{owners.length > 1 && `. The largest share is ${share(owners[0]![1].length, total)}`}.</p>
      <table className="table">
        <thead><tr><th>Owner</th><th>Pieces</th>{!collection.edition && <th>Some of them</th>}<th className="number">Last one came</th></tr></thead>
        <tbody>
          {owners.slice(0, shown).map(([owner, pieces]) => (
            <tr key={owner}>
              <td><Who address={owner} me={me} size={34} /></td>
              <td><span className="part" style={{ "--part": pieces.length / total } as object}>{pieces.length} <small>{share(pieces.length, total)}</small></span></td>
              {!collection.edition && (
                <td>
                  <Link to={`${personPath(state, owner)}?set=${slugOf(collection)}`} className="fan" aria-label={`All ${pieces.length}`}>
                    {pieces.slice(0, SHOWN).map((piece) => <Thumb key={piece.key} state={state} piece={piece} />)}
                    {pieces.length > SHOWN && <small>and {pieces.length - SHOWN} more</small>}
                  </Link>
                </td>
              )}
              <td className="number"><small>{ago(Math.max(...pieces.map((p) => p.moved)), now)}</small></td>
            </tr>
          ))}
        </tbody>
      </table>
      {mark}
    </div>
  );
}

const Thumb = ({ state, piece }: { state: State; piece: Piece }) => <Art card={useCard(state, piece)} />;
