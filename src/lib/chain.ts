/** chain.ts — reads all game state straight from the GIWA Sepolia contracts.
 *
 *  There is no backend in the loop: rounds, pools, history, wallet bets and
 *  payouts are all read from the 8 game contracts / their events.
 */

import React from "react";
import { usePublicClient } from "wagmi";
import { decodeEventLog, formatEther, pad, toEventSelector, toHex } from "viem";
import { GAMES, GAME_BY_MODE, STATUS, type GameDef } from "./contracts";
import { CHAIN_ID } from "./config";
import type { RoundView } from "./api";
import type { ModeId } from "./modes";

/** how many recent roundIds to read per contract */
const WINDOW = 16;
const POLL_MS = 6000;

/* The 8 contracts share event layouts, so a single eth_getLogs covers all of them.
 * The GIWA RPC allows about 7 requests/s per IP, so fewer requests matter. */
const BET_TOPICS = [
  toEventSelector("BetPlaced(uint256,address,uint8,uint256)"),
  toEventSelector("BetPlaced(uint256,address,uint16,uint256)"),
  toEventSelector("BetPlaced(uint256,address,uint256,uint256)"),
];
const PAYOUT_TOPIC = toEventSelector("Payout(uint256,address,uint256)");
const GAME_ADDRESSES = GAMES.map((g) => g.address);
const GAME_BY_ADDRESS = new Map(GAMES.map((g) => [g.address.toLowerCase(), g]));

type GameLog = { game: GameDef; eventName: string; args: any; block: number; id: string };

/** One eth_getLogs over all 8 game contracts, each log decoded with its own contract's ABI. */
async function getGameLogs(client: any, topics: Array<string | string[] | null>, from: bigint, to: bigint): Promise<GameLog[]> {
  const raw = (await client.request({
    method: "eth_getLogs",
    params: [{ address: GAME_ADDRESSES, topics, fromBlock: toHex(from), toBlock: toHex(to) }],
  })) as any[];
  const out: GameLog[] = [];
  for (const l of raw) {
    const game = GAME_BY_ADDRESS.get(String(l.address).toLowerCase());
    if (!game) continue;
    try {
      const d: any = decodeEventLog({ abi: game.abi, data: l.data, topics: l.topics });
      out.push({ game, eventName: d.eventName, args: d.args, block: Number(l.blockNumber), id: `${l.transactionHash}:${Number(l.logIndex)}` });
    } catch { /* not one of our events: skip */ }
  }
  return out;
}

export type ChainRoundRaw = {
  game: GameDef;
  roundId: number;
  lockAt: number;       // ms
  settleAt: number;     // ms
  status: number;
  poolA: number;        // ETH (binary: option 1 pool; pool games: total pool)
  poolB: number;        // ETH (binary only)
  betCount: number;
  targetBlockNumber: number;
  targetBlockHash: string;
  metric: number | null; // txCount / gasUsed for the O/U games
  result: bigint;
};

function decodeRound(game: GameDef, out: readonly any[]): ChainRoundRaw {
  const n = (v: any) => Number(v ?? 0);
  const eth = (v: any) => Number(formatEther(BigInt(v ?? 0)));
  const base = {
    game,
    roundId: n(out[0]),
    lockAt: n(out[1]) * 1000,
    settleAt: n(out[2]) * 1000,
    status: n(out[3]),
  };
  if (game.shape === "pool") {
    return {
      ...base,
      poolA: eth(out[4]), poolB: 0, betCount: n(out[5]),
      targetBlockNumber: n(out[6]), targetBlockHash: String(out[7]),
      metric: null, result: BigInt(out[8] ?? 0),
    };
  }
  if (game.shape === "binary") {
    return {
      ...base,
      poolA: eth(out[4]), poolB: eth(out[5]), betCount: n(out[6]),
      targetBlockNumber: n(out[7]), targetBlockHash: String(out[8]),
      metric: null, result: BigInt(out[9] ?? 0),
    };
  }
  return {
    ...base,
    poolA: eth(out[4]), poolB: eth(out[5]), betCount: n(out[6]),
    targetBlockNumber: n(out[7]), targetBlockHash: String(out[8]),
    metric: n(out[9]), result: BigInt(out[10] ?? 0),
  };
}

