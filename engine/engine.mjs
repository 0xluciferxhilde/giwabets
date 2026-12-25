#!/usr/bin/env node
/**
 * GiwaBets round engine: opens and settles the rounds of the 8 games (one round holds them all), and draws PvP rounds
 * (see pvp.mjs).
 *
 *   node engine/engine.mjs --watch                              shows what it would do; needs no key
 *   pm2 start engine/engine.mjs --name giwabets-engine
 *
 * How a round goes
 *   - A new round opens every 3 minutes and five are open at any time.
 *   - Betting closes 30 seconds before the end; the contract does that by itself.
 *   - The block made in the round's last second decides. The contract fixes its number when the round opens.
 *   - Settling goes out as soon as that block exists, so results are on the chain 1 to 3 seconds later, and
 *     winners are paid in the same transaction.
 *
 * The lines of Txn and Gas Over/Under are set when a round opens: the value that splits the last 10
 * minutes of blocks in half. They never change after that. GIWA's traffic has a rush in every tenth
 * minute (second 0 to 53), so rounds end at second 55, where all of them see ordinary traffic.
 *
 * It has no database. Everything it needs is read from the contract, so it can stop, crash or restart at any
 * moment and carries on from where the rounds are. Rounds that are too old to settle are refunded.
 */
import { decodeEventLog, encodeFunctionData, formatEther } from "viem";
import { ENGINE_ENV, LINE_BLOCKS, OPEN, accountsIn, deployed, getBlock, lineFor, readMany, readTraffic, rpc, same, sleep } from "./chain.mjs";
import { Pvp } from "./pvp.mjs";
import { Wallet } from "./wallet.mjs";

const WATCH = process.argv.includes("--watch");
// changed only by the tests
const EVERY = Number(process.env.ROUND_SECONDS || 180);
const CLOSE = Number(process.env.CLOSE_SECONDS || 30);
const SECOND = 55;                 // a round ends when time % EVERY is this
const AHEAD = 5;
const MIN_OPEN = Math.min(45, Math.floor(EVERY / 4)); // don't open a round that closes sooner than this
const WINDOW = 24;                 // newest rounds looked at
const HISTORY = 8191;              // after this many blocks a round can only be refunded
const PAY = 200;                   // bets the contract pays while settling; the rest in steps of the same size
const LOW_BALANCE = 1_000_000_000_000_000n; // 0.001 ETH, several days of transactions

const clock = () => new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" });
const at = (sec) => new Date(sec * 1000).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" });
const log = (...a) => console.log(clock(), ...a);
const num = (n) => Number(n).toLocaleString("en-US");
const bets = (n) => `${num(n)} ${n === 1 ? "bet" : "bets"}`;

const live = deployed();
if (!live) { console.error("The contracts aren't on the chain yet. Run: node engine/setup.mjs"); process.exit(1); }
const games = live.games;
const pvp = live.pvp && new Pvp(live.pvp, log);

const rounds = new Map();          // id -> round
const traffic = new Map();         // block number -> { tx, gas }
const finished = new Map();        // key of a confirmed action -> when; a slow RPC node may still show the old state
const failed = new Map();          // key -> { times, until }

/* ------------------------------------------------------------- reading rounds */

async function readRounds() {
  const big = [...rounds.values()].filter((r) => r.state !== OPEN && r.bets > PAY && r.unpaid !== 0);
  const [list, ...left] = await readMany([[games, "latestRounds", [BigInt(WINDOW)]], ...big.map((r) => [games, "unpaid", [BigInt(r.id)]])]);
  if (!list) throw new Error("the contract didn't answer");
  big.forEach((r, i) => { if (left[i] != null) r.unpaid = Number(left[i]); });
  for (const v of list) {
    const id = Number(v.id), old = rounds.get(id);
    // settled is final: a node that lags behind can't take it back
    if (old && old.state !== OPEN && v.state === OPEN) continue;
    rounds.set(id, { id, lockAt: Number(v.lockAt), settleAt: Number(v.settleAt), target: Number(v.target), state: v.state, bets: v.bets.reduce((s, n) => s + Number(n), 0), unpaid: old?.unpaid });
  }
  const newest = Math.max(0, ...rounds.keys());
  for (const id of rounds.keys()) if (id <= newest - WINDOW - 6) rounds.delete(id);
}

/* ------------------------------------------------------------ what to do next */

/** The next five lock/settle times: the ones already open, then every 3 minutes after them. */
function slots(now) {
  const list = [...rounds.values()].filter((r) => r.lockAt >= now + MIN_OPEN).sort((a, b) => a.lockAt - b.lockAt);
  while (list.length < AHEAD) {
    const last = list[list.length - 1];
    const from = last ? last.settleAt + Math.floor(EVERY * 0.6) : now + MIN_OPEN + CLOSE;
    const settleAt = from + ((((SECOND - from) % EVERY) + EVERY) % EVERY);
    list.push({ lockAt: settleAt - CLOSE, settleAt });
  }
  return list.slice(0, AHEAD);
}

