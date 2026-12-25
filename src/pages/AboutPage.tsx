import React from "react";
import { PVP, PVP_READY } from "../lib/contracts";
import { BONANZA_ODDS, BOXES_A_DAY, BOX_ROUNDS, DRAW_DELAY, FEE_PERCENT, RARITIES, backIf, eth, usePvp, type PvpRound } from "../lib/pvp";
import { EXPLORER_URL } from "../lib/config";
import { num } from "../lib/markets";
import { useSession } from "../lib/session";
import { Link } from "../lib/router";
import DocFrame from "../components/DocFrame";
import { TILE } from "../components/GameIcon";
import { NumberTile, RoundDialog } from "../components/pvp/Lists";

const TOC = [["round", "A round"], ["pay", "Who wins what"], ["try", "Try it"], ["fee", "The 5%"], ["drand", "The number"], ["bonanza", "Bonanza rounds"], ["box", "Mystery Box"], ["trust", "What is enforced"]] as const;

/** How PvP works. Everything that can change is read from the contract. */
export default function AboutPage() {
  const state = usePvp();
  const { addr } = useSession();
  const [one, setOne] = React.useState<PvpRound | null>(null);
  const { matched, keepPercent: keep, roundSeconds: secs } = state;
  const latest = state.rounds.find((r) => r.state === "drawn") ?? null;
  const house = (FEE_PERCENT * keep) / 100, pot = FEE_PERCENT - house;
  return (
    <DocFrame path="/about" toc={TOC} className="g-about">
      <h1>How PvP works</h1>
      <p className="g-lead">There are 30 tiles. Players put test ETH on them, a public random number picks one, and the players on that tile win ETH from all the others. The contract holds the ETH and pays it out.</p>
      <p><Link className="g-btn" to="/pvp">Open the ring</Link></p>

      <h2 id="round">A round, start to finish</h2>
      <ol className="g-flow">
        <li><Step n={1} /><h3>You bet</h3><p>Put the same amount on any of the 30 tiles, from {eth(state.minBet)} ETH each. You can add more until the round closes.</p></li>
        <li><Step n={2} /><h3>Somebody joins</h3><p>With two players in, the round runs for {secs} seconds. While you're alone it waits, and you can take your ETH back.</p></li>
        <li><Step n={3} /><h3>drand draws</h3><p>Its number comes {DRAW_DELAY} to {DRAW_DELAY + 3} seconds after the round has closed. Nobody can know it before.</p></li>
        <li><Step n={4} /><h3>The contract pays</h3><p>Everybody's ETH goes out in the transaction that draws the round. There is nothing to claim.</p></li>
      </ol>

      <h2 id="pay">Who wins what</h2>
      <p>The players on the drawn tile get their own bet back, and share what their tile wins in proportion to what each of them put on it.</p>
      {matched
        ? <p>A tile wins from every other tile <b>at most as much as it has on it itself</b>. What is more than that goes back to the players who put it there. It's like going all in at poker: a bet of 0.001 ETH can't take somebody's 1 ETH.</p>
        : <p>The tile takes everything that is on all the other tiles, however much it has on it itself.</p>}
      <p><b>If nobody is on the drawn tile, everybody gets everything back.</b> There is no fee then.</p>
      <Example matched={matched} />
      <dl className="g-formula">
        <div><dt>Won</dt><dd>{matched ? "from every other tile: what it holds, or what yours holds if that is less" : "everything on the other tiles"}</dd></div>
        <div><dt>Fee</dt><dd>won × {FEE_PERCENT}%</dd></div>
        <div><dt>You get</dt><dd>your bet + (won − fee) × your bet ÷ all bets on your tile</dd></div>
      </dl>

      <h2 id="try">Try it</h2>
      <Calculator matched={matched} />

      <h2 id="fee">The {FEE_PERCENT}%, and where it goes</h2>
      <p>{FEE_PERCENT}% of what a tile wins from others stays in the contract. A bet that comes back costs nothing, whether it was more than the winning tile could match or nobody was on the tile.</p>
      <figure className="g-cut" aria-label={`Of 1 ETH that is won, ${1 - FEE_PERCENT / 100} ETH goes to the winners, ${pot / 100} to the Bonanza pot and ${house / 100} to GiwaBets`}>
        <div><i style={{ flexGrow: 95 }} className="win" /><i style={{ flexGrow: pot }} className="rank" /><i style={{ flexGrow: house }} className="ink" /></div>
        <figcaption>
          <span><i className="key win" />Winners <b className="g-n">{100 - FEE_PERCENT}%</b></span>
          <span><i className="key rank" />Bonanza pot, back to players <b className="g-n">{pot}%</b></span>
          <span><i className="key ink" />GiwaBets <b className="g-n">{house}%</b></span>
        </figcaption>
      </figure>
      <p>{matched
        ? "Every tile is equally likely, and because tiles only win what they can match, one tile or thirty, a big bet or a small one, no way of playing has an edge over another. The fee is all it costs."
        : "Every tile is equally likely. Because a tile takes everything, a small bet on a tile nobody else has is worth more than a big one."}</p>

      <h2 id="drand">Where the number comes from</h2>
      <p><a className="g-text-link" href="https://drand.love" target="_blank" rel="noreferrer">drand</a> is a public source of random numbers, run together by independent organisations such as Cloudflare and EPFL. It publishes one every 3 seconds. Each is signed by enough of them that no single one can know it early, choose it or hold it back.</p>
      <ol className="g-steps">
        <li>When a round starts to run, the contract fixes which drand number will decide it: the first one that comes at least {DRAW_DELAY} seconds after the round closes. It doesn't exist yet.</li>
        <li>Once it is published, our server hands it to the contract. Anybody could: the contract checks drand's signature itself and refuses anything else.</li>
        <li>The number divided by 30 leaves 0 to 29. Plus 1, that is the tile.</li>
      </ol>
      {latest ? (
        <div className="g-callout g-latest">
          <NumberTile round={latest} size={72} />
          <div><b>Round {latest.id} came to tile {latest.tile}</b><p>It was decided by drand round {num(latest.drand)}. Your browser can ask drand for it and do the division again.</p></div>
          <button className="g-btn soft" onClick={() => setOne(latest)}>Check it</button>
        </div>
      ) : <p>Every finished round on the <Link className="g-text-link" to="/pvp">PvP page</Link> opens to a check that does this in your browser.</p>}

      <h2 id="bonanza">Bonanza rounds</h2>
      <p>1 in {BONANZA_ODDS} winning rounds is a Bonanza. It adds the Bonanza pot to what the tile has won, up to doubling it. Whether a round is one is decided by the same random number, so nobody knows before it is drawn.</p>
      <p>{state.loaded && PVP_READY ? <>The pot holds <b className="g-n">{eth(state.bonanzaPot)} ETH</b> right now. </> : ""}It fills with part of the {FEE_PERCENT}%, and whatever a Bonanza doesn't need stays in it for the next one.</p>

      <h2 id="box">Mystery Box</h2>
      <p>Every {BOX_ROUNDS} rounds you play earn a Mystery Box, win or lose. Only rounds with at least two players count, and one round counts once, however many bets you place in it. You open boxes on the <Link className="g-text-link" to="/pvp">PvP page</Link>, up to {BOXES_A_DAY} on a day. A new day starts at 00:00 UTC.</p>
      <p>There are points in it, which decide your <Link className="g-text-link" to="/leaderboard">rank</Link>. They go straight to your wallet.</p>
      <table className="g-table g-pays">
        <thead><tr><th>Box</th><th>Chance</th><th className="r">What is in it</th></tr></thead>
        <tbody>{RARITIES.map((r) => <tr key={r.name}><td>{r.name}</td><td className="g-n">{r.chance}%</td><td className="r g-n">{r.low} to {r.high} points</td></tr>)}</tbody>
      </table>
      <p>What a box holds is settled by the random number of the round that earned it, so it doesn't matter when you open it.</p>

      <h2 id="trust">What is enforced, and what you trust us with</h2>
      <h3>Enforced by the contract</h3>
      <ul className="dots">
        <li>No bets after a round closes. A bet that arrives too late is refused, and the ETH never leaves your wallet.</li>
        <li>The drand number is fixed before it exists, its signature is checked, and the tile and all payouts are worked out from it.</li>
        <li>While you are alone in a round, you can take everything back.</li>
        <li>A round that isn't drawn within two hours can only be sent back. Anyone can do that, and every bet returns in full.</li>
        <li>The ETH in rounds and in the Bonanza pot can only go to players.</li>
      </ul>
      <h3>Done by our server</h3>
      <ul className="dots"><li>It hands in drand's number. If it ever doesn't, any player can do it on the PvP page, under "Your rounds".</li></ul>
      <h3>One limit</h3>
      <ul className="dots"><li>GIWA's blocks run a second or two behind real time. That is why drand's number comes at least {DRAW_DELAY} seconds after a round closes. If GIWA itself stood still during a round and caught up later, the number could be out before bets close.</li></ul>
      <h3>What we could change</h3>
      <ul className="dots"><li>The wallet that owns the contract can take the fees, stop new bets, and change the length of a round, the smallest bet, how the {FEE_PERCENT}% is divided and the matching rule. A new smallest bet counts at once, everything else only for rounds that start later. It can't touch a round that is running, a bet or a payout.</li></ul>
      {PVP_READY && <p>The contract is on GIWA Sepolia, chain ID 91342: <a className="g-text-link g-address" href={`${EXPLORER_URL}/address/${PVP}?tab=contract`} target="_blank" rel="noreferrer">{PVP}</a></p>}
      <p>PvP is played with test ETH, which is free and has no value. <Link className="g-text-link" to="/mint#eth">Where to get some</Link></p>
      {one && <RoundDialog round={one} addr={addr} onClose={() => setOne(null)} />}
    </DocFrame>
  );
}

