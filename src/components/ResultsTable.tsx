import { OVERDUE_MS, type Slot } from "../lib/rounds";
import { chainNow, whenOf } from "../lib/clock";
import { num, showPick } from "../lib/markets";
import type { ModeId } from "../lib/modes";
import { openOverlay } from "../lib/ui";
import { Skel } from "./bits";

const COLS: Array<[ModeId, string]> = [["number", "0 to 99"], ["coinflip", "Even or odd"], ["digit", "0 to 15"], ["hilo", "High or low"], ["closest", "0 to 999"], ["txou", "Busy or quiet"], ["gasou", "Heavy or light"]];

/** Rounds that are over, one row per round. */
export default function ResultsTable({ slots, loaded, limit, only }: { slots: Slot[]; loaded: boolean; limit: number; only?: ModeId | "all" }) {
  const rows = [...slots].reverse().filter((s) => s.games.hilo!.settled || chainNow() > s.settleAt + OVERDUE_MS).slice(0, limit);
  const cols = only && only !== "all" ? COLS.filter(([m]) => m === only) : COLS;
  if (!loaded) return <div className="g-results" aria-hidden="true">{Array.from({ length: Math.min(6, limit) }, (_, i) => <div key={i} className="g-results-skel"><Skel w={90} /><Skel w={70} /><Skel w="46%" /></div>)}</div>;
  if (rows.length === 0) {
    const next = slots.find((s) => s.settleAt > chainNow());
    return <p className="g-muted">{next ? `The next number comes at ${whenOf(next.settleAt)}.` : "No number has come up in the last hour."}</p>;
  }
  return (
    <table className="g-results">
      <thead><tr><th>When</th>{cols.map(([m, l]) => <th key={m}>{l}</th>)}</tr></thead>
      <tbody>
        {rows.map((s) => {
          const { target, state } = s.games.hilo!;
          const show = () => openOverlay({ kind: "block", n: target, mode: only && only !== "all" ? only : undefined });
          return (
            <tr key={s.key} onClick={show}>
              <th scope="row"><button onClick={(e) => { e.stopPropagation(); show(); }}><b>{whenOf(s.settleAt)}</b><span className="g-n">block {num(target)}</span></button></th>
              {cols.map(([m, l]) => {
                const r = s.games[m]?.result;
                return (
                  <td key={m} data-l={l}>
                    {r ? <b className="g-n">{showPick(m, r, target)}</b>
                      : <span className="late" data-tip={state === "refunded" ? "This round couldn't be decided in time, so every coin went back." : "This round is late. It pays as soon as it's decided."}>{state === "refunded" ? "returned" : "late"}</span>}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
