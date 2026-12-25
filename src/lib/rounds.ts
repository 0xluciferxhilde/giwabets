/** rounds.ts — every recent round, read straight from the games contract.
 *
 *  A round is one block and all 8 games about it. The block's number is fixed when the
 *  round opens, and the contract closes betting by itself.
 */
import React from "react";
import type { Abi } from "viem";
import { GAMES, GAMES_ABI, ORDER, READY, SIDES, STATES, decodePick, type RoundState } from "./contracts";
import { poller, readMany } from "./read";
import { useAt } from "./clock";
import type { ModeId } from "./modes";

const WINDOW = 24;                 // rounds kept: about 70 minutes
const FEW = 8;                     // read each time: the open ones and those that just ended
const POLL_MS = 4000;
/** a bet sent this close to the lock would usually land too late and fail */
export const CLOSING_MS = 6_000;
/** a round still unsettled this long after its block is shown as overdue */
export const OVERDUE_MS = 60_000;

export type GameRound = {
  mode: ModeId;
  id: number;                      // the round's number, the same for all 8 games
  key: number;                     // lock time in seconds
  lockAt: number;
  settleAt: number;
  /** number of the block that decides the round, known from the start */
  target: number;
  state: RoundState;
  /** over, one way or the other */
  settled: boolean;
  /** bets per side, in the contract's order (two-sided games only) */
  sides: [number, number] | null;
  bets: number;
  /** null until settled, and for a round that was refunded */
  result: string | null;
  /** the deciding block once the round is settled */
  block: number | null;
  /** transactions or gas the engine reported for that block */
  metric: number | null;
  /** Txn and Gas: over wins above this */
  line: number | null;
};

export type Slot = { key: number; id: number; lockAt: number; settleAt: number; games: Partial<Record<ModeId, GameRound>> };

export type Phase = "open" | "closing" | "closed" | "settling" | "overdue" | "settled";

export function phaseOf(r: GameRound, now: number): Phase {
  if (r.settled) return "settled";
  if (now < r.lockAt - CLOSING_MS) return "open";
  if (now < r.lockAt) return "closing";
  if (now < r.settleAt) return "closed";
  if (now < r.settleAt + OVERDUE_MS) return "settling";
  return "overdue";
}

/** How many bets are on one pick (two-sided games); 0 for the others, whose picks aren't counted apart. */
export function betsOn(r: GameRound, pick: string): number {
  const i = SIDES[r.mode]?.indexOf(pick) ?? -1;
  return r.sides && i >= 0 ? r.sides[i] : 0;
}

type State = { loaded: boolean; error: boolean; slots: Slot[]; lastLockAt: number | null };
let state: State = { loaded: false, error: false, slots: [], lastLockAt: null };
const known = new Map<number, Slot>();
let misses = 0;

function toSlot(v: any): Slot {
  const id = Number(v.id), lockAt = Number(v.lockAt) * 1000, settleAt = Number(v.settleAt) * 1000, key = Number(v.lockAt), target = Number(v.target);
  const how = STATES[v.state], done = how === "settled";
  const games = Object.fromEntries(ORDER.map((mode, i): [ModeId, GameRound] => {
    const bets = Number(v.bets[i]), first = i < 4 ? Number(v.firstSide[i]) : 0;
    return [mode, {
      mode, id, key, lockAt, settleAt, target, state: how, settled: how !== "open",
      sides: SIDES[mode] ? [first, bets - first] : null, bets,
      result: done ? decodePick(mode, v.results[i]) : null,
      block: done ? target : null,
      metric: !done ? null : mode === "txou" ? Number(v.txCount) : mode === "gasou" ? Number(v.gasUsed) : null,
      line: mode === "txou" ? Number(v.txLine) : mode === "gasou" ? Number(v.gasLine) : null,
    }];
  }));
  return { key, id, lockAt, settleAt, games };
}

const newest = () => Math.max(0, ...known.keys());

const live = poller(async () => {
  if (!READY) { state = { ...state, loaded: true }; live.tell(); return; }
  try {
    const read = async (count: number) => (await readMany([{ to: GAMES, abi: GAMES_ABI as Abi, fn: "latestRounds", args: [BigInt(count)] }]))[0] as any[] | null;
    // an older round that is still waiting has to be looked at too
    const waiting = [...known.values()].some((s) => s.id <= newest() - FEW && Object.values(s.games).some((g) => !g?.settled));
    let list = await read(known.size && !waiting ? FEW : WINDOW);
    // after a long sleep the few newest rounds may not join up with the known ones
    if (list?.length && known.size && Number(list[list.length - 1].id) > newest() + 1) list = await read(WINDOW);
    if (!list) throw new Error("no answer");
    for (const v of list) {
      const s = toSlot(v), old = known.get(s.id);
      // settled is final: a node that lags behind can't take it back
      if (old?.games.coinflip?.settled && !s.games.coinflip?.settled) continue;
      known.set(s.id, s);
    }
    for (const id of known.keys()) if (id <= newest() - WINDOW) known.delete(id);
    const slots = [...known.values()].sort((a, b) => a.lockAt - b.lockAt);
    misses = 0;
    state = { loaded: true, error: false, slots, lastLockAt: slots.length ? slots[slots.length - 1].lockAt : null };
    live.tell();
  } catch {
    // one refused request is normal on a busy minute; say so only when it keeps happening
    if (++misses >= 3 && !state.error) { state = { ...state, error: true }; live.tell(); }
    if (!state.loaded && misses < 3) setTimeout(live.refresh, 1200);
  }
}, POLL_MS);

export const refreshRounds = live.refresh;
export const useRounds = () => React.useSyncExternalStore(live.subscribe, () => state);
export const roundsNow = () => state;

/** Slots people can still bet on, soonest first. `now` comes from the shared clock. */
export const openSlots = (slots: Slot[], now: number) => slots.filter((s) => now < s.lockAt);

/** The slot to bet on by default: the first one with enough time left. */
export function nextSlot(slots: Slot[], now: number): Slot | null {
  const open = openSlots(slots, now);
  return open.find((s) => now < s.lockAt - CLOSING_MS) ?? open[0] ?? null;
}

/** One game's rounds that are over, newest first (settled, or late and still waiting). */
export function pastRounds(slots: Slot[], mode: ModeId, now: number): GameRound[] {
  const out: GameRound[] = [];
  for (let i = slots.length - 1; i >= 0; i--) {
    const r = slots[i].games[mode];
    if (r && now >= r.settleAt) out.push(r);
  }
  return out;
}

/** Txn and Gas: the line of the given round, or of the next round that takes bets. */
export function useLine(mode: ModeId, round?: GameRound | null): number | null {
  const { slots } = useRounds();
  const auto = useAt((now) => nextSlot(slots, now)?.key ?? null);
  return (round ?? slots.find((s) => s.key === auto)?.games[mode])?.line ?? null;
}

/** The same for a block that already exists: the line of the round it settled, if that round is known. */
export const lineAt = (slots: Slot[], mode: ModeId, block: number): number | null =>
  slots.map((s) => s.games[mode]).find((r) => r?.block === block)?.line ?? null;