export type OnchainRound = RoundView & {
  /** per-game roundId for this shared round (contracts have their own counters) */
  modeRoundIds: Partial<Record<ModeId, number>>;
};

function buildRound(rawEntries: ChainRoundRaw[]): OnchainRound {
  // The engine can create two rounds for the same game at the same lockAt.
  // Collapse them to one per game so pools/bets aren't double-counted and the
  // carousel never shows a duplicate card: a settled copy wins over an unsettled
  // one, otherwise the newest roundId.
  const byMode = new Map<ModeId, ChainRoundRaw>();
  for (const e of rawEntries) {
    const cur = byMode.get(e.game.mode);
    if (!cur) { byMode.set(e.game.mode, e); continue; }
    const eSettled = e.status === STATUS.SETTLED;
    const curSettled = cur.status === STATUS.SETTLED;
    if (eSettled !== curSettled) {
      if (eSettled) byMode.set(e.game.mode, e);
    } else if (e.roundId > cur.roundId) {
      byMode.set(e.game.mode, e);
    }
  }
  const entries = [...byMode.values()];

  const lockAt = entries[0].lockAt;
  const settleAt = entries[0].settleAt;
  const modeRoundIds: Partial<Record<ModeId, number>> = {};
  const pools: RoundView["pools"] = [];
  let totalStaked = 0;
  let totalBets = 0;
  let settledCount = 0;
  let blockNumber = 0;
  let blockHash = "";
  let txCount = 0;
  let gasUsed = 0;

  for (const e of entries) {
    modeRoundIds[e.game.mode] = e.roundId;
    totalStaked += e.poolA + e.poolB;
    totalBets += e.betCount;
    if (e.status === STATUS.SETTLED) {
      settledCount++;
      if (e.targetBlockNumber) { blockNumber = e.targetBlockNumber; blockHash = e.targetBlockHash; }
      if (e.game.mode === "txou" && e.metric != null) txCount = e.metric;
      if (e.game.mode === "gasou" && e.metric != null) gasUsed = e.metric;
    }
    if (e.game.picks) {
      pools.push({ mode: e.game.mode, pick: e.game.picks[0], stake: e.poolA, players: Math.round(e.poolA / 0.01) });
      pools.push({ mode: e.game.mode, pick: e.game.picks[1], stake: e.poolB, players: Math.round(e.poolB / 0.01) });
    } else {
      pools.push({ mode: e.game.mode, pick: "", stake: e.poolA, players: e.betCount });
    }
  }

  const settled = settledCount > 0 && blockNumber > 0;
  const status: RoundView["status"] =
    settled ? "settled" : Date.now() >= lockAt ? "locked" : "open";

  const result = settled
    ? {
        block: { number: blockNumber, hash: blockHash, txCount, gasUsed: String(gasUsed) },
        perBet: [] as any[],
        outcomes: Object.fromEntries(
          entries
            .filter((e) => e.status === STATUS.SETTLED)
            .map((e) => [e.game.mode, e.game.decodeResult(e.result)]),
        ),
        stats: { players: totalBets, bets: totalBets, pool: totalStaked },
      }
    : null;

  return {
    id: Math.floor(lockAt / 1000),
    status,
    openAt: lockAt - Math.max(60_000, settleAt - lockAt),
    lockAt,
    settleAt,
    msToLock: Math.max(0, lockAt - Date.now()),
    msToSettle: Math.max(0, settleAt - Date.now()),
    targetBlock: settled
      ? { number: blockNumber, hash: blockHash, txCount, gasUsed: String(gasUsed) }
      : null,
    result,
    totalBets,
    totalStaked,
    players: totalBets,
    pools,
    modeRoundIds,
  };
}

