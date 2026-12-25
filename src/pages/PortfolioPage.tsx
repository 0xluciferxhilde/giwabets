import React from "react";
import { useSession } from "../lib/session";
import { useBoard } from "../lib/points";
import { FREE_MINT } from "../lib/contracts";
import { MARKET, nameOf, num, showPick } from "../lib/markets";
import { PAYS, STAKE, fmt, fmtSigned } from "../lib/payout";
import { useTxs, blockOf, type Bet } from "../lib/bets";
import { clock, useNow, whenOf } from "../lib/clock";
import { openOverlay } from "../lib/ui";
import { Link } from "../lib/router";
import { EXPLORER_URL } from "../lib/config";
import Tabs from "../ui/Tabs";
import ProfitChart, { type ProfitPoint } from "../charts/ProfitChart";
import Roof, { narrow } from "../components/Roof";
import GameArt from "../components/GameArt";
import { Empty, Skel } from "../components/bits";

export default function PortfolioPage() {
  const { addr, purse, bets, history, connect } = useSession();
  const { rank } = useBoard(addr);
  const open = React.useMemo(() => bets.filter((b) => !b.settled).sort((a, b) => a.settleAt - b.settleAt || b.number - a.number), [bets]);
  const done = React.useMemo(() => bets.filter((b) => b.settled).sort((a, b) => b.settleAt - a.settleAt || b.number - a.number), [bets]);
  const [tab, setTab] = React.useState<"open" | "done">("open");
  const [n, setN] = React.useState(20);
  const chosen = React.useRef(false);
  React.useEffect(() => { if (!chosen.current && history.loaded) setTab(open.length || !done.length ? "open" : "done"); }, [history.loaded, open.length, done.length]);

  const points = React.useMemo<ProfitPoint[]>(() => {
    let net = 0;
    return [...done].reverse().map((b) => { const change = b.payout - STAKE; net += change; return { t: b.settleAt, net, change, label: `${nameOf(b.mode)}, ${showPick(b.mode, b.pick, b.target).toLowerCase()}` }; });
  }, [done]);

  const rows = tab === "open" ? open : done;
  const shown = React.useMemo(() => (tab === "open" ? open.slice(0, n) : []), [tab, open, n]);
  const txOf = useTxs(shown, addr);
  const coins = purse ? fmt(Math.floor(purse.gbets)) : null;
  const roof = <Roof low show={coins == null ? { kind: "past", past: [] } : { kind: "text", text: coins, short: narrow(purse!.gbets), tone: "lit" }} label={coins == null ? "Your coins show here" : `You have ${coins} coins`} />;

  if (!addr) return (
    <main className="g-main g-top-roof" id="main">{roof}<div className="g-wrap g-lone">
      <h1>My bets</h1>
      <p className="g-lead">Your coins and everything you've guessed show up here. There is no account to create: connect your wallet, that's all.</p>
      <div className="g-row"><button className="g-btn xl" onClick={connect}>Connect wallet</button><Link className="g-btn xl soft" to="/">Try a game first</Link></div>
    </div></main>
  );
  if (purse && !purse.mintedAt && purse.bets === 0) return (
    <main className="g-main g-top-roof" id="main">{roof}<div className="g-wrap g-lone">
      <h1>No coins yet</h1>
      <p className="g-lead">Every wallet gets {fmt(FREE_MINT)} coins for free, once. After that your guesses show up here.</p>
      <div className="g-row"><Link className="g-btn xl ac" to="/mint">Get {fmt(FREE_MINT)} free coins</Link><Link className="g-btn xl soft" to="/pvp#mine">My PvP rounds</Link></div>
    </div></main>
  );

  // everything that came in or went out since the mint; what is still riding on a guess counts as yours
  const net = purse ? purse.gbets + open.length * STAKE - FREE_MINT : 0;
  const over = purse ? purse.bets - open.length : 0;
  return (
    <main className="g-main g-top-roof" id="main">
      {roof}
      <div className="g-wrap">
        <div className="g-page-head">
          <h1>{coins == null ? <Skel w={260} /> : `You have ${coins} coins`}</h1>
          <p className="g-lead">
            {purse && history.loaded ? <>
              {over > 0 ? <>You were right <b className="g-n">{num(purse.wins)}</b> of <b className="g-n">{num(over)}</b> times. That makes <b className="g-n">{fmtSigned(net)}</b> {Math.abs(net) === 1 ? "coin" : "coins"} since you started. </> : "Your first result is on its way. "}
              <Link className="g-text-link" to="/leaderboard">{num(purse.gbp)} points{rank?.rank ? `, rank ${num(rank.rank)}` : ""}</Link>
            </> : <Skel w="70%" />}
          </p>
          {history.error && <p className="g-small g-muted">Some of this couldn't be read just now. Trying again.</p>}
        </div>

        <div className="g-lb-tabs">
          <Tabs label="Bets" items={[{ id: "open", label: "Waiting", count: open.length }, { id: "done", label: "Done", count: Math.max(done.length, (purse?.bets ?? 0) - open.length) }]} value={tab} onChange={(t) => { chosen.current = true; setTab(t); setN(20); }} />
          <Link className="g-text-link g-small" to="/pvp#mine">My PvP rounds</Link>
        </div>
        {rows.length === 0 ? (
          !history.loaded ? <div className="g-results-skel"><Skel w="100%" h={60} /></div>
            : tab === "open" ? <Empty title="Nothing is waiting" action={<Link className="g-btn" to="/">Play</Link>}>A guess stands here with a countdown until its number lands.</Empty>
            : <Empty title="No results yet">Once a number has landed, the result is listed here.</Empty>
        ) : <ul className="g-bets">{rows.slice(0, n).map((b) => <Row key={b.number} b={b} tx={txOf(b)} />)}</ul>}
        {rows.length > n && <button className="g-btn soft g-after" onClick={() => setN(n + 40)}>Show more</button>}

        {points.length > 1 && <section className="g-sec"><h2>Your coins over time</h2><div className="g-panel"><ProfitChart points={points} /></div></section>}
      </div>
    </main>
  );
}

function Row({ b, tx }: { b: Bet; tx?: string }) {
  const m = MARKET[b.mode], said = showPick(b.mode, b.pick, b.target);
  return (
    <li className={b.win ? "won" : ""}>
      <Link className="m" to={`/market/${m.slug}`}><span className="art"><GameArt art={b.mode} /></span><span><b>{m.label}</b><span>{b.settled ? whenOf(b.settleAt) : <OpenStatus b={b} />}</span></span></Link>
      <span className="p"><span className="lb">You said</span><b className="g-n">{said}</b></span>
      {b.settled ? (
        <>
          <span className="p"><span className="lb">It was</span><b className="g-n">{b.state === "settled" ? showPick(b.mode, b.result, b.target) : "–"}</b></span>
          <span className="v g-n">{b.state === "refunded" ? "Coin came back" : b.win ? `Won ${fmt(b.payout)} coins` : `Lost ${STAKE} coin`}</span>
          <span className="a">{b.state === "settled" && <button className="g-btn soft sm" onClick={() => openOverlay({ kind: "block", n: b.target, mode: b.mode, line: b.line })}>Check it</button>}</span>
        </>
      ) : (
        <>
          <span className="p"><span className="lb">If you're right</span><b className="g-n">{PAYS[b.mode]} coins</b></span>
          <span className="v g-n" />
          <span className="a"><a className="g-btn soft sm" href={tx ? `${EXPLORER_URL}/tx/${tx}` : `${EXPLORER_URL}/block/${blockOf(b)}`} target="_blank" rel="noreferrer">On the chain</a></span>
        </>
      )}
    </li>
  );
}

function OpenStatus({ b }: { b: Bet }) {
  const now = useNow();
  return <>{b.overdue ? "Late. It pays as soon as it's decided" : now < b.settleAt ? <>lands in <b className="g-n">{clock(b.settleAt - now)}</b></> : "any moment now"}</>;
}
