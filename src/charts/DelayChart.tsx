import type { GameRound } from "../lib/rounds";
import { timeOf } from "../lib/clock";
import { num } from "../lib/markets";
import { ChartTip, niceMax, useProbe, useWidth } from "./common";

const TOP = 14;
const BOTTOM = 28;

/** Perfect Block: how many blocks after the round's own block each recent game ended. */
export default function DelayChart({ rounds, height = 300, onInspect }: { rounds: GameRound[]; height?: number; onInspect?: (block: number) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const list = rounds.filter((r) => r.result).map((r) => ({ r, d: Number(r.result) - r.target + 1 })).reverse();
  const usual = list.length ? [...list].map((x) => x.d).sort((a, b) => a - b)[Math.floor(list.length / 2)] : 0;
  const padL = 44;
  const padR = width < 620 ? 8 : 104;
  const W = Math.max(1, width - padL - padR);
  const H = height - TOP - BOTTOM;
  const max = niceMax(Math.max(10, ...list.map((x) => x.d)) * 1.05);
  const y = (v: number) => TOP + H - (Math.max(0, v) / max) * H;
  const slot = W / Math.max(1, list.length);
  const bw = Math.min(24, Math.max(3, slot - 6));
  const probe = useProbe(slot);
  const at = probe.x == null ? null : Math.floor((probe.x - padL) / slot);
  const hit = at != null ? list[at] : undefined;
  const every = Math.max(1, Math.ceil(list.length / Math.max(2, Math.floor(W / 84))));

  return (
    <div className="g-line-chart" ref={ref} style={{ height }}>
      {width > 0 && list.length > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={padL} x2={padL + W} y1={y(v)} y2={y(v)} className={v === 0 ? "axis" : "grid"} />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="tick">{Math.round(v)}</text>
            </g>
          ))}
          {list.map(({ r, d }, i) => {
            const x = padL + i * slot + (slot - bw) / 2;
            const h = Math.max(3, y(0) - y(d));
            const c = Math.min(4, h, bw / 2);
            return (
              <g key={r.id}>
                <path className={`b${i === at ? " lit" : ""}`} d={`M${x} ${y(0)}v${-(h - c)}q0 ${-c} ${c} ${-c}h${bw - 2 * c}q${c} 0 ${c} ${c}v${h - c}z`} />
                {i % every === 0 && <text x={x + bw / 2} y={height - 8} textAnchor={i === 0 ? "start" : "middle"} className="tick">{timeOf(r.settleAt)}</text>}
              </g>
            );
          })}
          <line x1={padL} x2={padL + W} y1={y(usual)} y2={y(usual)} className="cut" />
          {padR > 50 ? <><text x={padL + W + 10} y={y(usual) + 4} className="cut-t">Middle</text><text x={padL + W + 10} y={y(usual) + 20} className="tick">{usual}</text></>
            : <text x={padL + W} y={TOP + 2} textAnchor="end" className="cut-t">Middle, {usual}</text>}
        </svg>
      )}
      <div className="g-bc-hit" {...probe.props} role="group" onClick={() => hit?.r.block && onInspect?.(hit.r.block)} aria-label="Which of the 50 blocks won in each round. Use the arrow keys to read values." />
      {hit && (
        <ChartTip x={padL + at! * slot + slot / 2} width={width}>
          <b className="v">Block {hit.d} of 50 won</b>
          <span>on the chain, block {num(Number(hit.r.result))}</span>
          <span>round of {timeOf(hit.r.settleAt)}</span>
        </ChartTip>
      )}
      {list.length === 0 && <p className="g-bc-load">Reading recent rounds from GIWA Sepolia</p>}
    </div>
  );
}