/** A step of a round, numbered on a roof tile. */
const Step = ({ n }: { n: number }) => <span className="st" aria-hidden="true"><svg viewBox="0 1 88 64"><path d={TILE} /></svg><b className="g-n">{n}</b></span>;

/** 1 ETH against 0.1 ETH: the case that shows the rule best. */
function Example({ matched }: { matched: boolean }) {
  const onTile = Array<number>(30).fill(0), a = [...onTile], b = [...onTile];
  onTile[4] = a[4] = 1e9;
  onTile[9] = b[9] = 1e8;
  const row = (label: React.ReactNode, tile: number) => <tr><td>{label}</td><td className="r g-n">{eth(backIf(onTile, a, tile, matched))} ETH</td><td className="r g-n">{eth(backIf(onTile, b, tile, matched))} ETH</td></tr>;
  return (
    <div className="g-scroll-x">
      <table className="g-table g-ex">
        <thead><tr><th>Drawn</th><th className="r">Anna, 1 ETH on tile 5, gets</th><th className="r">Ben, 0.1 ETH on tile 10, gets</th></tr></thead>
        <tbody>{row("Tile 5", 5)}{row("Tile 10", 10)}{row("Any other tile", 17)}</tbody>
      </table>
    </div>
  );
}

const STAKES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5];

