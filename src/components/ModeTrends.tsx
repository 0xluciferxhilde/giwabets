import React from "react";
import { TrendingUp } from "lucide-react";
import { type RoundView } from "../lib/api";
import { signals as deriveSignals, MODE_MAP } from "../lib/modes";

type Row =
  | { kind: "binary"; a: string; b: string; aPct: number }
  | { kind: "stat"; text: string };

/** Hot/cold summary across the last N settled rounds, for every mode at a glance. */
export default function ModeTrends({ history, limit = 30 }: { history: RoundView[]; limit?: number }) {
  const rows = React.useMemo(() => {
    const blocks = history
      .map((r) => r.result?.block || r.targetBlock)
      .filter(Boolean)
      .slice(0, limit) as any[];
    const total = blocks.length;
    if (total === 0) return null;
    const s = blocks.map(deriveSignals);
    const pct = (n: number) => Math.round((n / total) * 100);

    const binary = (count: number, a: string, b: string): Row => ({ kind: "binary", a, b, aPct: pct(count) });

    const digitCounts: Record<string, number> = {};
    s.forEach((x) => { digitCounts[x.digit] = (digitCounts[x.digit] || 0) + 1; });
    const hotDigit = Object.entries(digitCounts).sort((a, b) => b[1] - a[1])[0];
    const avg = (arr: number[]) => Math.round(arr.reduce((p, c) => p + c, 0) / arr.length);

    const map: Record<string, Row> = {
      coinflip: binary(s.filter((x) => x.even).length, "EVEN", "ODD"),
      hilo: binary(s.filter((x) => x.hilo === "high").length, "HIGH", "LOW"),
      txou: binary(s.filter((x) => x.txou === "over").length, "OVER", "UNDER"),
      gasou: binary(s.filter((x) => x.gasou === "over").length, "OVER", "UNDER"),
      digit: { kind: "stat", text: `Hottest ${hotDigit ? hotDigit[0].toUpperCase() : "–"}` },
      number: { kind: "stat", text: `Avg ${avg(s.map((x) => x.mod100))}` },
      closest: { kind: "stat", text: `Avg ${avg(s.map((x) => x.mod1000))}` },
      perfectblock: { kind: "stat", text: `${total} settled` },
    };
    return { total, map };
  }, [history, limit]);

  if (!rows) return null;

  return (
    <div className="side" style={{ marginBottom: 16 }}>
      <div className="side-head"><TrendingUp size={15} /> Trends · last {rows.total}</div>
      <div className="trend-grid">
        {Object.keys(rows.map).map((mode) => {
          const row = rows.map[mode];
          return (
            <div className="trend-cell" key={mode}>
              <div className="trend-label">{MODE_MAP[mode]?.label || mode}</div>
              {row.kind === "binary" ? (
                <>
                  <div className="trend-bar"><span style={{ width: `${row.aPct}%` }} /></div>
                  <div className="trend-nums">
                    <span className="em">{row.a} {row.aPct}%</span>
                    <span className="ro">{row.b} {100 - row.aPct}%</span>
                  </div>
                </>
              ) : (
                <div className="trend-stat">{row.text}</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="trend-foot">Past results don't predict the next block – just for fun.</div>
    </div>
  );
}
