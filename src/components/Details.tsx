import React from "react";
import * as m from "framer-motion/m";
import { ChevronDown } from "lucide-react";
import { HASH, MARKET, count, num, pickOf, rolledIn, withLine, type Market } from "../lib/markets";
import { rolled, showPick, type ModeId } from "../lib/modes";
import { betsOn, nextSlot, openSlots, pastRounds, phaseOf, useRounds, type GameRound } from "../lib/rounds";
import { useRoundBets } from "../lib/bets";
import { chainNow, clock, timeOf, useAt, useNow, whenOf } from "../lib/clock";
import { useBlocks, wantTxHistory } from "../lib/blocks";
import { Link } from "../lib/router";
import { openOverlay, setTarget, useMedia, useTarget } from "../lib/ui";
import { useSession } from "../lib/session";
import { GBP_PER_BET, PAYS, fmt } from "../lib/payout";
import { EXPLORER_URL } from "../lib/config";
import { GAMES } from "../lib/contracts";
import Tabs from "../ui/Tabs";
import ShareChart from "../charts/ShareChart";
import SpreadChart from "../charts/SpreadChart";
import DelayChart from "../charts/DelayChart";
import { useWidth } from "../charts/common";
import LiveChart, { Legend, Readout } from "./LiveChart";
import BetList from "./BetList";
import { Empty, ResultTile, Skel } from "./bits";

type Tab = "chart" | "past" | "bets" | "rules";
type View = "blocks" | "share" | "spread" | "table";

/** Everything somebody might want to look up about a game. Closed until it is asked for, so that it never stands in the way. */
export default function Details({ mode }: { mode: ModeId }) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  return (
    <section className="g-wrap g-details">
      <button className="g-btn soft" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>Chart, past rounds and proof<ChevronDown size={18} className={open ? "up" : ""} /></button>
      <div id={id}>{open && <Inside mode={mode} />}</div>
    </section>
  );
}

function Inside({ mode }: { mode: ModeId }) {
  const base = MARKET[mode];
  const { slots, loaded } = useRounds();
  const target = useTarget();
  const phone = useMedia("(max-width: 720px)");
  const auto = useAt((now) => nextSlot(slots, now)?.key ?? null);
  const t = target?.mode === mode ? target : { mode, key: null, pick: "" };
  const slot = slots.find((s) => s.key === t.key) ?? slots.find((s) => s.key === auto) ?? null;
  const round = slot?.games[mode] ?? null;
  const market = withLine(base, round?.line);
  const phase = useAt((now) => (round ? phaseOf(round, now) : null));
  const [tab, setTab] = React.useState<Tab>("chart");
  const [view, setView] = React.useState<View>("blocks");
  const roundBets = useRoundBets(round?.id ?? null);
  const here = React.useMemo(() => roundBets?.filter((b) => b.mode === mode) ?? null, [roundBets, mode]);
  const height = phone ? 240 : 320;
  const views: Array<{ id: View; label: string }> =
    market.chart === "offset" ? [{ id: "blocks", label: "Past numbers" }, { id: "table", label: "Table" }]
    : market.sides ? [{ id: "blocks", label: "Block by block" }, { id: "share", label: "How often" }, { id: "table", label: "Table" }]
    : [{ id: "blocks", label: "Block by block" }, { id: "spread", label: "How often" }, { id: "table", label: "Table" }];
  return (
    <div className="g-inside">
      <Rounds market={market} current={slot?.key ?? null} onPick={(key) => setTarget({ ...t, key: key === auto ? null : key })} />
      <Tabs label={`About ${market.label}`} items={[{ id: "chart", label: "Chart" }, { id: "past", label: "Past rounds" }, { id: "bets", label: "Guesses in this round", count: round?.bets || undefined }, { id: "rules", label: "How it's decided" }]} value={tab} onChange={setTab} />
      {tab === "chart" && (
        <section className="g-panel" aria-label="Chart">
          <div className="g-panel-head"><Tabs kind="pill" label="View" items={views} value={view} onChange={setView} /><Legend mode={mode} round={round} /></div>
          {view === "blocks" && market.chart !== "offset" && <><div className="g-stage-q"><Readout mode={mode} round={round} /></div><LiveChart mode={mode} round={round} pick={t.pick} height={height} /></>}
          {view === "blocks" && market.chart === "offset" && <PastDelays market={market} height={height} />}
          {view === "share" && <><p className="g-panel-note">How many of the last 60 blocks were {market.sides![0].label.toLowerCase()}, and how many {market.sides![1].label.toLowerCase()}.</p><ShareChart market={market} line={round?.line} height={height} /></>}
          {view === "spread" && <><p className="g-panel-note">How often each {mode === "digit" ? "number" : "range"} came up in the blocks read so far.</p><SpreadChart market={market} pick={t.pick} height={height} /></>}
          {view === "table" && <BlockTable market={market} line={round?.line ?? null} height={height} />}
        </section>
      )}
      {tab === "past" && <Past market={market} />}
      {tab === "bets" && <>
        {market.sides && round && round.bets > 0 && <Split market={market} round={round} />}
        {round ? <BetList bets={here} limit={60} game={false} empty={<Empty title="Nobody has guessed in this round yet">{phase === "open" ? `You can be the first. A right guess brings ${PAYS[mode]} coins, also when nobody else plays.` : "This round went by without a guess."}</Empty>} />
          : loaded ? <Empty title="No round is open right now">New rounds normally open every 3 minutes. This page updates by itself.</Empty> : <Skel w="100%" h={80} />}
      </>}
      {tab === "rules" && <Rules market={market} />}
    </div>
  );
}

