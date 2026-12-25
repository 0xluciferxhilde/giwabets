/** bits.tsx — small pieces used on many pages. */
import React from "react";
import { clock, useNow } from "../lib/clock";
import { fmtLine, num, onRoof, rolledIn, showPick } from "../lib/markets";
import type { GameRound, Slot } from "../lib/rounds";

export const Countdown = ({ to }: { to: number }) => <span className="g-n">{clock(to - useNow())}</span>;

/** The number of a past round on a small roof tile. */
export function ResultTile({ r, slot, big = false }: { r: GameRound; slot?: Slot; big?: boolean }) {
  const n = slot ? rolledIn(slot, r.mode) : null;
  const tip = !r.settled ? "Not decided yet" : !r.result ? "Not decided in time, every coin went back" : `${showPick(r.mode, r.result, r.target)}${r.line != null && r.metric != null ? `. ${num(r.metric)}, and the limit was ${fmtLine(r.mode, r.line)}` : ""}`;
  if (!r.settled || !r.result) return <i className={`g-rt wait${big ? " big" : ""}`} data-tip={tip}><span className="g-sr">{tip}</span></i>;
  return <i className={`g-rt val${big ? " big" : ""}`} data-tip={tip}>{n == null ? showPick(r.mode, r.result, r.target) : onRoof(r.mode, n)}</i>;
}

export const Skel = ({ w, h }: { w: number | string; h?: number }) => <span className="g-skel" style={{ width: w, height: h }} aria-hidden="true" />;

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="g-empty">
      <svg width="58" height="44" viewBox="0 0 88 66" aria-hidden="true"><path d="M8 3Q44 21 80 3Q84 2 85 6L87 47Q87 51 83 53Q44 73 5 53Q1 51 1 47L3 6Q4 2 8 3Z" /></svg>
      <h2 className="g-h3">{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