/** Reads the recent rounds of all 8 contracts and groups them by lock time. */
export function useOnchainRounds(active: boolean) {
  const client = usePublicClient();
  const [live, setLive] = React.useState<OnchainRound[]>([]);
  const [history, setHistory] = React.useState<OnchainRound[]>([]);
  /** true once the contracts have been read at least once (so "0 live rounds" is real, not loading) */
  const [loaded, setLoaded] = React.useState(false);
  /** lockAt (ms) of the newest round found on-chain, live or not */
  const [lastRoundAt, setLastRoundAt] = React.useState<number | null>(null);
  const [nonce, setNonce] = React.useState(0);

  const refresh = React.useCallback(() => setNonce((n) => n + 1), []);

  React.useEffect(() => {
    if (!active || !client) return;
    let alive = true;

    const load = async () => {
      try {
        const counters = await Promise.all(
          GAMES.map((g) =>
            client.readContract({ address: g.address, abi: g.abi, functionName: "roundCounter" }).catch(() => null),
          ),
        );
        // every read failed → RPC problem, not "no rounds"; keep last known state
        if (counters.every((c) => c == null)) return;

        const calls: Array<{ game: GameDef; roundId: number }> = [];
        GAMES.forEach((g, i) => {
          const rc = Number(counters[i] ?? 0n);
          for (let id = Math.max(1, rc - WINDOW + 1); id <= rc; id++) calls.push({ game: g, roundId: id });
        });
        if (calls.length === 0) {
          if (alive) setLoaded(true);
          return;
        }

        const results = await client.multicall({
          allowFailure: true,
          contracts: calls.map((c) => ({
            address: c.game.address,
            abi: c.game.abi,
            functionName: "getRound",
            args: [BigInt(c.roundId)],
          })) as any,
        });

        const groups = new Map<number, ChainRoundRaw[]>();
        results.forEach((r, i) => {
          if (r.status !== "success" || !Array.isArray(r.result)) return;
          const raw = decodeRound(calls[i].game, r.result as readonly any[]);
          if (!raw.lockAt) return;
          const key = Math.floor(raw.lockAt / 1000);
          const arr = groups.get(key) || [];
          arr.push(raw);
          groups.set(key, arr);
        });

        const rounds = Array.from(groups.values()).map(buildRound).sort((a, b) => a.lockAt - b.lockAt);
        if (!alive) return;

        const now = Date.now();
        // keep every currently open/locked round live (backend runs ~5 concurrently)
        setLive(rounds.filter((r) => r.status !== "settled" && r.settleAt > now - 20_000));

        setHistory(rounds.filter((r) => r.status === "settled").sort((a, b) => b.lockAt - a.lockAt));
        setLastRoundAt(rounds.length > 0 ? rounds[rounds.length - 1].lockAt : null);
        setLoaded(true);
      } catch { /* rpc hiccup — keep last known state */ }
    };

    load();
    const id = setInterval(load, POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [active, client, nonce]);

  return { live, history, refresh, loaded, lastRoundAt };
}

/** Live chain head block number. */
export function useHead(active: boolean) {
  const client = usePublicClient();
  const [head, setHead] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!active || !client) return;
    let alive = true;
    const t = async () => {
      try { const b = await client.getBlockNumber({ cacheTime: 0 }); if (alive) setHead(Number(b)); } catch { /* */ }
    };
    t();
    const id = setInterval(t, 2000);
    return () => { alive = false; clearInterval(id); };
  }, [active, client]);
  return head;
}

export type PayoutEvent = { wallet: string; payout: number; mode: string; block: number };