/** Past results, then the rounds that can still take a bet, on one line of time. */
function Rounds({ market, current, onPick }: { market: Market; current: number | null; onPick: (key: number) => void }) {
  const now = useNow();
  const { slots, loaded } = useRounds();
  const { bets } = useSession();
  const [box, width] = useWidth<HTMLDivElement>();
  const live = openSlots(slots, now);
  const closed = slots.filter((s) => now >= s.lockAt && now < s.settleAt);
  // as many past results as fit next to the open rounds; phones scroll instead
  const room = width < 700 ? 10 : Math.max(3, Math.floor((width - (live.length + closed.length) * 80) / 66));
  const over = pastRounds(slots, market.id, now).slice(0, Math.min(14, room)).reverse();
  React.useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[data-now]");
    if (el && box.current) box.current.scrollLeft = el.offsetLeft - box.current.clientWidth * 0.42;
  }, [loaded]);
  return (
    <div className="g-line-rounds" ref={box} role="group" aria-label="Past numbers and open rounds">
      {!loaded && Array.from({ length: 9 }, (_, i) => <Skel key={i} w={64} h={52} />)}
      {over.map((r) => (
        <button key={r.id} className="past" disabled={!r.block} onClick={() => r.block && openOverlay({ kind: "block", n: r.block, mode: market.id })}>
          <ResultTile r={r} slot={slots.find((s) => s.id === r.id)} big /><span className="g-n">{timeOf(r.settleAt)}</span>
        </button>
      ))}
      {closed.map((s) => <span key={s.key} className="shut" data-now=""><b className="g-n">{clock(s.settleAt - now)}</b><span>closed</span></span>)}
      {live.map((s, i) => {
        const r = s.games[market.id];
        const mine = r && bets.some((b) => b.mode === market.id && b.roundId === r.id);
        return (
          <button key={s.key} className="live" aria-pressed={s.key === current} onClick={() => onPick(s.key)} {...(i === 0 && !closed.length ? { "data-now": "" } : {})}>
            {s.key === current && <m.i layoutId="mk-round" className="ink" transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }} />}
            <b className="g-n">{clock(s.lockAt - now)}</b>
            <span>{mine ? "you're in" : i === 0 ? "next" : timeOf(s.settleAt)}</span>
          </button>
        );
      })}
    </div>
  );
}

function PastDelays({ market, height }: { market: Market; height: number }) {
  const { slots } = useRounds();
  const list = React.useMemo(() => pastRounds(slots, market.id, chainNow()).filter((r) => r.settled), [slots, market.id]);
  return (
    <>
      <p className="g-panel-note">Which of the 50 blocks won in each recent round.</p>
      <DelayChart rounds={list} height={height} onInspect={(n) => openOverlay({ kind: "block", n, mode: market.id })} />
    </>
  );
}

