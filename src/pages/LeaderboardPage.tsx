import React from "react";
import * as m from "framer-motion/m";
import Jazzicon, { jsNumberForAddress } from "react-jazzicon";
import { timeLeft, useBoard } from "../lib/points";
import { useSession } from "../lib/session";
import { useTotals } from "../lib/coins";
import { GBP_PER_BET, fmt } from "../lib/payout";
import { count, num, shortAddr } from "../lib/markets";
import { useAt } from "../lib/clock";
import { Link } from "../lib/router";
import Tabs from "../ui/Tabs";
import Roll from "../ui/Roll";
import Roof from "../components/Roof";
import { Empty, Skel } from "../components/bits";

type Line = { rank: number; wallet: string; bets: number; wins?: number; gbp?: number };

export default function LeaderboardPage() {
  const { addr, purse, connect } = useSession();
  const { board, rank, status } = useBoard(addr);
  const limit = useTotals()?.pointBetsPerDay ?? 0;
  const [week, setWeek] = React.useState<"all" | "week">("all");
  const left = useAt(() => (board ? timeLeft(board.week.end) : ""));
  const rows: Line[] = !board ? [] : week === "all" ? board.top : board.weekTop;

  return (
    <main className="g-main g-top-roof g-lb" id="main">
      <Roof low show={{ kind: "text", text: `#${rank?.rank ?? 1}`, tone: rank?.rank ? "hot" : "lit" }} label={rank?.rank ? `You are number ${rank.rank}` : "Who is number 1?"} />
      <div className="g-wrap">
        <div className="g-page-head">
          <h1>{rank?.rank ? `You're number ${num(rank.rank)} of ${num(rank.players)}` : "Who is number 1?"}</h1>
          <p className="g-lead">Every guess earns {GBP_PER_BET} points, right or wrong. The most points win. Mystery Boxes in PvP hold more of them.</p>
        </div>

        {!board ? (
          status === "offline" ? <Empty title="The ranks can't be read right now">It loads by itself as soon as it's back. Your points are safe, they are on the chain.</Empty>
            : <div className="g-lb-grid"><div>{Array.from({ length: 6 }, (_, i) => <div key={i} className="g-results-skel"><Skel w={24} /><Skel w={150} /><Skel w="30%" /></div>)}</div></div>
        ) : (
          <div className="g-lb-grid">
            <section>
              <div className="g-lb-tabs">
                <Tabs label="Time" items={[{ id: "all", label: "All time" }, { id: "week", label: "This week" }]} value={week} onChange={setWeek} />
                {week === "week" && left && <span className="g-small g-muted">Starts over in {left}</span>}
              </div>
              {rows.length === 0
                ? <Empty title={week === "all" ? "Nobody has played yet, so number 1 is open" : "Nobody has played this week, so number 1 is open"} action={<Link className="g-btn" to="/">Play</Link>}>One guess puts you on this list.</Empty>
                : <Rows rows={rows} me={addr} />}
            </section>

            <aside className="g-stack">
              <section className="g-panel pts">
                <h2>Your points</h2>
                {!addr ? <><p className="g-muted">Connect your wallet to see your points and rank.</p><button className="g-btn wide" onClick={connect}>Connect wallet</button></>
                  : !purse ? <Skel w="100%" h={110} />
                  : (
                    <>
                      <p className="total"><Roll value={fmt(purse.gbp)} /> <span>points</span></p>
                      <dl className="g-lines">
                        <div><dt>Rank</dt><dd className="g-n">{rank?.rank ? `${num(rank.rank)} of ${num(rank.players)}` : "–"}</dd></div>
                        <div><dt>Guesses</dt><dd className="g-n">{num(purse.bets)}</dd></div>
                        <div><dt>This week</dt><dd className="g-n">{rank?.week.bets ? `${count(rank.week.bets, "guess")}, rank ${num(rank.week.rank ?? 0)}` : "–"}</dd></div>
                      </dl>
                      {purse.bets === 0 && <Link className="g-btn soft wide" to={purse.mintedAt ? "/" : "/mint"}>{purse.mintedAt ? "Play your first game" : "Get your free coins"}</Link>}
                    </>
                  )}
              </section>
              <section>
                <h2>What points will be for</h2>
                <p className="g-muted g-after-h">The plan is a GiwaBets NFT that wallets at the top of this list can get with their points, and that earns coins when it is staked. The design and the date aren't set yet.</p>
                <p className="g-small g-muted g-after-h">{limit > 0 ? `The first ${limit} guesses of a day earn points. ` : ""}Points can't be bought, sold or sent, and a tie goes to whoever got there first. <Link className="g-text-link" to="/docs#points">How points work</Link></p>
              </section>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}

function Rows({ rows, me }: { rows: Line[]; me: string | null }) {
  const all = rows[0].gbp != null;
  const max = Math.max(1, ...rows.map((r) => r.bets));
  return (
    <table className="g-table g-ranks">
      <thead><tr><th>Rank</th><th>Wallet</th><th className="r">Guesses</th>{all && <><th className="r">Right</th><th className="r">Points</th></>}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <m.tr key={r.wallet} layout="position" className={me === r.wallet ? "me" : ""} transition={{ duration: 0.3 }}>
            <td><b className={`g-n rk${r.rank <= 3 ? " top" : ""}`}>{r.rank}</b></td>
            <td><span className="w"><Jazzicon diameter={22} seed={jsNumberForAddress(r.wallet)} /><span className="g-n">{shortAddr(r.wallet)}{me === r.wallet && " (you)"}</span></span></td>
            <td className="r"><span className="bar"><i style={{ width: `${(r.bets / max) * 100}%` }} /></span><span className="g-n">{num(r.bets)}</span></td>
            {all && <><td className="r g-n">{num(r.wins ?? 0)}</td><td className="r"><b className="g-n">{num(r.gbp ?? 0)}</b></td></>}
          </m.tr>
        ))}
      </tbody>
    </table>
  );
}
