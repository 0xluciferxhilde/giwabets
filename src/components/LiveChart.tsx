import React from "react";
import { useBlocks, useLatest } from "../lib/blocks";
import { chainNow, useAt } from "../lib/clock";
import { MARKET, num, onRoof, pickOf, readingOf, toneOf, withLine } from "../lib/markets";
import { OVERDUE_MS, pastRounds, useLine, useRounds, type GameRound } from "../lib/rounds";
import { useSession } from "../lib/session";
import { rolled, showPick, type ModeId } from "../lib/modes";
import { openOverlay } from "../lib/ui";
import BlocksChart, { type Flag } from "../charts/BlocksChart";
import { TILE } from "./GameIcon";

/** How long a round may run past its block before the chart moves on to the next one. */
const PATIENCE_MS = 20_000;

/** The live block chart for one game. The empty tile ahead is the next block to settle a round
 *  here, or the one this wallet is waiting for. */
export default function LiveChart({ mode, round, pick, height }: { mode: ModeId; round: GameRound | null; pick?: string; height: number }) {
  const { slots } = useRounds();
  const { bets } = useSession();
  const mine = React.useMemo(() => new Set(bets.filter((b) => b.mode === mode && !b.settled).map((b) => b.roundId)), [bets, mode]);
  const nextId = useAt((now) => {
    const open = slots.map((s) => s.games[mode]).filter((r): r is GameRound => !!r && !r.settled);
    const own = open.find((r) => mine.has(r.id) && now >= r.lockAt && now < r.settleAt + OVERDUE_MS);
    return (own ?? open.find((r) => now < r.settleAt + PATIENCE_MS) ?? round)?.id ?? null;
  });
  const next = slots.map((s) => s.games[mode]).find((r) => r?.id === nextId) ?? null;
  const due = next && !next.settled ? next.settleAt : null;
  const waiting = useAt((now) => due != null && now >= due);
  const line = useLine(mode, round);
  const blocks = useBlocks();
  const head = blocks.length ? blocks[blocks.length - 1].number : 0;
  const flags = React.useMemo<Flag[]>(() => {
    // two rounds can be settled by the same block; one flag says it
    const out = new Map<number, Flag>();
    for (const r of pastRounds(slots, mode, chainNow())) if (r.block != null && r.block > head - 200) out.set(r.block, { block: r.block, label: showPick(mode, r.result ?? "", r.target), tone: toneOf(mode, r.result) });
    return [...out.values()];
  }, [slots, mode, head]);
  return <BlocksChart mode={mode} line={line} height={height} due={due} waiting={waiting} dueLabel={next && mine.has(next.id) ? "to your number" : "to the next number"} pick={pick} flags={flags} onInspect={(n) => openOverlay({ kind: "block", n, mode })} />;
}

/** One line that explains the game with the newest block: what it reads and which side that pays. */
export function Readout({ mode, round }: { mode: ModeId; round?: GameRound | null }) {
  const b = useLatest();
  const line = useLine(mode, round);
  const market = MARKET[mode];
  const v = b ? readingOf(mode, b) : null;
  const p = b ? pickOf(mode, b, line) : null;
  const side = market.sides?.find((s) => s.pick === p);
  const n = !b ? null : mode === "txou" || mode === "gasou" ? v : b.hash ? rolled(mode, { hash: b.hash, txCount: b.txCount, gasUsed: b.gasUsed }) : null;
  const shown = n == null ? "" : onRoof(mode, n);
  return (
    <button className={`g-read ${side?.tone ?? ""}`} disabled={!b} onClick={() => b && openOverlay({ kind: "block", n: b.number, mode })} data-tip="Open the newest block">
      <span className="tile"><svg viewBox="0 1 88 64" aria-hidden="true"><path d={TILE} /></svg><b key={b?.number} className="g-n">{shown || "–"}</b></span>
      <span className="txt">
        <b>{side ? `The newest block is ${side.label.toLowerCase()}` : "The newest block"}</b>
        <span className="g-n">{b ? `Block ${num(b.number)}, one is made every second` : "Reading it"}</span>
      </span>
    </button>
  );
}

export function Legend({ mode, round }: { mode: ModeId; round?: GameRound | null }) {
  const s = withLine(MARKET[mode], useLine(mode, round)).sides;
  if (!s) return null;
  return <div className="g-legend">{s.map((x) => <span key={x.pick}><i className={`key ${x.tone}`} />{x.label}<em>{x.hint}</em></span>)}</div>;
}