function plan(head) {
  const todo = [];
  for (const r of rounds.values()) {
    const age = head.number - r.target;
    if (r.state !== OPEN) { if (r.bets > PAY && r.unpaid !== 0) todo.push({ rank: 1, kind: "pay", key: `pay:${r.id}:${r.unpaid}`, r, label: `pay round ${r.id}` }); }
    else if (age > HISTORY + 1) todo.push({ rank: 3, kind: "refund", key: `refund:${r.id}`, r, label: `refund round ${r.id}` });
    else if (age >= 0 && age <= HISTORY - 60) todo.push({ rank: 0, kind: "settle", key: `settle:${r.id}`, r, label: `settle round ${r.id}` });
  }
  const have = new Set([...rounds.values()].map((r) => r.lockAt));
  for (const s of slots(head.time)) if (!have.has(s.lockAt)) todo.push({ rank: 2, kind: "open", key: `open:${s.lockAt}`, slot: s, label: `open the round for ${at(s.settleAt)}` });
  if (pvp) todo.push(...pvp.plan(head));
  return todo.filter((a) => !finished.has(a.key) && !(failed.get(a.key)?.until > Date.now())).sort((a, b) => a.rank - b.rank);
}

/* -------------------------------------------------------------- transactions */

async function build(a, head) {
  if (a.pvp) return pvp.build(a);
  const tx = (functionName, args, gas) => ({ key: a.key, label: a.label, to: games.address, data: encodeFunctionData({ abi: games.abi, functionName, args }), gas: BigInt(gas), a });
  if (a.kind === "open") {
    const [txLine, gasLine] = [lineFor("tx", traffic, head.number), lineFor("gas", traffic, head.number)];
    if (!txLine || !gasLine) return null; // not enough blocks read yet
    Object.assign(a, { txLine, gasLine });
    return tx("openRound", [BigInt(a.slot.lockAt), BigInt(a.slot.settleAt), BigInt(txLine), BigInt(gasLine)], 350_000);
  }
  const id = BigInt(a.r.id), pay = 60_000 * Math.min(a.r.unpaid ?? a.r.bets, PAY);
  if (a.kind === "pay") return tx("pay", [id, BigInt(PAY)], 250_000 + pay);
  if (a.kind === "refund") return tx("refund", [id], 300_000 + pay);
  a.block = a.r.target === head.number ? head : await getBlock(a.r.target);
  return tx("settle", [id, a.block.hash, BigInt(a.block.tx), BigInt(a.block.gas)], 350_000 + pay);
}

/** Why a transaction failed, as the contract words it. */
async function reason(tx, from) {
  try { await rpc("eth_call", [{ from, to: tx.to, data: tx.data }, "latest"]); return "it works now"; }
  catch (e) { return String(e.message).replace(/^eth_call: /, "").slice(0, 140); }
}

function paidIn(receipt) {
  let n = 0, sum = 0n;
  for (const l of receipt.logs) {
    if (!same(l.address, games.address)) continue;
    try { const d = decodeEventLog({ abi: games.abi, data: l.data, topics: l.topics }); if (d.eventName === "BetPaid") { n++; sum += d.args.amount; } } catch { /* another event */ }
  }
  return `${n} paid, ${formatEther(sum)} GBETS`;
}

async function done(d, wallet) {
  const { a } = d.tx;
  if (!d.ok) {
    const why = await reason(d.tx, wallet.account.address);
    if (a.pvp) pvp.readAt = 1; // see what it looks like now
    if (a.pvp && /already over|nothing to return/.test(why)) { finished.set(d.key, Date.now()); log(`${a.label}: somebody else was faster`); return; }
    const f = failed.get(d.key) || { times: 0 };
    f.times++;
    f.until = Date.now() + Math.min(600_000, 3000 * 2 ** f.times);
    failed.set(d.key, f);
    log(`! ${a.label} failed: ${why}`);
    return;
  }
  finished.set(d.key, Date.now());
  failed.delete(d.key);
  if (a.pvp) log(pvp.told(a, d.receipt));
  else if (a.kind === "open") log(`opened the round for ${at(a.slot.settleAt)}: lines ${num(a.txLine)} transactions, ${num(a.gasLine)} gas`);
  else if (a.kind === "settle") log(`settled round ${a.r.id} on block ${num(a.block.number)}, ${Number(d.receipt.blockNumber) - a.block.number} s after it was made: ${bets(a.r.bets)}, ${paidIn(d.receipt)}`);
  else log(`${a.label}: ${paidIn(d.receipt)}`);
}

/* ---------------------------------------------------------------------- run */

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopping = true; });

