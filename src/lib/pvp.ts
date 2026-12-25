/** pvp.ts — PvP: rounds and bets read from their own contract, and its rules worked out in the browser.
 *  Amounts are whole gwei here (numbers), which is also how the contract keeps them. */
import React from "react";
import type { Abi } from "viem";
import { PVP, PVP_ABI, PVP_READY } from "./contracts";
import { poller, readMany, type Read } from "./read";

export const TILES = 30;
export const TILE_NUMBERS = Array.from({ length: TILES }, (_, i) => i + 1);
/** percent of what is won from others; a bet that comes back costs nothing */
export const FEE_PERCENT = 5;
/** 1 in this many winning rounds adds the Bonanza pot */
export const BONANZA_ODDS = 20;
/** rounds that earn one Mystery Box, and how many can be opened on a (UTC) day */
export const BOX_ROUNDS = 10, BOXES_A_DAY = 3;
/** seconds between the end of a round and the drand number that decides it, at least; drand's next one comes within 3 more */
export const DRAW_DELAY = 8;
/** a round that wasn't drawn for this long can only be returned */
export const RETURN_AFTER_MS = 2 * 3_600_000;
/** what a box holds, in the contract's order */
export const RARITIES = [
  { name: "Common", chance: 60, low: 5, high: 20 }, { name: "Rare", chance: 28, low: 25, high: 60 },
  { name: "Epic", chance: 10, low: 75, high: 150 }, { name: "Legendary", chance: 2, low: 200, high: 500 },
] as const;

const GWEI = 10n ** 9n;
export const toGwei = (wei: bigint) => Number(wei / GWEI);
export const toWei = (gwei: number) => BigInt(Math.round(gwei)) * GWEI;
/** Gwei as ETH for reading: four digits that mean something, never rounded down to nothing. */
export const eth = (gwei: number): string => (gwei / 1e9).toLocaleString("en-US", gwei >= 1e12 ? { maximumFractionDigits: 1 } : { maximumSignificantDigits: 4 });
/** "5, 10 and 21", "all 30 tiles", "15 tiles" */
export function tilesText(tiles: number[]): string {
  if (tiles.length === TILES) return "all 30 tiles";
  if (tiles.length > 8) return `${tiles.length} tiles`;
  return tiles.length < 2 ? `${tiles[0] ?? ""}` : `${tiles.slice(0, -1).join(", ")} and ${tiles[tiles.length - 1]}`;
}

/* ------------------------------------------------------------- the rules */

export type PvpRoundState = "open" | "drawn" | "returned" | "takenBack";
const STATES: PvpRoundState[] = ["open", "drawn", "returned", "takenBack"];

export type PvpRound = {
  id: number;
  startedAt: number;               // ms, 0 without a bet
  /** ms; 0 while it waits for a second player */
  closeAt: number;
  /** the drand round that decides it, fixed when the round starts to run */
  drand: number;
  state: PvpRoundState;
  over: boolean;
  tile: number;
  bonanza: boolean;
  matched: boolean;
  players: number;
  bets: number;
  /** bets that haven't been paid out yet, once the round is over */
  unpaid: number;
  /** what the winning tile gets on top of its own, with `extra` from the Bonanza pot in it */
  prize: number;
  extra: number;
  random: string;
  onTile: number[];                // index 0 is tile 1
  pot: number;
};

const sum = (list: number[]) => list.reduce((s, x) => s + x, 0);
/** What a losing tile loses to a winning one that has `own` on it: never more than that, unless the rule is off. */
const loses = (has: number, own: number, matched: boolean) => (matched ? Math.min(has, own) : has);

