#!/usr/bin/env node
/**
 * GiwaBets Season 1 points indexer + read-only JSON API. No dependencies (Node 22+).
 *
 * It reads BetPlaced logs from the 8 game contracts and turns them into points:
 *   - Daily:  3 bets in one IST day                       -> +100 points
 *   - Weekly: most bets in the week (top 100), paid when the week ends
 *             rank 1 -> 10,000 · 2-5 -> 8,000 · 6-10 -> 5,000 · 11-50 -> 2,000 · 51-100 -> 1,000
 *   - Weeks run Sunday 00:00 IST -> Sunday 00:00 IST. Points add up across weeks.
 * Only bets of at least 0.01 ETH (the game's stake) count, and the contracts' owner
 * wallet is left out. Everything is derived from on-chain logs, so anyone can check it.
 *
 *   PORT=3917 DATA_FILE=/var/www/giwabets-points/state.json node points/index.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const RPC_URL = process.env.RPC_URL || "https://sepolia-rpc.giwa.io";
const PORT = Number(process.env.PORT || 3917); // 3210 is taken by another app on the VPS
const HOST = process.env.HOST || "127.0.0.1";
const DATA_FILE = process.env.DATA_FILE || path.resolve("points-state.json");
const SEASON_START = process.env.SEASON_START || "2026-11-29T00:00:00+05:30"; // Sunday 00:00 IST
const EXCLUDE = new Set(
  (process.env.EXCLUDE_WALLETS ?? "0x809be5c77b5167c1c189fc5f658cc97c2c4a1811")
    .toLowerCase().split(",").map((s) => s.trim()).filter(Boolean),
);
const MIN_STAKE_WEI = BigInt(process.env.MIN_STAKE_WEI || "10000000000000000"); // 0.01 ETH

const CONTRACTS = [
  "0x17b1B887da0985335AA3112a9a93CB34844BA562", // Coin Flip
  "0x7DBeB4311B620a27af9925232be1CC877E5dA7D3", // Hi-Lo
  "0x1BfFF6a04E53392Cf4A03FeE3c05e312AE8F0f8B", // Lucky Digit
  "0xD2abE17989bD5e2F54c95959D15DeCd6409F2b09", // Number 0-99
  "0x04764Cca2A234046Dbe68761aa268DD4c2F189dC", // Closest
  "0x68a94e5c4Eb96A560B78e4E83b1aECfF5293319F", // Perfect Block
  "0x9131DFc812321E7C93BA985Dad49FbBBd9cfc564", // Txn O/U
  "0x429Fa7120f24e4dDBd29a187a96cC27eC207281e", // Gas O/U
];
const BET_TOPICS = [
  "0x4f1eed5e863a822b0f9eb960dfdab2cc5a99beec4b191f2a7a9c7e28e5a15524", // BetPlaced(uint256,address,uint8,uint256)
  "0xa16988db649bdb4ec7cf0e32e4dbe1dd9dac70c28d09323c820d395740320b1b", // BetPlaced(uint256,address,uint16,uint256)
  "0x1b8a9031cb9351278d70a994f81536e9e08c91162e64f92b2fe4766fb7a891b4", // BetPlaced(uint256,address,uint256,uint256)
];

const DEPLOY_BLOCK = 32_158_812; // oldest of the 8 game contracts: the all-time bet count starts here
const DAILY_BETS = 3;
const DAILY_POINTS = 100;
const TIERS = [ // [first rank, last rank, points]
  [1, 1, 10000], [2, 5, 8000], [6, 10, 5000], [11, 50, 2000], [51, 100, 1000],
];
const MAX_RANGE = 10_000;  // the GIWA RPC rejects eth_getLogs over more than 10,000 blocks
const OVERLAP = 120;       // re-read the newest blocks each poll (lagging RPC nodes)
const POLL_MS = 10_000;
const CHUNK_GAP_MS = 400;  // ~2 req/s while catching up; the RPC allows ~7/s per IP and the engine shares it

/* ---------------- IST calendar: days and Sunday-start weeks ---------------- */
const IST_OFFSET = 19_800; // +05:30 in seconds
const dayOf = (ts) => Math.floor((ts + IST_OFFSET) / 86_400);
const weekOf = (ts) => Math.floor((dayOf(ts) + 4) / 7); // 1 Jan 1970 was a Thursday
const weekStart = (w) => (w * 7 - 4) * 86_400 - IST_OFFSET;
const dayStart = (d) => d * 86_400 - IST_OFFSET;
const tierPoints = (rank) => (TIERS.find(([a, b]) => rank >= a && rank <= b) || [0, 0, 0])[2];

