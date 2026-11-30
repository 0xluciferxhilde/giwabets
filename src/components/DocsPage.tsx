import React from "react";
import { ArrowLeft, Dice5, Clock, ShieldCheck, Trophy, Coins, Blocks, ExternalLink } from "lucide-react";
import { GAMES } from "../lib/contracts";
import { MODE_MAP, TX_LINE, GAS_LINE } from "../lib/modes";
import { EXPLORER_URL } from "../lib/config";
import ThemeToggle from "./ThemeToggle";
import Footer from "./Footer";

const HOW_BLOCK: Array<[string, string]> = [
  ["Coin Flip", "Is the block hash even or odd?"],
  ["Hi-Lo", "Is the last hex digit Low (0-7) or High (8-f)?"],
  ["Lucky Digit", "Guess the exact last hex digit (0-f)."],
  ["Number 0-99", "Guess hash mod 100 (0-99)."],
  ["Txn Over/Under", `More than ${TX_LINE} transactions in the block?`],
  ["Gas Over/Under", `Did gas used exceed ${GAS_LINE.toLocaleString()}?`],
  ["Closest (PvP)", "Guess hash mod 1000 (0-999) – nearest guess wins the pot."],
  ["Perfect Block", "Guess the exact block number that settles the round."],
];

const TIERS: Array<[string, string]> = [
  ["Rank 1", "10,000 pts"],
  ["Rank 2 – 5", "8,000 pts"],
  ["Rank 6 – 10", "5,000 pts"],
  ["Rank 11 – 50", "2,000 pts"],
  ["Rank 51 – 100", "1,000 pts"],
];