/** The chart's numbers as a table. */
function BlockTable({ market, line, height }: { market: Market; line: number | null; height: number }) {
  const blocks = useBlocks();
  const { slots } = useRounds();
  React.useEffect(() => { if (market.id === "txou") wantTxHistory(60); }, [market.id]);
  if (market.chart === "offset") {
    const list = pastRounds(slots, market.id, chainNow()).filter((r) => r.result);
    return (
      <div className="g-scroll" style={{ height: height + 40 }} tabIndex={0} role="region" aria-label="Table">
        <table className="g-table"><thead><tr><th>Round</th><th className="r">Its first block</th><th className="r">The block that won</th></tr></thead>
          <tbody>{list.map((r) => <tr key={r.id}><td>{whenOf(r.settleAt)}</td><td className="r g-n">{num(r.target)}</td><td className="r g-n">{showPick(r.mode, r.result!, r.target)}</td></tr>)}</tbody></table>
      </div>
    );
  }
  const rows = blocks.slice(-60).reverse();
  return (
    <div className="g-scroll" style={{ height: height + 40 }} tabIndex={0} role="region" aria-label="Table">
      <table className="g-table">
        <thead><tr><th>Block</th><th className="r">{market.id === "txou" ? "Transactions" : market.id === "gasou" ? "Gas used" : "Number"}</th>{market.sides && <th className="r">That is</th>}</tr></thead>
        <tbody>
          {rows.map((b) => {
            const known = market.id === "txou" ? b.txCount != null : market.id === "gasou" ? b.gasUsed != null : b.hash != null;
            const p = pickOf(market.id, b, line);
            return <tr key={b.number}><td><button className="g-text-link g-n" onClick={() => openOverlay({ kind: "block", n: b.number, mode: market.id })}>{num(b.number)}</button></td><td className="r g-n">{known ? num(rolled(market.id, { hash: b.hash ?? "0x0", txCount: b.txCount, gasUsed: b.gasUsed })) : <Skel w={40} />}</td>{market.sides && <td className="r">{p ? showPick(market.id, p) : ""}</td>}</tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Which side people chose. It has no effect on what a win pays. */
function Split({ market, round }: { market: Market; round: GameRound }) {
  const [a, b] = market.sides!;
  const [x, y] = [betsOn(round, a.pick), betsOn(round, b.pick)];
  return (
    <section className="g-pool" aria-label="Guesses on each side">
      <div><span><i className={`key ${a.tone}`} />{a.label} <b className="g-n">{count(x, "guess")}</b></span><span><b className="g-n">{count(y, "guess")}</b> {b.label}<i className={`key ${b.tone} end`} /></span></div>
      <div className="bar"><i className={a.tone} style={{ flexGrow: x }} /><i className={b.tone} style={{ flexGrow: y }} /></div>
    </section>
  );
}

function Past({ market }: { market: Market }) {
  const { slots } = useRounds();
  const list = pastRounds(slots, market.id, chainNow());
  const line = market.chart === "line";
  if (list.length === 0) return <Empty title="No results yet">Rounds that are over show up here.</Empty>;
  return (
    <div className="g-scroll-x">
      <table className="g-table g-past">
        <thead><tr><th>Round</th><th className="r">Number</th>{line && <th className="r">Limit</th>}{market.sides && <th>That is</th>}<th className="r">Decided by block</th><th className="r">Guesses</th></tr></thead>
        <tbody>
          {list.map((r) => {
            const slot = slots.find((s) => s.id === r.id), n = slot ? rolledIn(slot, r.mode) : null;
            return (
              <tr key={r.id}>
                <td>{whenOf(r.settleAt)}</td>
                <td className="r g-n">{r.settled && !r.result ? <span className="g-muted">Coins returned</span> : n == null ? <span className="g-muted">Not yet</span> : <b>{num(n)}</b>}</td>
                {line && <td className="r g-n">{r.line == null ? "–" : num(r.line)}</td>}
                {market.sides && <td>{r.result ? showPick(r.mode, r.result) : "–"}</td>}
                <td className="r">{r.block ? <button className="g-text-link g-n" onClick={() => openOverlay({ kind: "block", n: r.block!, mode: r.mode, line: r.line })}>{num(r.block)}</button> : "–"}</td>
                <td className="r g-n">{num(r.bets)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Rules({ market }: { market: Market }) {
  const pays = PAYS[market.id];
  return (
    <div className="g-rules">
      <h3>Where the number comes from</h3>
      <p>{market.chart !== "line" && `${HASH} `}{market.rule} {market.chart === "line" ? "Contracts can't read this, so our server sends it. You can compare it with the explorer." : "The contract reads the hash itself and works the number out."}</p>
      <h3>What it pays</h3>
      <p>
        A guess costs 1 coin and a right one brings {fmt(pays)}, because the chance is {market.sides ? "about 1 in 2" : `1 in ${pays}`}. There is no fee, and it makes no difference how many others play or what they say.
        Every guess also earns {GBP_PER_BET} points, right or wrong. You can guess once per round in each game.
      </p>
      <h3>Which block counts</h3>
      <p>
        The one made in the round's last second. The contract fixes it when the round opens, so nobody can choose another.
        {" "}<Link className="g-text-link" to="/docs#fairness">What is enforced and what isn't</Link>
      </p>
      <p><a className="g-text-link" href={`${EXPLORER_URL}/address/${GAMES}?tab=contract`} target="_blank" rel="noreferrer">Contract on the explorer</a></p>
    </div>
  );
}