/* ---------------- RPC ---------------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let rpcId = 0;
async function rpc(method, params) {
  for (let attempt = 0, delay = 1000; ; attempt++, delay *= 2) {
    try {
      const res = await fetch(RPC_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await res.json().catch(() => null);
      if (body && !body.error) return body.result;
      throw new Error(`${res.status} ${body?.error?.message || "bad response"}`);
    } catch (e) {
      if (attempt >= 4) throw e;
      await sleep(delay);
    }
  }
}
const hex = (n) => "0x" + n.toString(16);

/* ---------------- state ---------------- */
function freshState() {
  return { v: 2, seasonStart: SEASON_START, minStake: MIN_STAKE_WEI.toString(), startBlock: 0, scannedTo: 0, anchor: null, seen: {}, totalBets: 0, wallets: {} };
}
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (s.v === 2 && s.seasonStart === SEASON_START && s.minStake === MIN_STAKE_WEI.toString()) return s;
    console.log("season settings changed: starting a fresh index");
  } catch { /* first run */ }
  return freshState();
}
function saveState(s) {
  const tmp = DATA_FILE + ".tmp";
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(s));
  fs.renameSync(tmp, DATA_FILE);
}
const state = loadState();

/* GIWA (OP Stack) makes exactly one block per second, so a block's time follows from one anchor. */
const tsOf = (block) => state.anchor.ts + (block - state.anchor.block);

async function findStartBlock() {
  const seasonTs = Math.floor(new Date(SEASON_START).getTime() / 1000);
  const head = await rpc("eth_getBlockByNumber", ["latest", false]);
  let n = Number(head.number) - (Number(head.timestamp) - seasonTs);
  if (n > Number(head.number)) { // season not started yet: wait for that block, the board stays empty
    state.startBlock = n;
    state.anchor = { block: Number(head.number), ts: Number(head.timestamp) };
    console.log(`season starts at about block ${n} (${SEASON_START})`);
    return;
  }
  for (let i = 0; i < 4; i++) { // correct for any drift in block times
    const b = await rpc("eth_getBlockByNumber", [hex(n), false]);
    const diff = Number(b.timestamp) - seasonTs;
    if (diff === 0) break;
    n -= diff;
  }
  const b = await rpc("eth_getBlockByNumber", [hex(n), false]);
  state.startBlock = n;
  state.anchor = { block: n, ts: Number(b.timestamp) };
  console.log(`season starts at block ${n} (${new Date(state.anchor.ts * 1000).toISOString()})`);
}

function addBet(log) {
  const id = `${log.transactionHash}:${Number(log.logIndex)}`;
  if (state.seen[id] !== undefined) return;
  const block = Number(log.blockNumber);
  state.seen[id] = block;
  state.totalBets += 1; // every bet from every wallet, any stake, since the contracts were deployed
  if (block < state.startBlock) return; // before Season 1: counted above, earns no points
  const wallet = "0x" + log.topics[2].slice(26).toLowerCase();
  const amount = BigInt("0x" + log.data.slice(2 + 64, 2 + 128));
  if (amount < MIN_STAKE_WEI || EXCLUDE.has(wallet)) return;
  const ts = tsOf(block);
  const w = (state.wallets[wallet] ||= { days: {}, weeks: {} });
  const day = dayOf(ts), week = weekOf(ts);
  w.days[day] = (w.days[day] || 0) + 1;
  const wk = (w.weeks[week] ||= { bets: 0, last: 0 });
  wk.bets += 1;
  wk.last = Math.max(wk.last, block);
}

let head = 0;
let lastError = null;
let cache = null; // derived standings, rebuilt after each poll

async function poll() {
  if (!state.anchor) await findStartBlock();
  const h = await rpc("eth_getBlockByNumber", ["latest", false]);
  head = Number(h.number);
  const drift = Number(h.timestamp) - tsOf(head);
  if (Math.abs(drift) > 2) { // re-anchor if block times ever drift
    console.log(`block time drift ${drift}s: re-anchoring`);
    state.anchor = { block: head, ts: Number(h.timestamp) };
  }
  let from = state.scannedTo ? Math.max(DEPLOY_BLOCK, state.scannedTo - OVERLAP) : DEPLOY_BLOCK;
  while (from <= head) {
    const to = Math.min(from + MAX_RANGE - 1, head);
    const logs = await rpc("eth_getLogs", [{ address: CONTRACTS, topics: [BET_TOPICS], fromBlock: hex(from), toBlock: hex(to) }]);
    for (const log of logs) addBet(log);
    state.scannedTo = to;
    for (const [id, b] of Object.entries(state.seen)) if (b < to - 2000) delete state.seen[id];
    saveState(state);        // progress survives a restart during the first long catch-up
    cache = buildStandings(); // the API answers while catching up
    from = to + 1;
    if (from <= head) await sleep(CHUNK_GAP_MS);
  }
  for (const [id, b] of Object.entries(state.seen)) if (b < state.scannedTo - 2000) delete state.seen[id];
  saveState(state);
  cache = buildStandings();
  lastError = null;
}

/* ---------------- standings ---------------- */
function rankWeek(week) {
  const rows = [];
  for (const [wallet, w] of Object.entries(state.wallets)) {
    const wk = w.weeks[week];
    if (wk && wk.bets > 0) rows.push({ wallet, bets: wk.bets, last: wk.last });
  }
  // most bets first; on a tie, whoever got there first (earlier last bet) ranks higher
  rows.sort((a, b) => b.bets - a.bets || a.last - b.last || (a.wallet < b.wallet ? -1 : 1));
  return rows.map((r, i) => ({ rank: i + 1, wallet: r.wallet, bets: r.bets, points: tierPoints(i + 1) }));
}

