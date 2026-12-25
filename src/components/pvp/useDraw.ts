import React from "react";
import { RETURN_AFTER_MS, pvpNow, roundOf, type PvpRound, type PvpState } from "../../lib/pvp";
import { chainNow, useAt } from "../../lib/clock";
import { drandTime, getDrand, tileOf } from "../../../shared/drand.js";
import type { Draw } from "./Ring";

/** a result stays in the ring for this long */
const HOLD_MS = 10_000;
/** a draw that ended longer ago than this isn't played any more, e.g. in a tab that comes back from the background */
const STALE_MS = 60_000;

const seen = new Set<number>();
/** The ring has already shown how this round ended. */
export const wasShown = (id: number) => seen.has(id);
/** Rounds that were over when the site first read them: history, not news. */
let before: Set<number> | null = null;

export type Drawn = Draw & { round: PvpRound; /** drand's signature, once it is known here: whoever has it can draw the round */ signature: `0x${string}` | null };

/** The round that is being drawn right now, from the second it closes until its result has been on show for a while.
 *  The number comes straight from drand, so the ring doesn't have to wait for the payout. */
export function useDraw(state: PvpState): { draw: Drawn | null; land: () => void; dismiss: () => void } {
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  const [found, setFound] = React.useState<{ id: number; tile: number; signature: `0x${string}` } | null>(null);
  const [landed, setLanded] = React.useState<{ id: number; at: number } | null>(null);
  if (!before && state.loaded) before = new Set(state.rounds.filter((r) => r.over).map((r) => r.id));

  const id = useAt((now) => {
    const r = state.rounds.find((x) => x.closeAt > 0 && now >= x.closeAt);
    if (!r || r.state === "returned" || seen.has(r.id) || before?.has(r.id) || now - r.closeAt > (r.over ? STALE_MS : RETURN_AFTER_MS)) return null;
    return r.id;
  });
  const round = id == null ? null : roundOf(state, id);

  React.useEffect(() => {
    const r = id == null ? null : roundOf(pvpNow(), id);
    if (!r) return;
    let alive = true, timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const wait = drandTime(r.drand) * 1000 + 200 - chainNow();
      const x = wait > 0 ? null : await getDrand(r.drand);
      if (!alive) return;
      if (x) setFound({ id: r.id, tile: tileOf(x.randomness), signature: x.signature });
      else timer = setTimeout(ask, Math.max(700, Math.min(wait, 1500)));
    };
    void ask();
    return () => { alive = false; clearTimeout(timer); };
  }, [id]);

  const dismiss = React.useCallback(() => { if (id != null) { seen.add(id); again(); } }, [id]);
  const land = React.useCallback(() => { if (id != null) setLanded({ id, at: Date.now() }); }, [id]);
  const isLanded = landed != null && landed.id === id, over = !!round?.over;
  React.useEffect(() => {
    if (!isLanded || !over) return; // until the payout is on the chain the result stays
    const timer = setTimeout(dismiss, Math.max(5000, HOLD_MS - (Date.now() - landed!.at)));
    return () => clearTimeout(timer);
  }, [isLanded, over, landed, dismiss]);

  const mine = found?.id === id ? found : null;
  // the contract has the last word on the tile; it and drand's number can only agree
  const draw = round ? { id: round.id, round, tile: round.over ? round.tile : mine?.tile ?? null, landed: isLanded, signature: mine?.signature ?? null } : null;
  return { draw, land, dismiss };
}
