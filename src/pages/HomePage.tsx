import React from "react";
import { FREE_MINT } from "../lib/contracts";
import { GBP_PER_BET, STAKE, fmt } from "../lib/payout";
import { useRounds } from "../lib/rounds";
import { openOverlay } from "../lib/ui";
import { Link } from "../lib/router";
import Play from "../components/Play";
import MoreGames from "../components/MoreGames";
import PvpNudge from "../components/pvp/Nudge";

/** The front page is the easiest game, ready to play, and the way to the others. */
export default function HomePage() {
  return (
    <main className="g-main g-game" id="main">
      <Play mode="coinflip" />
      <div className="g-wrap"><PvpNudge /></div>
      <MoreGames not="coinflip" />
      <How />
    </main>
  );
}

function How() {
  const { slots } = useRounds();
  const last = React.useMemo(() => [...slots].reverse().find((s) => s.games.coinflip?.block)?.games.coinflip?.block ?? null, [slots]);
  return (
    <section className="g-wrap g-how">
      <h2>How it works</h2>
      <ol>
        <li><h3>Get free coins</h3><p>Every wallet gets {fmt(FREE_MINT)} once. They cost nothing and can't be bought, so there is no real money to lose.</p></li>
        <li><h3>Guess</h3><p>A guess costs {STAKE} coin. If you're right, you get more back. Either way you earn {GBP_PER_BET} points.</p></li>
        <li><h3>See the number</h3><p>It comes from a block of the GIWA blockchain, not from us. What you win arrives in your wallet by itself.</p></li>
      </ol>
      <p className="g-row">
        <Link className="g-btn soft" to="/docs">All the details</Link>
        {last != null && <button className="g-btn soft" onClick={() => openOverlay({ kind: "block", n: last, mode: "coinflip" })}>Check the last number yourself</button>}
      </p>
    </section>
  );
}