/** Recent Payout events across all contracts (used by the winners ticker). */
export function usePayouts(active: boolean, lookback = 8000n) {
  const client = usePublicClient();
  const [payouts, setPayouts] = React.useState<PayoutEvent[]>([]);

  React.useEffect(() => {
    if (!active || !client) return;
    let alive = true;
    const load = async () => {
      try {
        const head = await client.getBlockNumber();
        const fromBlock = head > lookback ? head - lookback : 0n;
        const logs = await getGameLogs(client, [[PAYOUT_TOPIC]], fromBlock, head);
        if (!alive) return;
        setPayouts(
          logs
            .map((l) => ({
              wallet: String(l.args.winner),
              payout: Number(formatEther(BigInt(l.args.amount ?? 0n))),
              mode: l.game.mode as string,
              block: l.block,
            }))
            .sort((a, b) => b.block - a.block)
            .slice(0, 40),
        );
      } catch { /* */ }
    };
    load();
    const id = setInterval(load, 30000);
    return () => { alive = false; clearInterval(id); };
  }, [active, client, lookback]);

  return payouts;
}

export type BetEvent = { wallet: string; mode: string; pick: string; stake: number; block: number; key: string };

/** Recent BetPlaced events across all contracts — powers the live activity feed. */
export function useRecentBets(active: boolean, lookback = 4000n) {
  const client = usePublicClient();
  const [bets, setBets] = React.useState<BetEvent[]>([]);

  React.useEffect(() => {
    if (!active || !client) return;
    let alive = true;
    const load = async () => {
      try {
        const head = await client.getBlockNumber();
        const fromBlock = head > lookback ? head - lookback : 0n;
        const logs = await getGameLogs(client, [BET_TOPICS], fromBlock, head);
        if (!alive) return;
        setBets(
          logs
            .map((l) => ({
              wallet: String(l.args.player),
              mode: l.game.mode as string,
              pick: pickLabel(l.game, BigInt(l.args.pick ?? 0n)),
              stake: Number(formatEther(BigInt(l.args.amount ?? 0n))),
              block: l.block,
              key: l.id,
            }))
            .sort((a, b) => b.block - a.block)
            .slice(0, 40),
        );
      } catch { /* rpc hiccup — keep last known state */ }
    };
    load();
    const id = setInterval(load, 10000);
    return () => { alive = false; clearInterval(id); };
  }, [active, client, lookback]);

  return bets;
}

export type WalletBet = {
  mode: string;
  pick: string;
  stake: number;
  roundId: number;    // per-contract round id
  roundKey: number;   // shared round key (floor(lockAt/1000)) — matches OnchainRound.id
  block: number;      // chain block the bet tx landed in
  win: boolean;       // the pick matched the result (Closest: this wallet was nearest)
  refund: boolean;    // lost, but the contract paid part of the stake back (nobody won)
  payout: number;     // ETH paid to this wallet for this round (win or refund)
  status: number;     // on-chain round status
  settled: boolean;   // single source of truth for live vs ended
  overdue: boolean;   // settle time passed long ago but the round is still not settled
  lockAt: number;
  settledAt: number;  // scheduled settle time (ms)
  targetBlock: number;
};

/** Progress of the history scan, for loading / empty states. */
export type BetHistory = {
  loaded: boolean;        // the newest blocks have been read at least once
  scanning: boolean;      // still reading older blocks
  complete: boolean;      // read all the way back to the contracts' deployment
  oldestBlock: number | null;
  error: boolean;         // the last RPC attempt failed; it retries on its own
};

/* The GIWA RPC refuses eth_getLogs over more than 10,000 blocks (and any toBlock
 * past its head), so history is read in 10k-block chunks: newest first, so live
 * bets show at once, then older chunks back to the contracts' deployment in the
 * background. Results are cached in localStorage, so a returning wallet only
 * reads the blocks it hasn't seen. */
const MAX_RANGE = 10_000n;
const DEPLOY_BLOCK = 32_158_812n; // oldest of the 8 game contracts (Txn O/U, 31 Jul 2026)
const OVERLAP = 120n;             // re-read the newest blocks: covers RPC nodes that lag behind
const WAVE = 3;                   // older chunks read in parallel per step
const WAVE_GAP_MS = 700;          // pause between steps: about 3 req/s, under the RPC's ~7/s per-IP limit
const BETS_POLL_MS = 8000;
const OVERDUE_MS = 2 * 60_000;     // unsettled this long after its settle time: not live any more

