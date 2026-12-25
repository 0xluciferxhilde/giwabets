import { MARKETS, fmtLine, type Market } from "../lib/markets";
import { openSlots, phaseOf, useRounds } from "../lib/rounds";
import { clock, timeOf, useNow } from "../lib/clock";
import { Link, navigate } from "../lib/router";
import { setTarget } from "../lib/ui";
import { useSession } from "../lib/session";
import { PAYS } from "../lib/payout";
import Tick from "../ui/Tick";
import { Empty, Skel } from "../components/bits";

/** Every game against every open round, for people who play several at once. */
export default function RoundsPage() {
  const { slots, loaded, error, lastLockAt } = useRounds();
  const { bets } = useSession();
  const now = useNow();
  const open = openSlots(slots, now).slice(0, 5);
  const go = (m: Market, key: number, pick: string) => { setTarget({ mode: m.id, key, pick }); navigate(`/market/${m.slug}?round=${key}`); };
  return (
    <main className="g-main" id="main">
      <div className="g-wrap">
        <div className="g-page-head">
          <h1>All open rounds</h1>
          <p className="g-lead">Five rounds take guesses at the same time, and a new one opens every 3 minutes. One number decides all 8 games of a round. Tap an answer to go there.</p>
        </div>
        {!loaded ? (error ? <Empty title="Rounds can't be read right now">The GIWA network isn't answering. This page keeps trying by itself.</Empty> : <div aria-hidden="true">{MARKETS.map((m) => <div key={m.id} className="g-results-skel"><Skel w={150} /><Skel w="70%" h={42} /></div>)}</div>)
          : !open.length ? <Empty title="No rounds are open right now">New rounds normally open every 3 minutes. This page updates by itself.{lastLockAt != null && ` The last one closed ${new Date(lastLockAt).toLocaleString()}.`}</Empty>
          : (
            <div className="g-board-x" tabIndex={0} role="region" aria-label="Games and open rounds">
              <table className="g-board">
                <thead><tr><th>Game</th>{open.map((s) => <th key={s.key}><b className="g-n">{clock(s.lockAt - now)}</b><span className="g-n">number at {timeOf(s.settleAt)}</span></th>)}</tr></thead>
                <tbody>
                  {MARKETS.map((m) => (
                    <tr key={m.id}>
                      <th scope="row"><Link to={`/market/${m.slug}`}><b>{m.label}</b><span>{PAYS[m.id]}x</span></Link></th>
                      {open.map((s) => {
                        const r = s.games[m.id];
                        if (!r) return <td key={s.key} />;
                        if (bets.some((b) => b.mode === m.id && b.roundId === r.id)) return <td key={s.key}><span className="in"><Tick size={22} still />You're in</span></td>;
                        const can = phaseOf(r, now) === "open";
                        return (
                          <td key={s.key}>
                            {m.sides ? <div className="pair">{m.sides.map((x) => <button key={x.pick} disabled={!can} onClick={() => go(m, s.key, x.pick)} aria-label={`${x.label}, number at ${timeOf(s.settleAt)}`}>{x.label}</button>)}</div>
                              : <button disabled={!can} onClick={() => go(m, s.key, "")} aria-label={`${m.label}: pick, number at ${timeOf(s.settleAt)}`}>Pick</button>}
                            {r.line != null && <em className="g-n">limit {fmtLine(m.id, r.line)}</em>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </main>
  );
}