/** What all bets on each tile together get back if `tile` is drawn, without a Bonanza. Mirrors draw() in contracts/Pvp.sol. */
export function sharesIf(onTile: number[], tile: number, matched: boolean): number[] {
  const own = onTile[tile - 1];
  if (own === 0) return onTile;
  const won = sum(onTile.map((has, i) => (i === tile - 1 ? 0 : loses(has, own, matched))));
  return onTile.map((has, i) => (i === tile - 1 ? own + won - Math.floor((won * FEE_PERCENT) / 100) : has - loses(has, own, matched)));
}
/** The same for a round that is over, with what the contract worked out. */
function sharesOf(r: PvpRound): number[] {
  const own = r.state === "drawn" ? r.onTile[r.tile - 1] : 0;
  return own === 0 ? r.onTile : r.onTile.map((has, i) => (i === r.tile - 1 ? own + r.prize : has - loses(has, own, r.matched)));
}
const part = (staked: number[], shares: number[], onTile: number[]) => staked.reduce((s, x, i) => (x ? s + (x * shares[i]) / onTile[i] : s), 0);
/** What somebody with `staked` on the tiles gets back when `tile` is drawn, and once a round is over. */
export const backIf = (onTile: number[], staked: number[], tile: number, matched: boolean) => part(staked, sharesIf(onTile, tile, matched), onTile);
export const backOf = (r: PvpRound, staked: number[]) => (r.over ? part(staked, sharesOf(r), r.onTile) : 0);

/* --------------------------------------------------------------- reading */

export type PvpBet = { player: string; each: number; tiles: number[] };
export type PvpPlayer = { player: string; staked: number[]; tiles: number[]; total: number; back: number };
export type PvpState = {
  loaded: boolean; error: boolean;
  /** the round that takes bets */
  open: number;
  roundSeconds: number; minBet: number; bonanzaPot: number; fees: number; keepPercent: number; matched: boolean; paused: boolean;
  rounds: PvpRound[];              // newest first
  bets: Record<number, PvpBet[]>;  // of the newest rounds, in the order they were placed
  /** every round back to the first one is here */
  complete: boolean;
};

const pvp = (fn: string, ...args: unknown[]): Read => ({ to: PVP, abi: PVP_ABI as Abi, fn, args });
const EMPTY = Array<number>(TILES).fill(0);
let state: PvpState = { loaded: false, error: false, open: 1, roundSeconds: 60, minBet: 1e6, bonanzaPot: 0, fees: 0, keepPercent: 50, matched: true, paused: false, rounds: [], bets: {}, complete: false };
const known = new Map<number, PvpRound>();
const bets = new Map<number, PvpBet[]>();
const listeners = new Set<() => void>();
let print = "", misses = 0;

function toRound(v: any): PvpRound {
  const s = STATES[v.state], onTile = (v.onTile as bigint[]).map(toGwei);
  return {
    id: Number(v.id), startedAt: Number(v.startedAt) * 1000, closeAt: Number(v.closeAt) * 1000, drand: Number(v.drandRound), state: s, over: s !== "open", tile: Number(v.tile),
    bonanza: v.bonanza, matched: v.matched, players: Number(v.players), bets: Number(v.bets), unpaid: Number(v.unpaid), prize: toGwei(v.prize), extra: toGwei(v.extra), random: v.random, onTile, pot: sum(onTile),
  };
}
export const tilesOf = (bits: number) => TILE_NUMBERS.filter((t) => (bits >> (t - 1)) & 1);

function keep(v: any) {
  const r = toRound(v), old = known.get(r.id);
  // over is final, and bets only get more: a node that lags behind can't take them back
  if (old && ((old.over && !r.over) || r.bets < old.bets || (old.over && r.unpaid > old.unpaid))) return;
  known.set(r.id, r);
}

const NEWEST = 3, FIRST = 15, PAGE = 200, KEEP_BETS = 4;
/** Rounds whose bets aren't all here: the one that takes bets and the ones before it that are on show. */
const missing = () => [...known.values()].filter((r) => r.id > state.open - 2 && r.bets > (bets.get(r.id)?.length ?? 0)).map((r) => r.id);

