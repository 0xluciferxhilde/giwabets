#!/usr/bin/env node
/**
 * GiwaBets leaderboard: a small index of all bets with a read-only JSON API.
 *
 * GBP (GiwaBets Points) live in their own contract: 10 for every bet on the 8 games, and what PvP players find in
 * their Mystery Boxes. This program only puts wallets in order:
 *   - all time: most GBP first; on a tie, whoever got there first
 *   - this week: most bets on the 8 games since Sunday 00:00 IST
 * It reads the contracts listed in shared/gbets.json, so anyone can work the same list out from the chain.
 *
 *   PORT=3917 DATA_FILE=/var/www/giwabets-points/state.json node points/index.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { formatEther, toEventSelector } from "viem";
import { deployed, ethOf, getBlock, hex, isAddress, readMany, rpc, sleep } from "../engine/chain.mjs";

const PORT = Number(process.env.PORT || 3917); // 3210 is taken by another app on the VPS
const HOST = process.env.HOST || "127.0.0.1";
const DATA_FILE = process.env.DATA_FILE || path.resolve("points-state.json");
const EXCLUDE = new Set((process.env.EXCLUDE_WALLETS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean));
const POLL_MS = Number(process.env.POLL_MS || 8000);
const PAGE = 150;                  // bets read per request
const TOP = 100;

const live = deployed();
if (!live) console.log("The contracts aren't on the chain yet (engine/setup.mjs). Restart this program after that.");

/* ---------------- IST calendar: Sunday-start weeks ---------------- */
const IST_OFFSET = 19_800; // +05:30 in seconds
const weekOf = (ts) => Math.floor((Math.floor((ts + IST_OFFSET) / 86_400) + 4) / 7); // 1 Jan 1970 was a Thursday
const weekStart = (w) => (w * 7 - 4) * 86_400 - IST_OFFSET;
const iso = (sec) => new Date(sec * 1000).toISOString();

/* ---------------- state ---------------- */
/** wallets: address -> { gbp, bets, last, weeks: { week: [bets, time of the last one] } }
 *  boxes: the block up to which Mystery Boxes have been looked for */
const fresh = () => ({ v: 3, games: live?.games.address, seen: 0, wallets: {} });
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (s.v === 3 && s.games === live?.games.address) return s;
    console.log("different contracts: starting a fresh index");
  } catch { /* first run */ }
  return fresh();
}
function saveState() {
  const tmp = DATA_FILE + ".tmp";
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, DATA_FILE);
}
let state = loadState();
let facts = null;   // totals read from the contracts at the last poll
let board = null;   // what /board answers, rebuilt after each poll
let ranks = null;   // wallet -> { rank, week }
let lastError = null;
let wrong = 0;

/** Reads bets the index hasn't seen, oldest first, and the GBP of everyone who placed one. */
async function readBets(total) {
  while (state.seen < total) {
    // 20 older ones as well, so that bets placed in between don't push the first unseen one off the page
    const skip = Math.max(0, total - state.seen - PAGE + 20);
    const [now, list] = await readMany([[live.games, "betCount"], [live.games, "latestBets", [BigInt(skip), BigInt(PAGE)]]]);
    if (now == null || !list) throw new Error("the games contract didn't answer");
    const next = [...list].map((b) => ({ n: Number(b.number), who: b.player.toLowerCase(), at: Number(b.placedAt) })).sort((a, b) => a.n - b.n).filter((b) => b.n > state.seen);
    total = Number(now);
    if (!next.length || next[0].n !== state.seen + 1) { await sleep(300); continue; } // new bets came in between: ask again
    const who = [...new Set(next.map((b) => b.who))];
    const gbp = await readMany(who.map((w) => [live.gbp, "earned", [w]]));
    if (gbp.some((x) => x == null)) throw new Error("the GBP contract didn't answer");
    for (const b of next) {
      const w = (state.wallets[b.who] ||= { gbp: 0, bets: 0, last: 0, weeks: {} });
      const wk = (w.weeks[weekOf(b.at)] ||= [0, 0]);
      wk[0]++; wk[1] = b.at; w.last = b.at; w.bets++;
      for (const k of Object.keys(w.weeks)) if (Number(k) < weekOf(b.at) - 4) delete w.weeks[k];
    }
    who.forEach((w, i) => { state.wallets[w].gbp = Number(formatEther(gbp[i])); });
    state.seen = next[next.length - 1].n;
    saveState();
    if (state.seen < total) await sleep(250);
  }
}

