import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { deployment } from "../chain/config.ts";
import { weave } from "../market/actions.ts";
import { useCard } from "../market/cards.ts";
import { piecePath } from "../market/paths.ts";
import type { Piece, State } from "../market/state.ts";
import { peek, useMarket } from "../market/store.ts";
import { Button, useNow } from "../ui/bits.tsx";
import { panel } from "../ui/panels.ts";
import { PieceCard } from "../ui/PieceCard.tsx";
import { Link } from "../ui/router.tsx";
import { ago } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

const ALL = 1000;
const EACH = 3;

export function Weave() {
  const { state, phase, version } = useMarket();
  const { address } = useWallet();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string>();
  const pieces = useMemo(() => [...(state.collections.get(deployment.sadu)?.pieces.values() ?? [])].sort((a, b) => Number(b.id) - Number(a.id)), [state, version]);

  useEffect(() => {
    document.title = "Weave a Sadu, Liwa";
  }, []);

  if (phase === "loading") return <Waiting />;
  // One gets to weave three. What was sold since still counts, and only the first owner of each is known here.
  const mine = state.happenings.filter((h) => h.kind === "mint" && h.collection === deployment.sadu && h.who === address).length;
  const show = pieces.find((p) => p.key === fresh) ?? pieces[0];

  const start = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    if (await weave()) {
      const last = peek().happenings.findLast((h) => h.kind === "mint" && h.collection === deployment.sadu && h.who === address);
      if (last) setFresh(`${last.collection}/${last.id}`);
    }
    setBusy(false);
  };

  return (
    <div className="weave page">
      <div className="weave-top">
        <div className="weave-words">
          <h1>Weave a Sadu</h1>
          <p className="lead">Bedouin women wove tents, saddle bags and cushions on a loom that lay on the sand. This contract weaves in their manner. It draws every thread itself, and no two cloths come out the same.</p>
          <Button look="main" busy={busy} disabled={mine >= EACH || pieces.length >= ALL} onClick={start}>
            {!address ? "Connect a wallet to weave" : mine >= EACH ? "You have woven your three" : pieces.length >= ALL ? "All one thousand are woven" : "Weave one, it is free"}
          </Button>
          <div className="woven">
            <span style={{ "--part": pieces.length / ALL } as CSSProperties} />
            <p><b>{pieces.length}</b> of {ALL} woven{address && mine > 0 && `, ${mine} by you`}</p>
          </div>
        </div>
        {show && <Loom key={show.key} state={state} piece={show} busy={busy} now={now} mine={show.key === fresh} />}
      </div>
      {pieces.length > 1 && (
        <section>
          <header className="section-head"><h2>Straight from the loom</h2><Link to="/c/sadu">All of them</Link></header>
          <div className="grid medium">
            {pieces.slice(show ? 1 : 0, 9).map((piece) => <PieceCard key={piece.key} state={state} piece={piece} now={now} spot="loom" hideSet />)}
          </div>
        </section>
      )}
    </div>
  );
}

/** Shows a cloth thread by thread, from the first row to the last. */
export function Loom({ state, piece, busy, now, mine }: { state: State; piece: Piece; busy?: boolean; now: number; mine?: boolean }) {
  const card = useCard(state, piece);
  return (
    <figure className={`loom ${busy ? "busy" : ""} ${card.large ? "ready" : ""}`} style={{ "--own": card.color } as CSSProperties}>
      <div className="warp">
        {card.large && <img src={card.large} alt={card.name} />}
        <i aria-hidden />
      </div>
      <figcaption>
        <Link to={piecePath(state, piece)}>{card.name}</Link>
        <span>{busy ? "Setting up the loom" : mine ? "It is yours" : `Woven ${ago(piece.minted, now)}`}</span>
      </figcaption>
    </figure>
  );
}
