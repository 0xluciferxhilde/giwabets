import React from "react";
import { useBlocks, wantTxHistory, type LiveBlock } from "../lib/blocks";
import { clock, useNow } from "../lib/clock";
import { MARKET, fmtLine, num, pickOf, readingOf } from "../lib/markets";
import { HEX, rolled, showPick, type ModeId } from "../lib/modes";
import { ChartTip, calm, niceMax, shortNum, tilePath, useProbe, useWidth } from "./common";

const TOP = 12;
const AXIS = 48;   // roof tiles plus block numbers

/** Blocks that settled a round of this game, to be flagged on the roof. */
export type Flag = { block: number; label: string; tone: string | null };

/**
 * The live chain. One column per block, one block per second, newest at the "now" line.
 * The axis is a roof made of block tiles. To the right of now is the future at the same
 * scale: one empty tile per second, and the dashed one is the block that settles the round.
 */
export default function BlocksChart({ mode, line = null, height = 300, due, waiting, dueLabel = "to the next number", pick, flags, onInspect }: {
  mode: ModeId; height?: number;
  /** Txn and Gas: the line of the round on show */
  line?: number | null;
  /** when the settling block is expected (ms), or null when no round is shown */
  due?: number | null;
  /** the expected time has passed and the round still isn't settled */
  waiting?: boolean;
  /** what the countdown above the settling block says */
  dueLabel?: string;
  /** a pick to trace through the past blocks */
  pick?: string;
  flags?: Flag[];
  onInspect?: (block: number) => void;
}) {
  const market = MARKET[mode];
  const all = useBlocks();
  const now = useNow();
  const [ref, width] = useWidth<HTMLDivElement>();
  const small = width < 620;
  const step = small ? 7 : 12;
  const bar = small ? 5 : 8;
  const padL = small ? 34 : 48;
  const future = small ? Math.max(84, Math.min(92, width * 0.27)) : Math.min(300, Math.max(170, width * 0.24));
  const nowX = Math.max(padL + step, width - future);
  const plotH = height - TOP - AXIS;
  const base = TOP + plotH;
  const mid = TOP + plotH / 2;

  const head = all.length ? all[all.length - 1].number : null;
  const count = Math.ceil((nowX - padL) / step) + 3;
  const seen = all.slice(-count);
  const xOf = (n: number) => nowX - (head! - n) * step;
  React.useEffect(() => { if (mode === "txou" && count > 3) wantTxHistory(Math.min(200, count)); }, [mode, count]);

  /* the strip slides by one step whenever a block lands */
  const mover = React.useRef<HTMLDivElement>(null);
  const prev = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    if (head == null) return;
    const d = prev.current == null ? 0 : head - prev.current;
    prev.current = head;
    if (d <= 0 || d > 5 || calm() || !mover.current?.animate) return;
    mover.current.animate([{ transform: `translateX(${d * step}px)` }, { transform: "translateX(0)" }], { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" });
  }, [head, step]);

  /* vertical scale for each kind of market */
  const peak = React.useMemo(() => {
    if (market.chart !== "line") return 0;
    return niceMax(Math.max((line ?? 0) * 1.6, ...seen.map((b) => readingOf(mode, b) ?? 0)));
  }, [market.chart, mode, line, seen.length ? seen[seen.length - 1].number : 0, seen.length, all]);
  const top999 = mode === "number" ? 99 : 999;
  const rowH = plotH / 16;
  const yOf = (v: number) =>
    market.chart === "line" ? base - (v / peak) * plotH
    : mode === "digit" ? TOP + (15 - v + 0.5) * rowH
    : base - 4 - (v / top999) * (plotH - 8);

  const probe = useProbe(step);
  const at = probe.x == null || head == null ? null : head - Math.round((nowX - probe.x) / step);
  const hit = at == null ? null : seen.find((b) => b.number === at) ?? null;

  /* where the settling block sits: true scale while it is close, pinned to the edge before that */
  const slotW = small ? 26 : 34;
  const edge = width - slotW / 2 - 6;
  const secs = due == null ? null : Math.max(1, Math.round((due - now) / 1000));
  const slotX = secs == null ? null : Math.min(edge, nowX + Math.max(2, secs) * step);
  const far = secs != null && nowX + secs * step > edge;
  // the countdown stays clear of the columns on its left and of the edge on its right
  const labelW = small ? 74 : 116;
  const labelX = slotX == null ? 0 : Math.min(width - labelW / 2, Math.max(nowX + step + 6 + labelW / 2, slotX));

  const column = (b: LiveBlock) => {
    const v = readingOf(mode, b);
    if (v == null) return null;
    const x = xOf(b.number) - padL;
    const fresh = b.number === head ? " fresh" : "";
    const lit = at === b.number ? " lit" : "";
    if (market.chart === "wave") {
      const up = mode === "hilo" ? v >= 8 : v % 2 === 1;
      const amp = mode === "hilo" ? Math.abs(v - 7.5) / 7.5 : 0.6;
      const h = Math.max(4, amp * (plotH / 2 - 6));
      return <path key={b.number} className={`c ${up ? "warm up" : "cool down"}${fresh}${lit}`} d={up ? barUp(x - bar / 2, mid - 1, bar, h) : barDown(x - bar / 2, mid + 1, bar, h)} />;
    }
    if (market.chart === "line") {
      const over = line != null && v > line;
      return <path key={b.number} className={`c up ${over ? "warm" : "cool"}${fresh}${lit}`} d={barUp(x - bar / 2, base, bar, Math.max(2, base - yOf(v)))} />;
    }
    const mine = pick !== "" && pick != null && pickOf(mode, b) === pick;
    if (mode === "digit") return <rect key={b.number} className={`d${mine ? " mine" : ""}${fresh}${lit}`} x={x - bar / 2} y={yOf(v) - Math.min(4, rowH / 2 - 1)} width={bar} height={Math.min(8, rowH - 2)} rx={2} />;
    return <circle key={b.number} className={`d${mine ? " mine" : ""}${fresh}${lit}`} cx={x} cy={yOf(v)} r={small ? 2.6 : 3.4} />;
  };

  const roofY = base + 9;
  const tw = step - 1.5;
  const tileH = small ? 7 : 9;
  const flagged = new Map((flags ?? []).map((f) => [f.block, f]));
  const roof = head == null ? "" : seen.map((b) => (flagged.has(b.number) ? "" : tilePath(xOf(b.number) - padL - tw / 2, roofY, tw, tileH, small ? 1.5 : 2))).join("");
  const nextTiles: string[] = [];
  for (let k = 1; nowX + k * step < width - 4; k++) {
    const x = nowX + k * step;
    if (slotX != null && Math.abs(x - slotX) < slotW / 2 + 4) continue;
    nextTiles.push(tilePath(x - tw / 2, roofY, tw, tileH, small ? 1.5 : 2));
  }
  const pickV = pick && /^\d+$/.test(pick) && (mode === "number" || mode === "closest") ? Number(pick) : null;
  const every = 30;

  return (
    <div className={`g-bc${head == null ? " empty" : ""}`} ref={ref} style={{ height }}>
      {width > 0 && (
        <>
          <svg className="g-bc-grid" width={width} height={height} aria-hidden="true">
            {market.chart === "wave" && <line x1={padL} x2={width} y1={mid} y2={mid} className="axis" />}
            {market.chart === "line" && [0, peak / 2, peak].map((v) => <line key={v} x1={padL} x2={width} y1={yOf(v)} y2={yOf(v)} className={v === 0 ? "axis" : "grid"} />)}
            {mode === "digit" && pick && <rect x={padL} width={width - padL} y={TOP + (15 - parseInt(pick, 16)) * rowH} height={rowH} className="band" />}
            {mode === "digit" && [0, 4, 8, 12, 16].map((r) => <line key={r} x1={padL} x2={width} y1={TOP + r * rowH} y2={TOP + r * rowH} className="grid" />)}
            {(mode === "number" || mode === "closest") && [0, 0.25, 0.5, 0.75, 1].map((r) => <line key={r} x1={padL} x2={width} y1={yOf(r * top999)} y2={yOf(r * top999)} className="grid" />)}
          </svg>

          <div className="g-bc-strip" style={{ left: padL, width: nowX - padL + step / 2 + 1 }}>
            <div ref={mover}>
              <svg width={nowX - padL + step / 2 + 1} height={height} aria-hidden="true">
                <path d={roof} className="roof" />
                {head != null && seen.map(column)}
                {head != null && seen.map((b) => {
                  const f = flagged.get(b.number);
                  return f ? <path key={`f${b.number}`} className={`flag ${f.tone ?? ""}`} d={tilePath(xOf(b.number) - padL - tw / 2, roofY, tw, tileH, small ? 1.5 : 2)} /> : null;
                })}
                {(flags ?? []).filter((f) => head != null && f.block > head - count).map((f) => <text key={`ft${f.block}`} x={xOf(f.block) - padL} y={height - 5} className="flag-t" textAnchor="middle">{f.label}</text>)}
                {head != null && seen.map((b) => b.number % every === 0 && !(flags ?? []).some((f) => Math.abs(f.block - b.number) * step < 64)
                  ? <text key={`t${b.number}`} x={xOf(b.number) - padL} y={height - 4} className="tick" textAnchor="middle">{num(b.number)}</text> : null)}
              </svg>
            </div>
          </div>

          <svg className="g-bc-over" width={width} height={height} aria-hidden="true">
            {market.chart === "line" && (
              <>
                {line != null && (
                  // moved with a transform, so it slides to its new height when another round is chosen
                  <g className="cut-g" style={{ transform: `translateY(${yOf(line).toFixed(1)}px)` }}>
                    <line x1={padL} x2={width} y1={0} y2={0} className="cut" />
                    <text x={nowX + step / 2 + 8} y={-7} className="cut-t">Limit, {fmtLine(mode, line)}</text>
                  </g>
                )}
                {[peak / 2, peak].map((v) => <text key={v} x={padL - 8} y={yOf(v) + 4} textAnchor="end" className="tick">{shortNum(v)}</text>)}
                <text x={padL - 8} y={base + 1} textAnchor="end" className="tick">0</text>
              </>
            )}
            {mode === "digit" && HEX.map((d, i) => (i % (rowH < 13 ? 2 : 1) === 0 ? <text key={d} x={padL - 10} y={yOf(i) + 3.8} textAnchor="end" className={`tick${pick === d ? " on" : ""}`}>{i}</text> : null))}
            {(mode === "number" || mode === "closest") && [0, 0.25, 0.5, 0.75, 1].map((r) => <text key={r} x={padL - 8} y={yOf(r * top999) + 4} textAnchor="end" className="tick">{Math.round(r * top999)}</text>)}
            {pickV != null && <line x1={padL} x2={width} y1={yOf(pickV)} y2={yOf(pickV)} className="cut" />}
            {pickV != null && <text x={nowX + step / 2 + 8} y={yOf(pickV) + (pickV / top999 > 0.86 ? 18 : -7)} className="cut-t">You, {pickV}</text>}
            <path d={nextTiles.join("")} className="ahead" />
            {head != null && <line x1={nowX + step / 2 + 1} x2={nowX + step / 2 + 1} y1={TOP} y2={roofY + tileH + 5} className="now" />}
            {head != null && !small && (slotX == null || labelX - labelW / 2 > nowX + 44) && <text x={nowX + step / 2 + 8} y={TOP + 11} className="tick">now</text>}
            {hit && <line x1={xOf(hit.number)} x2={xOf(hit.number)} y1={TOP} y2={base} className="cross" />}
          </svg>

          {market.chart === "wave" && (
            <div className="g-bc-sides" aria-hidden="true">
              <span style={{ top: TOP + plotH * 0.25 }}>{mode === "hilo" ? "High" : "Odd"}</span>
              <span style={{ top: TOP + plotH * 0.75 }}>{mode === "hilo" ? "Low" : "Even"}</span>
            </div>
          )}

          {slotX != null && head != null && (
            <div className={`g-slot${waiting ? " wait" : ""}${far ? " far" : ""}`} style={{ transform: `translateX(${slotX}px)`, height: roofY + 18 }}>
              <svg width={slotW} height={roofY + 24} aria-hidden="true">
                <line x1={slotW / 2} x2={slotW / 2} y1={small ? 38 : 46} y2={roofY - 6} />
                <path d={tilePath(1, roofY - 6, slotW - 2, 15, 4)} />
              </svg>
              <p style={{ left: labelX - slotX }}>
                <b className="g-n">{waiting ? "any moment" : clock(due! - now)}</b>
                <span>{small ? dueLabel.replace(/^to (the )?/, "") : waiting ? dueLabel.replace(/^to /, "") : dueLabel}</span>
              </p>
            </div>
          )}

          <div className="g-bc-hit" {...probe.props} role="group" onClick={() => hit && onInspect?.(hit.number)}
            aria-label={`${market.label}, newest blocks. Use the arrow keys to read each block.`}
            onKeyDownCapture={(e) => { if (e.key === "Enter" && hit) onInspect?.(hit.number); }} />
          {hit && probe.x != null && <ChartTip x={xOf(hit.number)} width={width}><BlockTip mode={mode} b={hit} line={line} /></ChartTip>}
          {head == null && <p className="g-bc-load">Reading the newest blocks from GIWA Sepolia</p>}
        </>
      )}
    </div>
  );
}

function BlockTip({ mode, b, line }: { mode: ModeId; b: LiveBlock; line: number | null }) {
  const p = pickOf(mode, b, line);
  const v = readingOf(mode, b);
  const side = MARKET[mode].sides?.find((s) => s.pick === p);
  return (
    <>
      <b className="v">
        {side && <i className={`key ${side.tone}`} />}
        {mode === "txou" ? `${num(v ?? 0)} transactions` : mode === "gasou" ? `${num(v ?? 0)} gas` : side ? `${rolled(mode, { hash: b.hash!, txCount: 0, gasUsed: 0 })}, ${side.label.toLowerCase()}` : showPick(mode, p ?? "")}
      </b>
      <span>{(mode === "txou" || mode === "gasou") && side ? `${side.label}, ` : ""}block {num(b.number)}</span>
    </>
  );
}

/* columns: rounded at the data end, square on the baseline */
const barUp = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(3, w / 2, h);
  return `M${x} ${y}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`;
};
const barDown = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(3, w / 2, h);
  return `M${x} ${y}v${h - r}q0 ${r} ${r} ${r}h${w - 2 * r}q${r} 0 ${r} ${-r}v${-(h - r)}z`;
};
