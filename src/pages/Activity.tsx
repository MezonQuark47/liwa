import { useEffect, useMemo } from "react";
import type { HappeningKind } from "../market/state.ts";
import { useMarket } from "../market/store.ts";
import { DAY, onShow } from "../market/view.ts";
import { Price, useNow } from "../ui/bits.tsx";
import { Choice } from "../ui/fields.tsx";
import { History } from "../ui/History.tsx";
import { useQuery } from "../ui/router.tsx";
import { many } from "../ui/words.ts";
import { Waiting } from "./Waiting.tsx";

export const GROUPS: Record<string, HappeningKind[]> = {
  sales: ["sale"],
  listings: ["list", "unlist"],
  bids: ["bid", "auction", "cancel"],
  offers: ["offer", "withdraw"],
  mints: ["mint", "create"],
  sent: ["transfer"],
};

export function KindChoice() {
  const [query, change] = useQuery();
  return (
    <Choice
      label="What to show" value={query.get("kind") ?? "all"} onChange={(value) => change({ kind: value === "all" ? undefined : value })}
      options={[["all", "All"], ["sales", "Sales"], ["listings", "Listings"], ["bids", "Auctions"], ["offers", "Offers"], ["mints", "New"], ["sent", "Sent"]]}
    />
  );
}

export function ActivityPage() {
  const { state, phase, version } = useMarket();
  const now = useNow();
  const [query] = useQuery();
  const show = query.get("kind") ?? "all";

  useEffect(() => {
    document.title = "Activity, Liwa";
  }, []);

  const news = useMemo(() => {
    const kinds = GROUPS[show];
    const shown = new Set(onShow(state).map((c) => c.address));
    return state.happenings.filter((h) => shown.has(h.collection) && (kinds ? kinds.includes(h.kind) : h.kind !== "unlist" && h.kind !== "withdraw")).reverse();
  }, [state, version, show]);
  const today = useMemo(() => onShow(state).flatMap((c) => c.sales.filter((s) => s.time > now - DAY)), [state, version, now]);

  if (phase === "loading") return <Waiting />;
  return (
    <div className="activity page">
      <header className="page-head">
        <h1>What is happening</h1>
        <p>{many(today.length, "sale")} in the last 24 hours, for <Price value={today.reduce((sum, s) => sum + s.price, 0n)} /></p>
      </header>
      <div className="tools">
        <KindChoice />
        <p className="live"><span /> Live from the chain</p>
      </div>
      <History key={show} state={state} happenings={news} withPiece />
    </div>
  );
}