function buildStandings() {
  const now = Math.floor(Date.now() / 1000);
  const thisWeek = weekOf(now);
  const firstWeek = weekOf(Math.floor(new Date(SEASON_START).getTime() / 1000));
  const weeks = {};
  for (let w = firstWeek; w <= thisWeek; w++) weeks[w] = rankWeek(w);
  const totals = {};
  for (const [wallet, w] of Object.entries(state.wallets)) {
    const daily = Object.values(w.days).filter((n) => n >= DAILY_BETS).length * DAILY_POINTS;
    totals[wallet] = { daily, weekly: 0 };
  }
  for (let w = firstWeek; w < thisWeek; w++) { // tier points only once a week has ended
    for (const r of weeks[w]) if (r.points) totals[r.wallet].weekly += r.points;
  }
  return { builtAt: now, thisWeek, firstWeek, weeks, totals };
}

function weekInfo(w) {
  const start = weekStart(w);
  return { index: w, start: new Date(start * 1000).toISOString(), end: new Date((start + 7 * 86_400) * 1000).toISOString() };
}

function leaderboard() {
  const c = cache;
  const now = Math.floor(Date.now() / 1000);
  const rows = c.weeks[c.thisWeek] || [];
  const last = c.thisWeek > c.firstWeek ? (c.weeks[c.thisWeek - 1] || []) : [];
  return {
    season: { name: "Season 1", start: SEASON_START },
    week: { ...weekInfo(c.thisWeek), resetsInSec: weekStart(c.thisWeek + 1) - now },
    players: rows.length,
    top: rows.slice(0, 100),
    lastWeek: last.length ? { ...weekInfo(c.thisWeek - 1), top: last.slice(0, 10) } : null,
    rules: { dailyBets: DAILY_BETS, dailyPoints: DAILY_POINTS, tiers: TIERS, minStakeWei: MIN_STAKE_WEI.toString() },
    indexedTo: state.scannedTo,
    totalBets: state.totalBets,
    updatedAt: new Date(c.builtAt * 1000).toISOString(),
  };
}

function profile(wallet) {
  const c = cache;
  const now = Math.floor(Date.now() / 1000);
  const w = state.wallets[wallet] || { days: {}, weeks: {} };
  const totals = c.totals[wallet] || { daily: 0, weekly: 0 };
  const today = dayOf(now);
  const todayBets = w.days[today] || 0;
  const row = (c.weeks[c.thisWeek] || []).find((r) => r.wallet === wallet);
  const history = [];
  for (let wk = c.firstWeek; wk < c.thisWeek; wk++) {
    const r = (c.weeks[wk] || []).find((x) => x.wallet === wallet);
    if (r) history.push({ ...weekInfo(wk), bets: r.bets, rank: r.rank, points: r.points });
  }
  return {
    wallet,
    excluded: EXCLUDE.has(wallet),
    points: { total: totals.daily + totals.weekly, daily: totals.daily, weekly: totals.weekly },
    today: { bets: todayBets, needed: DAILY_BETS, earned: todayBets >= DAILY_BETS, resetsInSec: dayStart(today + 1) - now },
    week: { ...weekInfo(c.thisWeek), bets: row ? row.bets : 0, rank: row ? row.rank : null, projected: row ? row.points : 0 },
    history,
    indexedTo: state.scannedTo,
  };
}

/* ---------------- HTTP API ---------------- */
function send(res, code, body) {
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "GET") return send(res, 405, { error: "GET only" });
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/health") {
    return send(res, cache ? 200 : 503, { ok: !!cache, head, indexedTo: state.scannedTo, behind: head - state.scannedTo, error: lastError });
  }
  if (!cache) return send(res, 503, { error: "indexing, try again in a few seconds" });
  if (url.pathname === "/stats") return send(res, 200, { totalBets: state.totalBets, indexedTo: state.scannedTo, head, behind: head - state.scannedTo });
  if (url.pathname === "/leaderboard") return send(res, 200, leaderboard());
  const m = url.pathname.match(/^\/profile\/(0x[0-9a-fA-F]{40})$/);
  if (m) return send(res, 200, profile(m[1].toLowerCase()));
  if (url.pathname === "/") return send(res, 200, { service: "giwabets-points", endpoints: ["/leaderboard", "/profile/:wallet", "/stats", "/health"] });
  return send(res, 404, { error: "not found" });
}).listen(PORT, HOST, () => console.log(`points API on http://${HOST}:${PORT} · data ${DATA_FILE}`));

(async function loop() {
  for (;;) {
    try { await poll(); } catch (e) { lastError = String(e.message || e); console.error("poll failed:", lastError); }
    await sleep(POLL_MS);
  }
})();