async function read() {
  if (!PVP_READY) { state = { ...state, loaded: true }; tell(); return; }
  try {
    const top = Math.max(0, ...known.keys());
    const late = [...known.values()].filter((r) => r.id <= top - NEWEST && r.closeAt && (!r.over || r.unpaid)).slice(0, 5);
    for (let i = 0; i < 5; i++) {
      const more = missing();
      if (i && !more.length) break;
      const [info, list, ...rest] = await readMany([
        pvp("info"), pvp("roundsFrom", 0n, BigInt(known.size ? NEWEST : FIRST)), ...late.map((r) => pvp("getRound", BigInt(r.id))),
        ...more.map((id) => pvp("betsOf", BigInt(id), BigInt(bets.get(id)?.length ?? 0), BigInt(PAGE))),
      ]);
      if (!info || !list) throw new Error("no answer");
      // the tab may have slept through more rounds than are read each time
      const gap = known.size && Number(list[list.length - 1]?.id ?? 0) > top + 1 ? (await readMany([pvp("roundsFrom", 0n, BigInt(FIRST))]))[0] : null;
      for (const v of [...(gap ?? []), ...list, ...rest.slice(0, late.length)]) if (v) keep(v);
      rest.slice(late.length).forEach((part, k) => {
        if (part) bets.set(more[k], [...(bets.get(more[k]) ?? []), ...(part as any[]).map((b) => ({ player: String(b.player).toLowerCase(), each: toGwei(b.each), tiles: tilesOf(Number(b.tiles)) }))]);
      });
      const open = Math.max(state.loaded ? state.open : 0, Number(info.open));
      for (const id of bets.keys()) if (id < open - KEEP_BETS) bets.delete(id);
      misses = 0;
      publish({
        loaded: true, error: false, open, roundSeconds: Number(info.roundSeconds), minBet: toGwei(info.minBet), bonanzaPot: toGwei(info.bonanzaPot), fees: toGwei(info.fees),
        keepPercent: Number(info.keepPercent), matched: info.matched, paused: info.paused,
      });
    }
  } catch {
    if (++misses >= 3 && !state.error) publish({ error: true });
    if (!state.loaded && misses < 3) setTimeout(refreshPvp, 1200);
  }
}
let running: Promise<void> | null = null;
const load = () => (running ??= read().finally(() => { running = null; }));

function publish(patch: Partial<PvpState>) {
  const rounds = [...known.values()].sort((a, b) => b.id - a.id);
  const next = { ...state, ...patch, rounds, bets: Object.fromEntries(bets), complete: rounds.length > 0 && rounds[rounds.length - 1].id === 1 };
  // most reads bring nothing new; the page only hears about the others
  const now = JSON.stringify([next.loaded, next.error, next.open, next.roundSeconds, next.minBet, next.bonanzaPot, next.fees, next.keepPercent, next.matched, next.paused, rounds.length, rounds.slice(0, 12).map((r) => [r.id, r.state, r.bets, r.unpaid, r.closeAt]), rounds.filter((r) => !r.over).length, [...bets].map(([id, l]) => [id, l.length])]);
  state = next;
  if (now !== print) { print = now; tell(); }
}
const tell = () => listeners.forEach((l) => l());

/** The PvP page looks every 2.5 seconds; for the dot in the menu 12 are enough. */
const quick = poller(load, 2500), slow = poller(load, 12_000);
export const refreshPvp = () => { quick.refresh(); slow.refresh(); };
export const pvpNow = () => state;
export function usePvp(live = false): PvpState {
  React.useEffect(() => (live ? quick : slow).subscribe(() => {}), [live]);
  return React.useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state);
}
export const roundOf = (s: PvpState, id: number) => s.rounds.find((r) => r.id === id) ?? null;

/** The next page of older rounds. */
export async function loadOlderRounds(): Promise<boolean> {
  const oldest = Math.min(...known.keys());
  if (!Number.isFinite(oldest) || oldest <= 1) return true;
  const [list] = await readMany([pvp("roundsFrom", BigInt(oldest - 1), 20n)]).catch(() => [null]);
  if (!list) return false;
  for (const v of list) keep(v);
  publish({});
  return true;
}