const CONTRACTS_ID = GAME_ADDRESSES.map((a) => a.toLowerCase()).join(",");

type LogEntry = { id: string; kind: "bet" | "payout"; mode: ModeId; roundId: number; pick: string; wei: string; block: number };
type RoundEntry = { status: number; lockAt: number; settleAt: number; targetBlock: number; result: string };
/** `from`..`to` is the fully scanned block range (0 = nothing scanned yet). */
type BetStore = { v: 1; contracts: string; from: number; to: number; logs: LogEntry[]; rounds: Record<string, RoundEntry> };

const storeKey = (wallet: string) => `giwabets:bets:v1:${CHAIN_ID}:${wallet}`;
const emptyStore = (): BetStore => ({ v: 1, contracts: CONTRACTS_ID, from: 0, to: 0, logs: [], rounds: {} });

function loadStore(wallet: string): BetStore {
  try {
    const s = JSON.parse(localStorage.getItem(storeKey(wallet)) || "null");
    if (s && s.v === 1 && s.contracts === CONTRACTS_ID && Array.isArray(s.logs) && s.rounds) return s;
  } catch { /* corrupt or blocked storage: start fresh */ }
  return emptyStore();
}

function saveStore(wallet: string, s: BetStore) {
  try { localStorage.setItem(storeKey(wallet), JSON.stringify(s)); } catch { /* quota / private mode */ }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let delay = 800;
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= tries - 1) throw e;
      await wait(delay);
      delay *= 2;
    }
  }
}

function pickLabel(game: GameDef, v: bigint): string {
  if (game.picks) return v === 1n ? game.picks[0] : v === 2n ? game.picks[1] : "";
  if (game.mode === "digit") return Number(v).toString(16);
  return v.toString();
}

/** Every BetPlaced variant + Payout where this wallet is the indexed player (topic 2). */
async function fetchWalletLogs(client: any, wallet: `0x${string}`, from: bigint, to: bigint): Promise<LogEntry[]> {
  const logs = await withRetry(() => getGameLogs(client, [[...BET_TOPICS, PAYOUT_TOPIC], null, pad(wallet)], from, to));
  return logs.map((l) => {
    const isBet = l.eventName === "BetPlaced";
    return {
      id: l.id,
      kind: isBet ? "bet" : "payout",
      mode: l.game.mode,
      roundId: Number(l.args.roundId),
      pick: isBet ? pickLabel(l.game, BigInt(l.args.pick)) : "",
      wei: String(l.args.amount ?? 0n),
      block: l.block,
    } as LogEntry;
  });
}

function mergeLogs(s: BetStore, entries: LogEntry[]) {
  if (entries.length === 0) return;
  const seen = new Set(s.logs.map((l) => l.id));
  for (const e of entries) if (!seen.has(e.id)) { s.logs.push(e); seen.add(e.id); }
}

/** Read getRound for every round the wallet bet in that isn't known to be settled (settled is final). */
async function refreshRounds(client: any, s: BetStore) {
  const need = new Map<string, { game: GameDef; roundId: number }>();
  for (const l of s.logs) {
    if (l.kind !== "bet") continue;
    const key = `${l.mode}:${l.roundId}`;
    if (s.rounds[key]?.status === STATUS.SETTLED || need.has(key)) continue;
    const game = GAME_BY_MODE[l.mode];
    if (game) need.set(key, { game, roundId: l.roundId });
  }
  const list = [...need.values()];
  for (let i = 0; i < list.length; i += 100) {
    const slice = list.slice(i, i + 100);
    const res = await withRetry(() => client.multicall({
      allowFailure: true,
      batchSize: 0,
      contracts: slice.map((c) => ({ address: c.game.address, abi: c.game.abi, functionName: "getRound", args: [BigInt(c.roundId)] })),
    })) as any[];
    res.forEach((r, j) => {
      if (r.status !== "success" || !Array.isArray(r.result)) return;
      const raw = decodeRound(slice[j].game, r.result as readonly any[]);
      s.rounds[`${slice[j].game.mode}:${slice[j].roundId}`] = {
        status: raw.status, lockAt: raw.lockAt, settleAt: raw.settleAt,
        targetBlock: raw.targetBlockNumber, result: raw.result.toString(),
      };
    });
  }
}

