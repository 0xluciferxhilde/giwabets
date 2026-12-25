import React from "react";
import { useBlocks } from "../lib/blocks";
import { readingOf, type Market } from "../lib/markets";
import { ChartTip, niceMax, useProbe, useWidth } from "./common";

const TOP = 14;
const BOTTOM = 28;

/** How often each result came up in the blocks read so far. */
export default function SpreadChart({ market, pick, height = 300 }: { market: Market; pick?: string; height?: number }) {
  const blocks = useBlocks();
  const [ref, width] = useWidth<HTMLDivElement>();
  const bins = market.id === "digit" ? 16 : 10;
  const size = market.id === "digit" ? 1 : market.id === "number" ? 10 : 100;
  const { counts, total } = React.useMemo(() => {
    const c = new Array<number>(bins).fill(0);
    let t = 0;
    for (const b of blocks) {
      const v = readingOf(market.id, b);
      if (v == null) continue;
      c[Math.min(bins - 1, Math.floor(v / size))]++;
      t++;
    }
    return { counts: c, total: t };
  }, [blocks, market.id, bins, size]);

  const padL = 38;
  const padR = width < 620 ? 8 : 104;
  const W = Math.max(1, width - padL - padR);
  const H = height - TOP - BOTTOM;
  const fair = total / bins;
  const max = niceMax(Math.max(fair * 1.4, ...counts, 4));
  const y = (v: number) => TOP + H - (v / max) * H;
  const slot = W / bins;
  const bw = Math.min(24, slot - 6);
  const label = (i: number) => String(i * size);
  const range = (i: number) => (bins === 16 ? String(i) : `${i * size} to ${i * size + size - 1}`);
  const mine = pick ? (bins === 16 ? parseInt(pick, 16) : Math.floor(Number(pick) / size)) : -1;
  const probe = useProbe(slot);
  const at = probe.x == null ? null : Math.floor((probe.x - padL) / slot);
  const on = at != null && at >= 0 && at < bins ? at : null;

  return (
    <div className="g-line-chart" ref={ref} style={{ height }}>
      {width > 0 && total > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={padL} x2={padL + W} y1={y(v)} y2={y(v)} className={v === 0 ? "axis" : "grid"} />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="tick">{+v.toFixed(1)}</text>
            </g>
          ))}
          {counts.map((c, i) => {
            const x = padL + i * slot + (slot - bw) / 2;
            const h = Math.max(c ? 3 : 0, y(0) - y(c));
            const r = Math.min(4, h);
            return (
              <g key={i}>
                <path className={`b${i === mine ? " mine" : ""}${i === on ? " lit" : ""}`} d={h ? `M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` : ""} />
                <text x={x + bw / 2} y={height - 8} textAnchor="middle" className={`tick${i === mine ? " on" : ""}`}>{label(i)}</text>
              </g>
            );
          })}
          <line x1={padL} x2={padL + W} y1={y(fair)} y2={y(fair)} className="cut" />
          {padR > 50 ? <><text x={padL + W + 10} y={y(fair) + 4} className="cut-t">Even spread</text><text x={padL + W + 10} y={y(fair) + 20} className="tick">{fair.toFixed(1)} each</text></>
            : <text x={padL + W} y={TOP + 8} textAnchor="end" className="cut-t">Dashed: even spread, {fair.toFixed(1)}</text>}
        </svg>
      )}
      <div className="g-bc-hit" {...probe.props} role="group" aria-label="How often each result came up. Use the arrow keys to read values." />
      {on != null && total > 0 && (
        <ChartTip x={padL + on * slot + slot / 2} width={width}>
          <b className="v">{counts[on]} of {total} blocks</b>
          <span>came to {range(on)}</span>
        </ChartTip>
      )}
      {total === 0 && <p className="g-bc-load">Reading recent blocks from GIWA Sepolia</p>}
    </div>
  );
}
