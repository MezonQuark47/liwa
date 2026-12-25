import { pathOf } from "../../market/paths.ts";
import { type Collection, liveListing, type Piece, type State } from "../../market/state.ts";
import { markedTrait, sortTraits } from "../../market/traits.ts";
import { offersFor } from "../../market/view.ts";
import { Price, useNow } from "../../ui/bits.tsx";
import { Link, usePlace } from "../../ui/router.tsx";
import { share } from "../../ui/words.ts";
import { traitQuery } from "./Browse.tsx";

/** What each trait costs, and how many pieces have it. */
export function Traits({ state, collection }: { state: State; collection: Collection }) {
  const now = useNow();
  const { go } = usePlace();
  const { groups } = sortTraits(state, collection);
  const offers = offersFor(state, collection.address, undefined, now).map((offer) => ({ offer, trait: offer.marks && markedTrait(state, collection, offer.marks) }));
  const home = pathOf(collection);

  const floor = (pieces: Piece[]) => pieces.reduce<bigint | undefined>((low, piece) => {
    const price = liveListing(state, piece, now)?.price;
    return price !== undefined && (low === undefined || price < low) ? price : low;
  }, undefined);

  return (
    <div className="trait-tables">
      {[...groups].map(([name, values]) => (
        <section key={name}>
          <table className="table traits-table">
            <thead><tr><th>{name}</th><th>Pieces</th><th className="number">Cheapest</th><th className="number">Best offer</th></tr></thead>
            <tbody>
              {[...values].sort((a, b) => a[1].length - b[1].length || a[0].localeCompare(b[0])).map(([value, pieces]) => {
                const low = floor(pieces);
                const best = offers.find(({ offer, trait }) => !offer.marks || (trait?.name === name && trait.value === value))?.offer;
                const to = `${home}?${traitQuery({ name, value })}`;
                return (
                  <tr key={value} onClick={() => go(to)}>
                    <td><Link to={to}><b>{value}</b></Link></td>
                    <td><span className="part" style={{ "--part": pieces.length / collection.pieces.size } as object}>{pieces.length} <small>{share(pieces.length, collection.pieces.size)}</small></span></td>
                    <td className="number">{low === undefined ? <span className="quiet">None</span> : <Price value={low} />}</td>
                    <td className="number">
                      {best && <Price value={best.amount} />}
                      <Link to={`${home}?${new URLSearchParams({ tab: "offers", for: name, is: value })}`} className="row-act" onClick={(event) => event.stopPropagation()}>Offer</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
