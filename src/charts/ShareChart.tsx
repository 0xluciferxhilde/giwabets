import React from "react";
import { useBlocks, wantTxHistory } from "../lib/blocks";
import { num, pickOf, type Market } from "../lib/markets";
import { ChartTip, useProbe, useWidth } from "./common";

const WINDOW = 60;
const TOP = 14;
const BOTTOM = 26;

/** Rolling share of the last 60 blocks that landed on each side. Real blocks only. */
export default function ShareChart({ market, line = null, height = 300 }: { market: Market; line?: number | null; height?: number }) {
  const blocks = useBlocks();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [first, second] = market.sides!;
  React.useEffect(() => { if (market.id === "txou") wantTxHistory(240); }, [market.id]);
  const pts = React.useMemo(() => {
    // transaction counts further back are a sample with gaps; the share needs an unbroken run of blocks
    let start = blocks.length;
    while (start > 0 && pickOf(market.id, blocks[start - 1], line) != null) start--;
    const got = blocks.slice(start).map((b) => ({ n: b.number, hit: pickOf(market.id, b, line) }));
    const out: Array<{ n: number; p: number }> = [];
    let sum = 0;
    got.forEach((g, i) => {
      if (g.hit === first.pick) sum++;
      if (i >= WINDOW && got[i - WINDOW].hit === first.pick) sum--;
      if (i >= WINDOW - 1) out.push({ n: g.n, p: sum / WINDOW });
    });
    return out;
  }, [blocks, market.id, first.pick, line]);

  const padL = 44;
  const padR = width < 620 ? 62 : 92;
  const W = Math.max(1, width - padL - padR);
  const H = height - TOP - BOTTOM;
  const x = (i: number) => padL + (pts.length < 2 ? W : (i / (pts.length - 1)) * W);
  const y = (p: number) => TOP + (1 - p) * H;
  const probe = useProbe(W / Math.max(1, pts.length - 1));
  const at = probe.x == null || pts.length < 2 ? null : Math.min(pts.length - 1, Math.max(0, Math.round(((probe.x - padL) / W) * (pts.length - 1))));
  const end = pts[pts.length - 1];
  const d = pts.map((q, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(q.p).toFixed(1)}`).join("");

  return (
    <div className="g-line-chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {[0, 0.25, 0.5, 0.75, 1].map((p) => (
            <g key={p}>
              <line x1={padL} x2={padL + W} y1={y(p)} y2={y(p)} className={p === 0.5 ? "cut" : p === 0 ? "axis" : "grid"} />
              <text x={padL - 8} y={y(p) + 4} textAnchor="end" className="tick">{p * 100}%</text>
            </g>
          ))}
          {pts.length > 1 && (
            <>
              <path d={`${d}L${x(pts.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} className={`area ${first.tone}`} />
              <path d={d} className={`line ${first.tone}`} />
              <text x={padL} y={height - 6} className="tick">{num(pts[0].n)}</text>
              <text x={padL + W} y={height - 6} textAnchor="end" className="tick">{num(end.n)}</text>
              <circle cx={x(pts.length - 1)} cy={y(end.p)} r={4.5} className={`dot ${first.tone}`} />
              <text x={padL + W + 12} y={y(end.p) - 1} className="end-v">{Math.round(end.p * 100)}%</text>
              <text x={padL + W + 12} y={y(end.p) + 14} className="end-l">{first.label}</text>
            </>
          )}
          {at != null && <><line x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + H} className="cross" /><circle cx={x(at)} cy={y(pts[at].p)} r={4.5} className={`dot ${first.tone}`} /></>}
        </svg>
      )}
      <div className="g-bc-hit" {...probe.props} role="group" aria-label={`Share of recent blocks that were ${first.label.toLowerCase()}. Use the arrow keys to read values.`} />
      {at != null && (
        <ChartTip x={x(at)} width={width}>
          <b className="v"><i className={`key ${first.tone}`} />{Math.round(pts[at].p * 100)}% {first.label.toLowerCase()}</b>
          <b className="v"><i className={`key ${second.tone}`} />{100 - Math.round(pts[at].p * 100)}% {second.label.toLowerCase()}</b>
          <span>60 blocks up to {num(pts[at].n)}</span>
        </ChartTip>
      )}
      {pts.length < 2 && <p className="g-bc-load">Reading recent blocks from GIWA Sepolia</p>}
    </div>
  );
}