function betOutcome(game: GameDef, pick: string, r: RoundEntry | undefined, paidWei: bigint) {
  if (!r || r.status !== STATUS.SETTLED) return { win: false, refund: false };
  // Closest pays the nearest guess (no refund branch); every other game wins on an exact match
  const win = game.mode === "closest" ? paidWei > 0n : pick !== "" && pick === game.decodeResult(BigInt(r.result));
  return { win, refund: !win && paidWei > 0n };
}

function buildBets(s: BetStore): WalletBet[] {
  const now = Date.now();
  const paid = new Map<string, bigint>();
  for (const l of s.logs) {
    if (l.kind !== "payout") continue;
    const key = `${l.mode}:${l.roundId}`;
    paid.set(key, (paid.get(key) ?? 0n) + BigInt(l.wei));
  }
  const out: WalletBet[] = [];
  for (const l of s.logs) {
    if (l.kind !== "bet") continue;
    const game = GAME_BY_MODE[l.mode];
    if (!game) continue;
    const key = `${l.mode}:${l.roundId}`;
    const r = s.rounds[key];
    const paidWei = paid.get(key) ?? 0n;
    const settled = r?.status === STATUS.SETTLED;
    const { win, refund } = betOutcome(game, l.pick, r, paidWei);
    out.push({
      mode: l.mode,
      pick: l.pick,
      stake: Number(formatEther(BigInt(l.wei))),
      roundId: l.roundId,
      roundKey: r ? Math.floor(r.lockAt / 1000) : 0,
      block: l.block,
      win,
      refund,
      payout: Number(formatEther(paidWei)),
      status: r ? r.status : STATUS.OPEN,
      settled,
      overdue: !settled && !!r && r.settleAt > 0 && now > r.settleAt + OVERDUE_MS,
      lockAt: r ? r.lockAt : 0,
      settledAt: r ? r.settleAt : 0,
      targetBlock: r ? r.targetBlock : 0,
    });
  }
  return out.sort((a, b) => b.block - a.block);
}

const NO_HISTORY: BetHistory = { loaded: false, scanning: false, complete: false, oldestBlock: null, error: false };

/**
 * Every bet one wallet placed on the 8 game contracts, with live/ended split by
 * the on-chain round status. Bets come from BetPlaced logs, results from getRound,
 * payouts from Payout logs. Call this once (App) and pass the result down.
 */
