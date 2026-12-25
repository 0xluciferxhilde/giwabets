/** blocks.ts — the live chain, shared by every chart and the header.
 *
 *  First load: the newest block, then the hashes of the 249 before it (one
 *  eth_call to Multicall3.getBlockHash) and gas for the last 1,024 (eth_feeHistory).
 *  Transaction counts have no such shortcut: a chart that shows them asks for the
 *  newest ones, and they are read slowly.
 *  After that it reads one block a second, which is how fast GIWA makes them.
 *  Nothing here is simulated.
 */
import React from "react";
import { decodeFunctionResult, encodeFunctionData, multicall3Abi } from "viem";
import { rpc, rpcBatch, hex, sleep } from "./rpc";
import { chainNow, syncClock } from "./clock";

export type LiveBlock = {
  number: number;
  /** null for blocks older than the first load could reach */
  hash: string | null;
  txCount: number | null;
  gasUsed: number | null;
};

type State = { head: number | null; headTs: number; blocks: LiveBlock[]; stalled: boolean };

const MAX_KEEP = 1024;
const HASHES = 249;           // BLOCKHASH reaches 256 back; stay inside it while the head moves
const TX_BATCH = 16;
const TX_GAP_MS = 1100;
const POLL_MS = 1000;
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
const HASH_ABI = [{ type: "function", name: "getBlockHash", stateMutability: "view", inputs: [{ name: "blockNumber", type: "uint256" }], outputs: [{ type: "bytes32" }] }] as const;

let state: State = { head: null, headTs: 0, blocks: [], stalled: false };
const listeners = new Set<() => void>();
const byNumber = new Map<number, LiveBlock>();

function publish(patch: Partial<State> = {}) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

/** Rebuilds the public list from the map, newest last, without holes at the live end. */
function rebuild(head: number) {
  const out: LiveBlock[] = [];
  for (let n = head; n > head - MAX_KEEP; n--) {
    const b = byNumber.get(n);
    if (!b) break;
    out.push(b);
  }
  for (const n of byNumber.keys()) if (n <= head - MAX_KEEP) byNumber.delete(n);
  return out.reverse();
}

function put(n: number, facts: Partial<LiveBlock>) {
  const cur = byNumber.get(n);
  byNumber.set(n, cur ? { ...cur, ...facts } : { number: n, hash: null, txCount: null, gasUsed: null, ...facts });
}

const parse = (b: any): LiveBlock & { ts: number } => ({
  number: Number(b.number), hash: b.hash, txCount: b.transactions.length, gasUsed: Number(b.gasUsed), ts: Number(b.timestamp) * 1000,
});

async function readHashes(from: number, to: number) {
  const calls = [];
  for (let n = from; n <= to; n++) {
    calls.push({ target: MULTICALL as `0x${string}`, allowFailure: true, callData: encodeFunctionData({ abi: HASH_ABI, functionName: "getBlockHash", args: [BigInt(n)] }) });
  }
  const out = await rpc("eth_call", [{ to: MULTICALL, data: encodeFunctionData({ abi: multicall3Abi, functionName: "aggregate3", args: [calls] }) }, "latest"]);
  const res = decodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", data: out });
  res.forEach((r, i) => {
    if (r.success && BigInt(r.returnData) !== 0n) put(from + i, { hash: r.returnData });
  });
}

async function readGas(count: number, newest: number) {
  const f = await rpc("eth_feeHistory", [hex(Math.min(1024, count)), hex(newest), []]);
  const oldest = Number(f.oldestBlock);
  const limit = 60_000_000; // GIWA's block gas limit; the ratio is gasUsed / gasLimit
  (f.gasUsedRatio as number[]).forEach((r, i) => put(oldest + i, { gasUsed: Math.round(r * limit) }));
}

let txNewest = 0;            // how many of the newest blocks a chart wants without gaps
let txBusy = false;

/** The transaction counts still missing, newest first. */
function missingTx(head: number): number[] {
  const nums: number[] = [];
  const add = (n: number) => { const b = byNumber.get(n); if (b && b.txCount == null) nums.push(n); };
  for (let n = head - 1; n > head - txNewest && nums.length < TX_BATCH; n--) add(n);
  return nums;
}

async function readTxCounts() {
  if (txBusy) return;
  txBusy = true;
  try {
    for (let rounds = 0; rounds < 60 && running; rounds++) {
      const nums = state.head == null ? [] : missingTx(state.head);
      if (nums.length === 0) break;
      const res = await rpcBatch(nums.map((n) => ["eth_getBlockTransactionCountByNumber", [hex(n)]])).catch(() => [] as any[]);
      res.forEach((r, i) => { if (r != null) put(nums[i], { txCount: Number(r) }); });
      if (state.head) publish({ blocks: rebuild(state.head) });
      await sleep(TX_GAP_MS);
    }
  } finally { txBusy = false; }
}