const OPENED = toEventSelector("BoxOpened(address,uint256,uint256,uint256)");
/** GBP from Mystery Boxes. The contract keeps no list of them, but its event log does: 10,000 blocks per request at most. */
async function readBoxes() {
  if (!live.pvp) return;
  const head = await getBlock(), end = head.number - 5; // a node that is a little behind would leave out the newest ones
  for (let from = (state.boxes ?? live.pvpFrom - 1) + 1; from <= end; from = state.boxes + 1) {
    const to = Math.min(end, from + 9_998);
    const logs = await rpc("eth_getLogs", [{ address: live.pvp.address, topics: [OPENED], fromBlock: hex(from), toBlock: hex(to) }]);
    const last = new Map(logs.map((l) => [`0x${l.topics[1].slice(26)}`.toLowerCase(), head.time - (head.number - Number(l.blockNumber))])); // one block a second
    const who = [...last.keys()], gbp = await readMany(who.map((w) => [live.gbp, "earned", [w]]));
    if (gbp.some((x) => x == null)) throw new Error("the GBP contract didn't answer");
    who.forEach((w, i) => {
      const x = (state.wallets[w] ||= { gbp: 0, bets: 0, last: 0, weeks: {} });
      x.gbp = Number(formatEther(gbp[i]));
      x.last = Math.max(x.last, last.get(w));
    });
    state.boxes = to;
    if (who.length || to < end) { saveState(); await sleep(250); }
  }
}

async function poll() {
  const g = live.games;
  const [betCount, players, minters, supply, minEth, perDay, rounds, engine] = await readMany([
    [g, "betCount"], [g, "playerCount"], [live.gbets, "minters"], [live.gbets, "totalSupply"], [live.gbets, "minEth"], [g, "pointBetsPerDay"], [g, "latestRounds", [5n]], [g, "engine"],
  ]);
  if ([betCount, players, minters, supply, rounds].some((x) => x == null)) throw new Error("the contracts didn't answer");
  facts = {
    bets: Number(betCount), players: Number(players), minters: Number(minters), minted: Number(minters) * 10_000, supply: Number(formatEther(supply)),
    minEth: Number(formatEther(minEth ?? 0n)), pointBetsPerDay: Number(perDay ?? 0), openUntil: Math.max(0, ...rounds.map((r) => Number(r.lockAt))), engine,
  };
  await readBets(facts.bets);
  await readBoxes().catch((e) => { throw new Error(`Mystery Boxes: ${e.shortMessage || e.message}`); });
  await build();
  lastError = null;
}