/** Three sliders and what comes back in each of the three ways a round can end. */
function Calculator({ matched }: { matched: boolean }) {
  const [mine, setMine] = React.useState(6), [theirs, setTheirs] = React.useState(6), [others, setOthers] = React.useState(4);
  const you = STAKES[mine] * 1e9, each = STAKES[theirs] * 1e9;
  const onTile = Array.from({ length: 30 }, (_, i) => (i === 0 ? you : i <= others ? each : 0)), staked = onTile.map((x, i) => (i ? 0 : x));
  const win = backIf(onTile, staked, 1, matched), lose = backIf(onTile, staked, 2, matched);
  return (
    <div className="g-calc">
      <div className="in">
        <Range label="You put on your tile" value={`${eth(you)} ETH`} max={STAKES.length - 1} at={mine} onChange={setMine} />
        <Range label="On each tile of the others" value={`${eth(each)} ETH`} max={STAKES.length - 1} at={theirs} onChange={setTheirs} />
        <Range label="Tiles the others are on" value={String(others)} min={1} max={29} at={others} onChange={setOthers} />
      </div>
      <dl className="out" aria-live="polite">
        <div className="hit"><dt>Your tile is drawn<em>1 in 30</em></dt><dd><b className="g-n">{eth(win)} ETH</b><span className="g-n">{(win / you).toFixed(2)} × your bet</span></dd></div>
        <div><dt>A tile of the others<em>{others} in 30</em></dt><dd><b className="g-n">{eth(lose)} ETH</b><span>{lose === 0 ? "your bet is gone" : lose === you ? "all of it back" : "comes back"}</span></dd></div>
        <div><dt>An empty tile<em>{29 - others} in 30</em></dt><dd><b className="g-n">{others === 29 ? "–" : `${eth(you)} ETH`}</b><span>{others === 29 ? "there is none" : "all of it back"}</span></dd></div>
      </dl>
    </div>
  );
}

function Range({ label, value, min = 0, max, at, onChange }: { label: string; value: string; min?: number; max: number; at: number; onChange: (n: number) => void }) {
  return (
    <label className="g-range">
      <span>{label}<b className="g-n">{value}</b></span>
      <input type="range" min={min} max={max} step={1} value={at} aria-valuetext={value} onChange={(e) => onChange(Number(e.target.value))} style={{ "--at": `${((at - min) / (max - min)) * 100}%` } as React.CSSProperties} />
    </label>
  );
}