/** Keeps trying until the RPC answers, so a bad minute at start doesn't end the program. */
async function patiently(what, fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (stopping) throw e;
      if (i % 10 === 3) log(`! ${what}: ${e.shortMessage || e.message}. Still trying`);
      await sleep(Math.min(10_000, 1000 * (i + 1)));
    }
  }
}

async function main() {
  const engine = await patiently("Reading the contract", async () => { const [e] = await readMany([[games, "engine"]]); if (!e) throw new Error("no answer"); return e; });
  log(`GiwaBets engine${WATCH ? " (watching only, nothing is sent)" : ""}. Games at ${games.address}, ${pvp ? `PvP at ${live.pvp.address}` : "no PvP contract yet"}, engine wallet ${engine}`);

  let wallet = null;
  if (!WATCH) {
    const accounts = accountsIn(ENGINE_ENV, "ENGINE_KEY"), mine = accounts.find((a) => same(a.address, engine));
    if (!mine) throw new Error(accounts.length ? `The key in engine/.env is for ${accounts[0].address}, but the contract listens to ${engine}. Run engine/setup.mjs again.` : "There is no key in engine/.env. Run engine/setup.mjs.");
    wallet = new Wallet(mine, log);
    await patiently("Reading the wallet", () => wallet.settleDown());
    log(`Wallet ready: ${formatEther(await patiently("Reading the balance", () => wallet.balance()))} ETH for transactions`);
  }

  let head = await patiently("Reading the newest block", () => getBlock());
  await patiently("Reading the rounds", readRounds);
  await readTraffic(traffic, head.number).catch((e) => log(`! couldn't read the last 10 minutes: ${e.message}`));
  log(`Read ${rounds.size} recent rounds. The lines would be ${num(lineFor("tx", traffic, head.number) ?? 0)} transactions and ${num(lineFor("gas", traffic, head.number) ?? 0)} gas now`);

  let readAt = Date.now(), checkedAt = 0, errors = 0, pvpErrors = 0, shown = "";
  while (!stopping) {
    const started = Date.now();
    let busy = false;
    try {
      const b = await getBlock();
      if (b.number >= head.number) head = b; // two RPC nodes can disagree by a block
      traffic.set(b.number, { tx: b.tx, gas: b.gas });
      for (const n of traffic.keys()) if (n < head.number - LINE_BLOCKS - 60) traffic.delete(n);

      const waited = Date.now() - readAt;
      if (waited > 15_000 || (waited > 900 && (wallet?.flight.size || [...finished.values()].some((t) => t > readAt)))) {
        await readRounds();
        readAt = Date.now();
      }
      if (pvp) await pvp.read().catch((e) => { if (++pvpErrors % 40 === 5) log(`! PvP: ${e.shortMessage || e.message}`); });
      if (lineFor("tx", traffic, head.number) == null || lineFor("gas", traffic, head.number) == null) await readTraffic(traffic, head.number);

      const todo = plan(head).filter((a) => !wallet?.flight.has(a.key));
      if (WATCH) {
        const text = todo.map((a) => a.label).join(", ") || "nothing to do";
        if (text !== shown) { shown = text; log(`would: ${text}`); }
      } else {
        const txs = [];
        for (const a of todo.slice(0, 12)) { const tx = await build(a, head); if (tx) txs.push(tx); }
        await wallet.send(txs, head.baseFee);
        if (txs.length) await sleep(500);
        for (const d of await wallet.confirm()) await done(d, wallet);
        busy = wallet.flight.size > 0 || txs.length > 0;
        if (wallet.clash >= 3) throw Object.assign(new Error("Another program keeps sending from the engine's wallet. Is this engine running twice? (pm2 list)"), { fatal: true });
      }
      for (const [k, t] of finished) if (Date.now() - t > 15 * 60_000) finished.delete(k);
      if (wallet && Date.now() - checkedAt > 10 * 60_000) {
        checkedAt = Date.now();
        wallet.clash = 0;
        const eth = await wallet.balance();
        if (eth < LOW_BALANCE) log(`! LOW BALANCE: ${formatEther(eth)} ETH left. Send a little GIWA Sepolia ETH to ${engine}, or rounds stop when it is empty.`);
      }
      if (errors >= 5) log("The RPC answers again");
      errors = 0;
    } catch (e) {
      if (e.fatal) throw e;
      if (++errors === 5 || errors % 60 === 0) log(`! ${e.shortMessage || e.message}`);
    }
    // every second while something is about to happen, otherwise every two
    const soon = [...rounds.values()].some((r) => r.state === OPEN && r.settleAt - head.time <= 4) || pvp?.soon(head);
    await sleep(Math.max(150, (busy ? 700 : soon ? 900 : 2000) - (Date.now() - started) + Math.min(8000, errors * 400)));
  }
  log("Stopped");
}

main().then(() => process.exit(0), (e) => { console.error(`${clock()} Stopped: ${e.shortMessage || e.message || e}`); process.exit(1); });