export default function DocsPage({ onBack }: { onBack: () => void }) {
  React.useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="app zone-mode">
      <div className="topbar">
        <div className="logo" style={{ cursor: "pointer" }} onClick={onBack}>
          <img className="brand-logo" src="/logo.png" alt="GiwaBets" width={36} height={36} style={{ borderRadius: 10, objectFit: "cover" }} />
          <div><h1>Giwa<b>Bets</b></h1></div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="top-right">
          <button className="practice-btn" onClick={onBack}>Enter App</button>
          <ThemeToggle />
        </div>
      </div>

      <div className="doc-wrap">
        <button className="back-link" onClick={onBack}><ArrowLeft size={14} /> Back</button>
        <h1 className="doc-title">How GiwaBets works</h1>
        <p className="doc-lead">
          GiwaBets is a provably-fair, fully on-chain betting game on the GIWA Sepolia testnet. You bet on
          properties of a <b>future GIWA block</b> before it is mined. When the block lands, every game settles
          from that one block and winners are paid ETH directly by the smart contracts – no custodian, no claim step.
        </p>

        <section className="doc-card">
          <h2><Clock size={18} /> How a round works</h2>
          <ul className="doc-list">
            <li><b>5 rounds run at once</b>, each starting about <b>3 minutes</b> apart, so there is always something open.</li>
            <li>A round <b>opens</b> and accepts bets. Every bet is a flat <b>0.01 ETH</b>, signed from your own wallet straight into the game contract.</li>
            <li>About <b>30 seconds before settle</b>, betting <b>locks</b> – no new bets.</li>
            <li>At settle, one confirmed GIWA block is chosen as the <b>shared target</b>. All 8 games resolve from that same block, so results are consistent and reproducible.</li>
            <li>Winners are paid <b>automatically, on-chain</b>, the moment the round settles.</li>
          </ul>
        </section>

        <section className="doc-card">
          <h2><Dice5 size={18} /> The 8 games</h2>
          <p className="doc-sub">Every game reads a simple, public fact from the same target block:</p>
          <div className="doc-table">
            {HOW_BLOCK.map(([name, q]) => (
              <div className="doc-row" key={name}>
                <span className="doc-row-k">{name}</span>
                <span className="doc-row-v">{q}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="doc-card">
          <h2><Coins size={18} /> Payouts</h2>
          <ul className="doc-list">
            <li>Most games are a <b>pool split</b>: the stakes of the losing side are shared among winners, proportional to each winner's stake, after a <b>1% fee</b>.</li>
            <li><b>Closest (PvP)</b>: the player whose guess is nearest to <code>hash mod 1000</code> takes the pot (split equally on a tie).</li>
            <li><b>Perfect Block</b>: guess the exact settling block number – winners share the pool (a rare, high-reward hit).</li>
            <li>If nobody wins a round, stakes are refunded (minus a small fee). No house takes the pot.</li>
            <li>All payouts are sent by the contract itself at settlement – <b>you never have to claim</b>.</li>
          </ul>
        </section>

        <section className="doc-card">
          <h2><ShieldCheck size={18} /> Provably fair</h2>
          <ul className="doc-list">
            <li>Results come from <code>blockhash()</code> of the target block, computed inside each contract. There is no RNG and no backend deciding outcomes.</li>
            <li>Every ended round has a <b>Verify</b> button that opens the exact block and the settlement transaction on the explorer.</li>
            <li>All 8 game contracts are <b>verified source</b> on the GIWA Sepolia explorer – anyone can read the code and re-run the math.</li>
          </ul>
          <a className="doc-btn" href={`${EXPLORER_URL}/`} target="_blank" rel="noreferrer">
            Open the block explorer <ExternalLink size={13} />
          </a>
        </section>

        <section className="doc-card doc-points">
          <h2><Trophy size={18} /> Points – Season 1</h2>
          <p className="doc-sub">
            Playing earns <b>Season 1 (S1) points</b>. Points are a running total tied to your wallet and are
            derived entirely from your on-chain bets, so they are fully verifiable.
          </p>

          <ul className="doc-list" style={{ marginBottom: 6 }}>
            <li>Season 1 started on <b>Sunday 29 November 2026, 00:00 IST</b>.</li>
            <li>Only bets of <b>0.01 ETH</b> (the game's stake) count. The game's own operator wallet doesn't earn points.</li>
            <li>Live standings and your points are on the <b>Leaderboard</b> page.</li>
          </ul>

          <h3>Daily</h3>
          <ul className="doc-list">
            <li>Place <b>3 bets in a day</b> → <b>+100 points</b>. The 3 bets can be in one round or spread across rounds and modes – any mix counts.</li>
          </ul>

          <h3>Weekly leaderboard – most bets</h3>
          <p className="doc-sub">Ranked by how many bets your wallet places during the week. Top 100 earn points:</p>
          <div className="doc-table">
            {TIERS.map(([k, v]) => (
              <div className="doc-row" key={k}>
                <span className="doc-row-k">{k}</span>
                <span className="doc-row-v" style={{ fontFamily: "var(--mono)", fontWeight: 800 }}>{v}</span>
              </div>
            ))}
          </div>
          <p className="doc-sub" style={{ marginTop: 10 }}>
            The week resets every <b>Sunday 00:00 IST</b>. Only the weekly bet count resets – your points total keeps
            adding up across weeks.
          </p>

          <div className="doc-highlight">
            <b>What are points for?</b> S1 points are planned to convert into the GIWA <b>mainnet token</b> when mainnet
            launches. The more you play now, the bigger your S1 balance. Conversion ratio and date will be announced
            closer to mainnet.
          </div>
        </section>

        <section className="doc-card">
          <h2><Blocks size={18} /> Verified contracts</h2>
          <p className="doc-sub">GIWA Sepolia · Chain ID 91342</p>
          <div className="doc-table">
            {GAMES.map((g) => (
              <div className="doc-row" key={g.mode}>
                <span className="doc-row-k">{MODE_MAP[g.mode]?.label || g.mode}</span>
                <a className="doc-row-v mono" href={`${EXPLORER_URL}/address/${g.address}#code`} target="_blank" rel="noreferrer" style={{ color: "#3b82f6", wordBreak: "break-all" }}>
                  {g.address}
                </a>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Footer onDocs={() => { /* already here */ }} />
    </div>
  );
}