/** One round's bets put together by player, in the order they came in. */
export function playersOf(r: PvpRound, list: PvpBet[] | undefined): PvpPlayer[] {
  const by = new Map<string, number[]>();
  for (const b of list ?? []) {
    const staked = by.get(b.player) ?? [...EMPTY];
    for (const t of b.tiles) staked[t - 1] += b.each;
    by.set(b.player, staked);
  }
  return [...by].map(([player, staked]) => ({ player, staked, tiles: TILE_NUMBERS.filter((t) => staked[t - 1] > 0), total: sum(staked), back: backOf(r, staked) }));
}

/* ------------------------------------------------------------ one wallet */

export type MyRound = { round: PvpRound; staked: number[]; total: number; back: number };
export type Boxes = { played: number; opened: number; ready: number; today: number };
export type PvpMine = { loaded: boolean; rounds: MyRound[]; boxes: Boxes; /** ETH a wallet didn't accept */ owed: number };
const NOBODY: PvpMine = { loaded: false, rounds: [], boxes: { played: 0, opened: 0, ready: 0, today: 0 }, owed: 0 };
let pokeMine = () => {};
export const refreshPvpMine = () => pokeMine();

/** The rounds, boxes and leftovers of one wallet, for the PvP page. */
export function usePvpMine(address: string | null): PvpMine {
  const [mine, setMine] = React.useState<PvpMine>(NOBODY);
  React.useEffect(() => {
    setMine(NOBODY);
    if (!address || !PVP_READY) return;
    let alive = true;
    const done = new Map<number, MyRound>();
    const p = poller(async () => {
      try {
        const [ids, boxes, owed] = await readMany([pvp("roundsOfPlayer", address, 0n, 25n), pvp("boxesOf", address), pvp("owed", address)]);
        if (!alive || !ids || !boxes) return;
        const need = (ids as bigint[]).map(Number).filter((id) => !done.has(id));
        const out = await readMany(need.flatMap((id) => [pvp("getRound", BigInt(id)), pvp("playerIn", BigInt(id), address)]));
        if (!alive) return;
        const fresh = new Map<number, MyRound>();
        need.forEach((id, i) => {
          const [v, x] = [out[2 * i], out[2 * i + 1]];
          if (!v || !x) return;
          const round = toRound(v), staked = (x[0] as readonly bigint[]).map(toGwei), one = { round, staked, total: sum(staked), back: Number(x[1]) / 1e9 };
          fresh.set(id, one);
          if (round.over && !round.unpaid) done.set(id, one);
        });
        const [played, opened, ready, today] = (boxes as bigint[]).map(Number);
        setMine({ loaded: true, rounds: (ids as bigint[]).map(Number).flatMap((id) => { const r = done.get(id) ?? fresh.get(id); return r ? [r] : []; }), boxes: { played, opened, ready, today }, owed: toGwei(owed ?? 0n) });
      } catch { /* the next try is seconds away */ }
    }, 8000);
    pokeMine = p.refresh;
    const off = p.subscribe(() => {});
    return () => { alive = false; off(); pokeMine = () => {}; };
  }, [address]);
  return mine;
}

/** What one wallet put into a round and got out of it, straight from the contract. Null when it couldn't be read. */
export async function myRound(id: number, address: string): Promise<MyRound | null> {
  const [v, x] = await readMany([pvp("getRound", BigInt(id)), pvp("playerIn", BigInt(id), address)]);
  if (!v || !x) return null;
  const staked = (x[0] as readonly bigint[]).map(toGwei);
  return { round: toRound(v), staked, total: sum(staked), back: Number(x[1]) / 1e9 };
}
/** The newest round a wallet is in, or null. */
export async function newestRoundOf(address: string): Promise<number | null> {
  const [ids] = await readMany([pvp("roundsOfPlayer", address, 0n, 1n)]);
  return ids?.length ? Number(ids[0]) : null;
}