/** A chart of transaction counts asks here for the newest blocks without gaps. */
export function wantTxHistory(newest: number) {
  if (newest <= txNewest) return;
  txNewest = newest;
  void readTxCounts();
}

/** Fills everything between two block numbers, in as few calls as possible. */
async function backfill(from: number, to: number) {
  await Promise.all([
    readHashes(Math.max(from, to - HASHES + 1), to).catch(() => {}),
    readGas(to - from + 1, to).catch(() => {}),
  ]);
}

let running = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let fails = 0;
let filledAt = 0;

async function tick() {
  const started = Date.now();
  try {
    const b = parse(await rpc("eth_getBlockByNumber", ["latest", false]));
    fails = 0;
    syncClock(b.ts);
    const { ts, ...facts } = b;
    if (state.head == null || b.number - state.head > HASHES) {
      byNumber.clear();
      put(b.number, facts);
      publish({ head: b.number, headTs: ts, blocks: rebuild(b.number), stalled: false });
      filledAt = Date.now();
      await backfill(b.number - MAX_KEEP + 1, b.number - 1);
      publish({ blocks: rebuild(state.head!) });
      // rounds and charts come first; the counts can wait a moment
      setTimeout(() => void readTxCounts(), 900);
    } else if (b.number > state.head) {
      const gap = b.number - state.head - 1;
      if (gap > 0 && gap <= 3) {
        const missing = await rpcBatch(Array.from({ length: gap }, (_, i) => ["eth_getBlockByNumber", [hex(state.head! + 1 + i), false]]));
        missing.forEach((m) => { if (m) { const { ts: _ts, ...f } = parse(m); put(f.number, f); } });
      } else if (gap > 3) {
        const from = state.head + 1;
        await backfill(from, b.number - 1);
        void readTxCounts();
      }
      put(b.number, facts);
      await release(b.number, ts);
    }
    // history that didn't arrive (refused request, long sleep) is asked for again
    if (state.blocks.length < 200 && Date.now() - filledAt > 8000) {
      filledAt = Date.now();
      await backfill(b.number - HASHES, b.number - 1);
      publish({ blocks: rebuild(state.head!) });
      void readTxCounts();
    }
  } catch {
    // each failure already includes a few retries, so two in a row means the network is out
    if (++fails >= 2 && !state.stalled) publish({ stalled: true });
  }
  if (running) timer = setTimeout(tick, Math.max(200, (fails ? Math.min(8000, 1000 * 2 ** fails) : POLL_MS) - (Date.now() - started)));
}

/** Two or three blocks that arrive together are shown one after another, not in one jump. */
async function release(to: number, ts: number) {
  const from = state.head! + 1;
  const n = to - from + 1;
  if (n <= 3) {
    for (let k = from; k <= to; k++) {
      publish({ head: k, headTs: ts - (to - k) * 1000, blocks: rebuild(k), stalled: false });
      if (k < to) await sleep(260);
    }
  } else publish({ head: to, headTs: ts, blocks: rebuild(to), stalled: false });
}

function start() {
  if (running || document.visibilityState === "hidden") return;
  running = true;
  void tick();
}
function stop() {
  running = false;
  if (timer) clearTimeout(timer);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (listeners.size === 0) return;
    if (document.visibilityState === "hidden") stop(); else start();
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  start();
  return () => { listeners.delete(cb); if (listeners.size === 0) stop(); };
}

/** Every block read so far, oldest first. Re-renders about once a second. */
export const useBlocks = () => React.useSyncExternalStore(subscribe, () => state.blocks);
export const useHead = () => React.useSyncExternalStore(subscribe, () => state.head);
export const useStalled = () => React.useSyncExternalStore(subscribe, () => state.stalled);
export const useLatest = () => React.useSyncExternalStore(subscribe, () => state.blocks[state.blocks.length - 1] ?? null);

export const headNow = () => state.head;
/** When a block was made, from its number (ms). */
export function timeOfBlock(n: number): number {
  return state.head == null ? chainNow() : state.headTs - (state.head - n) * 1000;
}

export type BlockFacts = { number: number; hash: string; txCount: number; gasUsed: string };

/** One block in full, for working its results out on the page. */
export function useBlockFacts(n: number | null) {
  const [data, setData] = React.useState<BlockFacts | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    setData(null);
    setFailed(false);
    if (n == null) return;
    let alive = true;
    rpc("eth_getBlockByNumber", [hex(n), false])
      .then((b) => { if (alive) setData({ number: Number(b.number), hash: b.hash, txCount: b.transactions.length, gasUsed: String(BigInt(b.gasUsed)) }); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [n]);
  return { data, failed };
}
