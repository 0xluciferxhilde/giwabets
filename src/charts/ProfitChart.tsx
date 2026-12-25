import { fmtSigned } from "../lib/payout";
import { whenOf } from "../lib/clock";
import { ChartTip, useProbe, useWidth } from "./common";

export type ProfitPoint = { t: number; net: number; change: number; label: string };

const TOP = 16;
const BOTTOM = 26;

/** Running result of a wallet's settled bets, one step per bet. */
export default function ProfitChart({ points, height = 240 }: { points: ProfitPoint[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const padL = 58;
  const W = Math.max(1, width - padL - 10);
  const H = height - TOP - BOTTOM;
  const all = [{ t: points[0]?.t ?? 0, net: 0, change: 0, label: "" }, ...points];
  const lo = Math.min(0, ...points.map((p) => p.net));
  const hi = Math.max(0, ...points.map((p) => p.net));
  const span = Math.max(1e-9, hi - lo);
  const x = (i: number) => padL + (i / Math.max(1, all.length - 1)) * W;
  const y = (v: number) => TOP + (1 - (v - lo) / span) * H;
  const probe = useProbe(W / Math.max(1, all.length - 1));
  const at = probe.x == null || points.length === 0 ? null : Math.min(all.length - 1, Math.max(0, Math.round(((probe.x - padL) / W) * (all.length - 1))));
  const d = all.map((p, i) => (i === 0 ? `M${x(0)} ${y(p.net)}` : `H${x(i)}V${y(p.net)}`)).join("");
  const last = all[all.length - 1];
  const tone = last.net > 0 ? "win" : "ink";
  const ticks = [...new Set([lo, 0, hi])];
  return (
    <div className="g-line-chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {ticks.map((v) => <g key={v}><line x1={padL} x2={padL + W} y1={y(v)} y2={y(v)} className={v === 0 ? "axis" : "grid"} /><text x={padL - 8} y={y(v) + 4} textAnchor="end" className="tick">{fmtSigned(v)}</text></g>)}
          <path d={`${d}V${y(0)}H${x(0)}Z`} className={`area ${tone}`} />
          <path d={d} className={`line ${tone}`} />
          <circle cx={x(all.length - 1)} cy={y(last.net)} r={4.5} className={`dot ${tone}`} />
          {points.length > 0 && <><text x={padL} y={height - 6} className="tick">{whenOf(points[0].t)}</text>{points.length > 1 && <text x={padL + W} y={height - 6} textAnchor="end" className="tick">{whenOf(last.t)}</text>}</>}
          {at != null && <><line x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + H} className="cross" /><circle cx={x(at)} cy={y(all[at].net)} r={4.5} className={`dot ${tone}`} /></>}
        </svg>
      )}
      <div className="g-bc-hit" {...probe.props} role="group" aria-label="Running result of your settled bets. Use the arrow keys to read each bet." />
      {at != null && at > 0 && <ChartTip x={x(at)} width={width}><b className="v">{fmtSigned(all[at].net)} coins in total</b><span>{all[at].label}, {fmtSigned(all[at].change)}</span><span>{whenOf(all[at].t)}</span></ChartTip>}
    </div>
  );
}
