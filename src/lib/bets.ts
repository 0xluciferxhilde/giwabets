/** bets.ts — bets, read from the games contract: one wallet's, one round's, or everybody's.
 *  The contract keeps every bet with its result, so nothing has to be pieced together here. */
import React from "react";
import { pad, toEventSelector, type Abi } from "viem";
import { GAMES, GAMES_ABI, ORDER, READY, STATES, decodePick, gameId, type RoundState } from "./contracts";
import { poller, readMany, type Read } from "./read";
import { hex, rpc, sleep } from "./rpc";
import { headNow } from "./blocks";
import { chainNow } from "./clock";
import { OVERDUE_MS } from "./rounds";
import type { ModeId } from "./modes";

export type Bet = {
  /** bets are numbered from 1 in the order they were placed */
  number: number;
  player: string;
  mode: ModeId;
  roundId: number;
  pick: string;
  placedAt: number;                // ms
  settleAt: number;                // ms
  target: number;                  // number of the block that decides it
  line: number | null;             // Txn and Gas
  state: RoundState;
  settled: boolean;                // over: settled or refunded
  result: string;                  // empty until settled
  payout: number;                  // GBETS paid out; 0 for a lost bet
  win: boolean;
  /** should have been settled a while ago */
  overdue: boolean;
};

function toBet(v: any): Bet {
  const mode = ORDER[Number(v.game)], state = STATES[v.state], settleAt = Number(v.settleAt) * 1000;
  const payout = Number(v.payout / 10n ** 14n) / 1e4;
  return {
    number: Number(v.number), player: String(v.player).toLowerCase(), mode, roundId: Number(v.round), pick: decodePick(mode, v.pick),
    placedAt: Number(v.placedAt) * 1000, settleAt, target: Number(v.target), line: mode === "txou" || mode === "gasou" ? Number(v.line) : null,
    state, settled: state !== "open", result: state === "settled" ? decodePick(mode, v.result) : "",
    payout, win: state === "settled" && payout > 0, overdue: state === "open" && chainNow() > settleAt + OVERDUE_MS,
  };
}

const games = (fn: string, ...args: unknown[]): Read => ({ to: GAMES, abi: GAMES_ABI as Abi, fn, args });

/** Newest first; a bet that is over can't become open again because a node lags behind. */
function merge(into: Map<number, Bet>, list: any[]): Bet[] {
  for (const v of list) {
    const b = toBet(v), old = into.get(b.number);
    if (!(old?.settled && !b.settled)) into.set(b.number, b);
  }
  return [...into.values()].sort((a, b) => b.number - a.number);
}

/* ------------------------------------------------------------ one wallet */

export type History = {
  loaded: boolean;                 // the newest bets are here
  complete: boolean;               // so are all older ones
  error: boolean;                  // the last read failed; it tries again on its own
};
const PAGE = 100;                  // always covers everything that can still be open
const MORE = 200;
const MOST = 3000;                 // a wallet with more bets than this sees its newest ones
const MINE_MS = 6000;

/** Every bet of one wallet, newest first. Call this once (session.tsx) and share the result. */
export function useWalletBets(address: string | null) {
  const [bets, setBets] = React.useState<Bet[]>([]);
  const [history, setHistory] = React.useState<History>({ loaded: false, complete: false, error: false });
  const poke = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    setBets([]);
    setHistory({ loaded: false, complete: false, error: false });
    if (!address || !READY) return;
    let alive = true;
    const all = new Map<number, Bet>();
    let older = false;
    const readOlder = async () => {
      if (older) return;
      older = true;
      try {
        for (let skip = PAGE; alive && skip < MOST; skip += MORE) {
          const [list] = await readMany([games("betsOfPlayer", address, BigInt(skip), BigInt(MORE))]);
          if (!alive) return;
          if (!list) throw new Error("no answer");
          if (list.length) setBets(merge(all, list));
          if (list.length < MORE) break;
          await sleep(350);
        }
        if (alive) setHistory((h) => ({ ...h, complete: true }));
      } catch { older = false; }
    };
    const mine = poller(async () => {
      try {
        const [list] = await readMany([games("betsOfPlayer", address, 0n, BigInt(PAGE))]);
        if (!alive) return;
        if (!list) throw new Error("no answer");
        setBets(merge(all, list));
        setHistory((h) => ({ loaded: true, complete: h.complete || list.length < PAGE, error: false }));
        if (list.length === PAGE) void readOlder();
      } catch { if (alive) setHistory((h) => ({ ...h, error: true })); }
    }, MINE_MS);
    poke.current = mine.refresh;
    const off = mine.subscribe(() => {});
    return () => { alive = false; off(); poke.current = () => {}; };
  }, [address]);
  const refetch = React.useCallback(() => poke.current(), []);
  return { bets, history, refetch };
}

/* ------------------------------------------------------------- one round */

/** Everybody's bets in one round, newest first; null until they are read. */
export function useRoundBets(round: number | null): Bet[] | null {
  const [bets, setBets] = React.useState<Bet[] | null>(null);
  React.useEffect(() => {
    setBets(null);
    if (round == null || !READY) return;
    let alive = true;
    const all = new Map<number, Bet>();
    const p = poller(async () => {
      try {
        const [list] = await readMany([games("betsOfRound", BigInt(round), 0n, 200n)]);
        if (alive && list) setBets(merge(all, list));
      } catch { /* the next try is seconds away */ }
    }, 6000);
    pokeRound = p.refresh;
    const off = p.subscribe(() => {});
    return () => { alive = false; off(); };
  }, [round]);
  return bets;
}
let pokeRound = () => {};

