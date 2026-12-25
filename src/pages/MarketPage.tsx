import type { Market } from "../lib/markets";
import { useRoute } from "../lib/router";
import Play from "../components/Play";
import Details from "../components/Details";
import MoreGames from "../components/MoreGames";

export default function MarketPage({ market }: { market: Market }) {
  const { query } = useRoute();
  return (
    <main className="g-main g-game" id="main">
      <Play mode={market.id} asked={Number(query.get("round")) || null} />
      <Details mode={market.id} />
      <MoreGames not={market.id} />
    </main>
  );
}
