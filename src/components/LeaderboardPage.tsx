import React from "react";
import { ArrowLeft, Trophy, Flame, CalendarClock, Award } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { usePoints, timeLeft, type BoardRow } from "../lib/points";
import WalletButton from "./WalletButton";
import ThemeToggle from "./ThemeToggle";
import Footer from "./Footer";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const fmt = (n: number) => n.toLocaleString("en-US");

function useClock(ms = 30_000) {
  const [, tick] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => { const id = setInterval(tick, ms); return () => clearInterval(id); }, [ms]);
}

function Rows({ rows, me }: { rows: BoardRow[]; me: string | null }) {
  return (
    <div className="lb-table" role="table">
      <div className="lb-row lb-head" role="row">
        <span>Rank</span><span>Wallet</span><span className="r">Bets</span><span className="r">Points</span>
      </div>
      {rows.map((r) => (
        <div key={r.wallet} className={`lb-row${me === r.wallet ? " me" : ""}${r.rank <= 3 ? ` top${r.rank}` : ""}`} role="row">
          <span className="lb-rank">#{r.rank}</span>
          <span className="lb-wallet mono">{short(r.wallet)}{me === r.wallet && <em> you</em>}</span>
          <span className="r mono">{fmt(r.bets)}</span>
          <span className="r mono lb-pts">{r.points ? `+${fmt(r.points)}` : "–"}</span>
        </div>
      ))}
    </div>
  );
}

export default function LeaderboardPage({ wallet, onBack, onEnter, onDocs }: {
  wallet: string | null; onBack: () => void; onEnter: () => void; onDocs: () => void;
}) {
  React.useEffect(() => { window.scrollTo(0, 0); }, []);
  useClock();
  const { board, profile, status } = usePoints(wallet);
  const { openConnectModal } = useConnectModal();
  const rules = board?.rules;

  return (
    <div className="app zone-mode">
      <div className="topbar">
        <div className="logo" style={{ cursor: "pointer" }} onClick={onBack}>
          <img className="brand-logo" src="/logo.png" alt="GiwaBets" width={36} height={36} style={{ borderRadius: 10, objectFit: "cover" }} />
          <div><h1>Giwa<b>Bets</b></h1></div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="top-right">
          <button className="practice-btn" onClick={onEnter}>Enter Zone</button>
          <WalletButton />
          <ThemeToggle />
        </div>
      </div>

      <div className="wrap lb-wrap">
        <button className="back-link" onClick={onBack}><ArrowLeft size={14} /> Back</button>
        <div className="lb-titlebar">
          <div>
            <h1 className="page-title"><Trophy size={26} style={{ verticalAlign: "-3px", marginRight: 8 }} />Leaderboard · Season 1</h1>
            <p className="page-sub">
              Most bets this week wins. Resets every Sunday 00:00 IST
              {board && <> · <b>{timeLeft(board.week.end)}</b> left</>}.
            </p>
          </div>
        </div>

        {status === "offline" && !board && (
          <div className="empty lb-card">The leaderboard service is starting up. It updates on its own once it's online.</div>
        )}
        {status === "loading" && !board && <div className="empty lb-card">Loading the leaderboard…</div>}

        {/* your points */}
        {board && (
          <section className="lb-card lb-me">
            {!wallet ? (
              <div className="lb-connect">
                <span>Connect your wallet to see your Season 1 points.</span>
                <button className="practice-btn" onClick={() => openConnectModal?.()}>Connect wallet</button>
              </div>
            ) : !profile ? (
              <div className="empty sm">Loading your points…</div>
            ) : profile.excluded ? (
              <div className="lb-connect"><span>This is the game's operator wallet, so it doesn't earn points. Play from your own wallet to climb the board.</span></div>
            ) : (
              <div className="lb-me-grid">
                <div className="lb-stat big">
                  <span className="k"><Award size={14} /> Your S1 points</span>
                  <b>{fmt(profile.points.total)}</b>
                  <span className="s">{fmt(profile.points.daily)} daily · {fmt(profile.points.weekly)} weekly</span>
                </div>
                <div className="lb-stat">
                  <span className="k"><Flame size={14} /> Today</span>
                  <b>{Math.min(profile.today.bets, profile.today.needed)}/{profile.today.needed} bets</b>
                  <div className="lb-bar"><span style={{ width: `${Math.min(100, (profile.today.bets / profile.today.needed) * 100)}%` }} /></div>
                  <span className="s">
                    {profile.today.earned ? `+${rules?.dailyPoints ?? 100} earned today ✓` : `${profile.today.needed - profile.today.bets} more for +${rules?.dailyPoints ?? 100}`}
                  </span>
                </div>
                <div className="lb-stat">
                  <span className="k"><CalendarClock size={14} /> This week</span>
                  <b>{fmt(profile.week.bets)} bets{profile.week.rank ? ` · #${profile.week.rank}` : ""}</b>
                  <span className="s">{profile.week.projected ? `On track for +${fmt(profile.week.projected)}` : "Top 100 earn points"}</span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* rewards */}
        {rules && (
          <section className="lb-tiers">
            {rules.tiers.map(([a, b, pts]) => (
              <div key={a} className="lb-tier"><span>{a === b ? `#${a}` : `#${a}–${b}`}</span><b>{fmt(pts)}</b></div>
            ))}
            <div className="lb-tier daily"><span>{rules.dailyBets} bets / day</span><b>+{rules.dailyPoints}</b></div>
          </section>
        )}

        {/* this week */}
        {board && (
          <section className="lb-card">
            <div className="side-head" style={{ marginBottom: 12 }}>This week · {fmt(board.players)} player{board.players === 1 ? "" : "s"}</div>
            {board.top.length === 0 ? (
              <div className="empty">No bets this week yet. Be the first: every bet counts, and 3 bets today also earn {rules?.dailyPoints ?? 100} points.</div>
            ) : (
              <Rows rows={board.top} me={wallet} />
            )}
            <div className="lb-foot">Only 0.01 ETH bets count. Points show what each rank earns if the week ended now. Ties go to whoever reached the count first.</div>
          </section>
        )}

        {board?.lastWeek && board.lastWeek.top.length > 0 && (
          <section className="lb-card">
            <div className="side-head" style={{ marginBottom: 12 }}>Last week's top 10</div>
            <Rows rows={board.lastWeek.top} me={wallet} />
          </section>
        )}

        <p className="lb-note">S1 points are planned to convert into the GIWA mainnet token at mainnet launch. <button className="lb-link" onClick={onDocs}>How points work</button></p>
      </div>

      <Footer onDocs={onDocs} />
    </div>
  );
}