export function useWalletBets(address: string | null) {
  const client = usePublicClient();
  const [bets, setBets] = React.useState<WalletBet[]>([]);
  const [history, setHistory] = React.useState<BetHistory>(NO_HISTORY);
  const pokeRef = React.useRef<() => void>(() => {});
  const refetch = React.useCallback(() => pokeRef.current(), []);

  React.useEffect(() => {
    if (!client || !address) {
      setBets([]);
      setHistory(NO_HISTORY);
      pokeRef.current = () => {};
      return;
    }
    const wallet = address.toLowerCase() as `0x${string}`;
    const store = loadStore(wallet);
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const publish = () => { if (alive) setBets(buildBets(store)); };
    const report = (patch: Partial<BetHistory>) => { if (alive) setHistory((h) => ({ ...h, ...patch })); };
    const reachedDeploy = () => store.from > 0 && BigInt(store.from) <= DEPLOY_BLOCK;

    publish();
    setHistory({ loaded: store.to > 0, scanning: false, complete: reachedDeploy(), oldestBlock: store.from || null, error: false });

    // newest blocks: catch up from where we stopped to the current head
    let polling = false;
    let pollAgain = false;
    const poll = async () => {
      if (polling) { pollAgain = true; return; }
      polling = true;
      try {
        const head = await client.getBlockNumber({ cacheTime: 0 });
        let from = store.to > 0 ? BigInt(store.to) - OVERLAP : head - MAX_RANGE + 1n;
        if (from < DEPLOY_BLOCK) from = DEPLOY_BLOCK;
        for (let a = from; a <= head && alive; a += MAX_RANGE) {
          const b = a + MAX_RANGE - 1n < head ? a + MAX_RANGE - 1n : head;
          mergeLogs(store, await fetchWalletLogs(client, wallet, a, b));
          if (store.from === 0) store.from = Number(a);
          store.to = Number(b);
        }
        await refreshRounds(client, store);
        saveStore(wallet, store);
        publish();
        report({ loaded: true, error: false });
      } catch {
        report({ error: true });
      } finally {
        polling = false;
        if (pollAgain && alive) { pollAgain = false; void poll(); }
      }
    };

    // older blocks, newest to oldest, in parallel waves; a failed wave is retried later
    const scanOlder = async () => {
      if (!alive) return;
      if (store.from === 0) { timer = setTimeout(scanOlder, 5000); return; }
      if (reachedDeploy()) { report({ scanning: false, complete: true, oldestBlock: store.from }); return; }
      report({ scanning: true });
      try {
        while (alive && !reachedDeploy()) {
          const top = BigInt(store.from) - 1n;
          const ranges: Array<[bigint, bigint]> = [];
          for (let i = 0; i < WAVE; i++) {
            const b = top - BigInt(i) * MAX_RANGE;
            if (b < DEPLOY_BLOCK) break;
            const a = b - MAX_RANGE + 1n < DEPLOY_BLOCK ? DEPLOY_BLOCK : b - MAX_RANGE + 1n;
            ranges.push([a, b]);
          }
          const parts = await Promise.all(ranges.map(([a, b]) => fetchWalletLogs(client, wallet, a, b)));
          if (!alive) return;
          const found = parts.reduce((n, p) => n + p.length, 0);
          parts.forEach((p) => mergeLogs(store, p));
          store.from = Number(ranges[ranges.length - 1][0]);
          if (found > 0) { await refreshRounds(client, store); publish(); }
          saveStore(wallet, store);
          report({ oldestBlock: store.from, error: false });
          await wait(WAVE_GAP_MS);
        }
        report({ scanning: false, complete: reachedDeploy(), oldestBlock: store.from });
      } catch {
        report({ scanning: false, error: true });
        timer = setTimeout(scanOlder, 30_000);
      }
    };

    pokeRef.current = () => { void poll(); };
    void poll().then(() => { if (alive) timer = setTimeout(scanOlder, 2000); });
    const id = setInterval(() => { void poll(); }, BETS_POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
      if (timer) clearTimeout(timer);
      pokeRef.current = () => {};
    };
  }, [client, address]);

  return { bets, refetch, history };
}


/** Block facts for the Provably Fair panel — straight from the RPC. */
export function useBlockFacts(blockNumber: number | null) {
  const client = usePublicClient();
  const [data, setData] = React.useState<{ block: any; signals: any } | null>(null);
  const [err, setErr] = React.useState("");

  React.useEffect(() => {
    if (!client || blockNumber == null) return;
    let alive = true;
    setData(null); setErr("");
    client.getBlock({ blockNumber: BigInt(blockNumber) })
      .then((b) => {
        if (!alive) return;
        const block = {
          number: Number(b.number),
          hash: b.hash as string,
          txCount: b.transactions.length,
          gasUsed: String(b.gasUsed),
        };
        setData({ block, signals: { decimal: BigInt(block.hash).toString() } });
      })
      .catch((e) => alive && setErr(e?.shortMessage || e?.message || "failed"));
    return () => { alive = false; };
  }, [client, blockNumber]);

  return { data, err };
}