/* -------------------------------------------------------------- everybody */

type Feed = { bets: Bet[]; total: number | null; loaded: boolean; error: boolean; searching: boolean };
let feed: Feed = { bets: [], total: null, loaded: false, error: false, searching: false };
const seen = new Map<number, Bet>();
const set = (patch: Partial<Feed>) => { feed = { ...feed, ...patch }; everyone.tell(); };

const everyone = poller(async () => {
  if (!READY) { set({ loaded: true }); return; }
  try {
    // far enough back to catch the results of bets that were still open the last time
    const waiting = feed.bets.filter((b) => !b.settled && !b.overdue).at(-1);
    const count = Math.min(300, Math.max(40, waiting && feed.total != null ? feed.total - waiting.number + 12 : 0));
    const [total, list] = await readMany([games("betCount"), games("latestBets", 0n, BigInt(count))]);
    if (!list) throw new Error("no answer");
    set({ bets: merge(seen, list), total: Number(total), loaded: true, error: false });
  } catch { if (!feed.error) set({ error: true }); }
}, 7000);

export const useFeed = () => React.useSyncExternalStore(everyone.subscribe, () => feed);
/** Read everybody's bets right after one is placed. */
export const refreshFeed = () => { everyone.refresh(); pokeRound(); };

/** The next page of older bets. */
export async function loadOlder() {
  const last = feed.bets.at(-1);
  if (feed.searching || !last || feed.total == null || last.number <= 1) return;
  set({ searching: true });
  try {
    const [total] = await readMany([games("betCount")]);
    const [list] = await readMany([games("latestBets", BigInt(Number(total) - last.number + 1), 100n)]);
    if (!list) throw new Error("no answer");
    set({ bets: merge(seen, list), searching: false, error: false });
  } catch { set({ searching: false, error: true }); }
}

/** Bets per market over the last two hours, as far as they have been read. Empty when nobody bet. */
export function useBetCounts(): Partial<Record<ModeId, number>> {
  const { bets } = useFeed();
  return React.useMemo(() => {
    const out: Partial<Record<ModeId, number>> = {};
    const since = chainNow() - 2 * 3_600_000;
    for (const b of bets) if (b.placedAt >= since) out[b.mode] = (out[b.mode] ?? 0) + 1;
    return out;
  }, [bets]);
}

/** The market with the most recent bets, once there are enough to mean something. */
export function hottest(counts: Partial<Record<ModeId, number>>): ModeId | null {
  const [top, next] = Object.entries(counts).sort((a, b) => b[1] - a[1]) as Array<[ModeId, number]>;
  return top && top[1] >= 3 && top[1] > (next?.[1] ?? 0) ? top[0] : null;
}

/* ----------------------------------------------------------- transactions */

/* The contract doesn't know the hash of the transaction a bet came in, the event log does. One request
 * covers 9,000 blocks (two and a half hours), so a list of recent bets needs one or two. */
const PLACED = toEventSelector("BetPlaced(uint256,address,uint256,uint256)");
const hashes = new Map<string, string>();
const asked = new Set<string>();
const waitingFor = new Set<() => void>();
const idOf = (round: number, game: number, player: string) => `${round}:${game}:${player.toLowerCase()}`;
const betId = (b: Bet) => idOf(b.roundId, gameId(b.mode), b.player);
/** The block a bet landed in. GIWA makes one block a second, so it follows from the deciding block. */
export const blockOf = (b: Bet) => b.target - Math.round((b.settleAt - b.placedAt) / 1000);

export function rememberTx(round: number, mode: ModeId, player: string, hash: string) {
  hashes.set(idOf(round, gameId(mode), player), hash);
  waitingFor.forEach((l) => l());
}

/** Looks up the transactions of the bets that are on screen. */
export function useTxs(bets: Bet[], player?: string | null): (b: Bet) => string | undefined {
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => { waitingFor.add(again); return () => { waitingFor.delete(again); }; }, []);
  const key = bets.map((b) => b.number).join();
  React.useEffect(() => {
    const need = bets.filter((b) => !hashes.has(betId(b)) && !asked.has(betId(b))).sort((a, b) => b.number - a.number);
    void (async () => {
      for (let i = 0; need.length && i < 4; i++) {
        const to = Math.min(blockOf(need[0]) + 2, headNow() ?? Infinity), from = to - 9000;
        const part = need.filter((b) => blockOf(b) > from);
        if (!part.length) break;
        part.forEach((b) => asked.add(betId(b)));
        need.splice(0, part.length);
        try {
          const logs = await rpc("eth_getLogs", [{ address: GAMES, topics: [PLACED, null, player ? pad(player as `0x${string}`) : null], fromBlock: hex(Math.max(0, Math.min(from, ...part.map(blockOf)) - 2)), toBlock: hex(to) }]);
          for (const l of logs as any[]) hashes.set(idOf(Number(l.topics[1]), Number(BigInt(l.data.slice(0, 66))), `0x${l.topics[2].slice(26)}`), l.transactionHash);
          waitingFor.forEach((l) => l());
        } catch { part.forEach((b) => asked.delete(betId(b))); }
      }
    })();
    // the bets on screen, not the array that holds them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, player]);
  return (b) => hashes.get(betId(b));
}