async function build() {
  const thisWeek = weekOf(Date.now() / 1000);
  const all = Object.entries(state.wallets).filter(([w]) => !EXCLUDE.has(w));
  const byGbp = all.map(([wallet, w]) => ({ wallet, gbp: w.gbp, last: w.last })).filter((r) => r.gbp > 0).sort((a, b) => b.gbp - a.gbp || a.last - b.last || (a.wallet < b.wallet ? -1 : 1));
  const week = all.map(([wallet, w]) => ({ wallet, bets: w.weeks[thisWeek]?.[0] ?? 0, last: w.weeks[thisWeek]?.[1] ?? 0 })).filter((r) => r.bets > 0).sort((a, b) => b.bets - a.bets || a.last - b.last || (a.wallet < b.wallet ? -1 : 1));
  const top = byGbp.slice(0, TOP), weekTop = week.slice(0, TOP);
  // bets and wins of the rows on show come straight from the contract
  const need = [...new Set([...top, ...weekTop].map((r) => r.wallet))];
  const totals = new Map((await readMany(need.map((w) => [live.games, "players", [w]]))).map((p, i) => [need[i], p && { bets: p[0], wins: p[1], won: Number(formatEther(p[4])) }]));
  const more = (w) => totals.get(w) ?? { bets: 0, wins: 0, won: 0 };

  // the index and the contract have to agree; if they stop doing so (a chain reorg), start over
  const off = Object.entries(state.wallets).some(([w, x]) => totals.get(w) && x.bets > totals.get(w).bets);
  wrong = off ? wrong + 1 : 0;
  if (wrong >= 3) { console.log("the index doesn't match the contract: reading everything again"); state = fresh(); wrong = 0; return; }

  ranks = new Map(byGbp.map((r, i) => [r.wallet, { rank: i + 1, gbp: r.gbp, week: null }]));
  week.forEach((r, i) => { const x = ranks.get(r.wallet) ?? { rank: null, gbp: 0 }; x.week = { rank: i + 1, bets: r.bets }; ranks.set(r.wallet, x); });
  board = {
    ...facts, engine: undefined, openUntil: undefined,
    week: { start: iso(weekStart(thisWeek)), end: iso(weekStart(thisWeek + 1)), players: week.length },
    top: top.map((r, i) => ({ rank: i + 1, wallet: r.wallet, gbp: r.gbp, ...more(r.wallet) })),
    weekTop: weekTop.map((r, i) => ({ rank: i + 1, wallet: r.wallet, bets: r.bets })),
    updatedAt: new Date().toISOString(),
  };
}

/* ---------------- is the round engine alive? ---------------- */
let fuel = { at: 0, eth: null };
/** For an uptime monitor: 200 while a round is open for bets, 503 when none is. */
async function engineStatus() {
  if (!live) return [503, { ok: false, error: "the contracts aren't on the chain yet" }];
  const [rounds] = await readMany([[live.games, "latestRounds", [5n]]]);
  if (!rounds) throw new Error("no answer");
  const until = Math.max(0, ...rounds.map((r) => Number(r.lockAt))), ok = until > Date.now() / 1000;
  if (facts?.engine && Date.now() - fuel.at > 60_000) fuel = { at: Date.now(), eth: Number(formatEther(await ethOf(facts.engine))) };
  return [ok ? 200 : 503, { ok, [ok ? "openUntil" : "lastRoundClosed"]: until ? iso(until) : null, engineWallet: facts?.engine ?? null, engineEth: fuel.eth }];
}
let status = { at: 0, answer: null };
const cachedStatus = async () => { if (Date.now() - status.at > 10_000) status = { at: Date.now(), answer: await engineStatus() }; return status.answer; };

/* ---------------- HTTP API ---------------- */
function send(res, code, body) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "GET") return send(res, 405, { error: "GET only" });
  const { pathname } = new URL(req.url, "http://x");
  if (pathname === "/health") return send(res, board ? 200 : 503, { ok: !!board, bets: facts?.bets ?? null, indexed: state.seen, error: lastError });
  if (pathname === "/engine") return void cachedStatus().then(([code, body]) => send(res, code, body), () => send(res, 503, { ok: false, error: "the GIWA RPC doesn't answer" }));
  if (pathname === "/") return send(res, 200, { service: "giwabets-points", endpoints: ["/board", "/board/:wallet", "/health", "/engine"] });
  if (!board) return send(res, 503, { error: "indexing, try again in a few seconds" });
  if (pathname === "/board") return send(res, 200, board);
  const m = pathname.match(/^\/board\/(0x[0-9a-fA-F]{40})$/);
  if (m && isAddress(m[1])) {
    const wallet = m[1].toLowerCase(), r = ranks.get(wallet);
    return send(res, 200, { wallet, rank: r?.rank ?? null, gbp: r?.gbp ?? 0, week: r?.week ?? { rank: null, bets: 0 }, players: ranks.size });
  }
  return send(res, 404, { error: "not found" });
}).listen(PORT, HOST, () => console.log(`points API on http://${HOST}:${PORT}, data ${DATA_FILE}`));

(async function loop() {
  await rpc("eth_chainId", []).catch(() => {});
  while (live) {
    try { await poll(); } catch (e) { lastError = String(e.shortMessage || e.message || e); console.error("poll failed:", lastError); }
    await sleep(POLL_MS);
  }
})();
