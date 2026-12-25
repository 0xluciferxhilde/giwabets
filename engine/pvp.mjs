/**
 * pvp.mjs: what the engine does for PvP.
 *
 * Rounds take care of themselves: one starts when a second player joins, and closes by itself. What is left to do is
 * hand in drand's number once it is out, 8 to 11 seconds after a round has closed. The contract checks drand's
 * signature, works out the tile and pays, so any wallet could do the same; the engine is just the one that always does.
 * Like the rest of the engine this keeps nothing on disk.
 */
import { decodeEventLog, encodeFunctionData, formatEther } from "viem";
import { OPEN, readMany, same } from "./chain.mjs";
import { DRAND_URLS, drandTime, getDrand } from "../shared/drand.js";

const NEWEST = 3;                  // rounds read every time
const PAGE = 40;                   // and at the start, when looking for ones that were left behind
const EVERY_MS = Number(process.env.PVP_POLL_MS || 4000);
const PAY_NOW = 60, PAY = 100;     // bets the contract pays while drawing, and with one pay()
const RETURN_AFTER = 7200;         // seconds after closing; from then on the bets can only be returned
const ASK_EVERY = 1500;            // ms between two tries for the same number
const SERVERS = (process.env.DRAND_URLS || "").split(",").map((s) => s.trim()).filter(Boolean);

const eth = (wei) => `${Number(Number(formatEther(wei)).toFixed(6))} ETH`;
const some = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;

export class Pvp {
  constructor(contract, log) {
    this.contract = contract;
    this.log = log;
    this.rounds = new Map();       // id -> round; the newest ones and those with something left to do
    this.numbers = new Map();      // drand round -> { signature } once it is there, { askedAt, tries } before
    this.readAt = 0;
    this.started = 0;              // the newest round whose start has been written to the log
  }

  keep(v, time) {
    const id = Number(v.id), old = this.rounds.get(id), state = Number(v.state);
    if (old && old.state !== OPEN && state === OPEN) return; // over is final: a node that lags behind can't take it back
    const unpaid = old && old.state === state ? Math.min(old.unpaid, Number(v.unpaid)) : Number(v.unpaid);
    this.rounds.set(id, { id, closeAt: Number(v.closeAt), drand: Number(v.drandRound), state, bets: Number(v.bets), players: Number(v.players), unpaid, seen: Math.max(time, old?.seen ?? 0) });
  }
  isDone(r) { return r.state !== OPEN && r.unpaid === 0; }
  waits(r) { return !this.isDone(r) && r.closeAt > 0; }

  /** Reads the newest rounds and the ones still waiting for something. `now` skips the pause between two reads. */
  async read(now = false) {
    const first = !this.readAt;
    if (!first && !now && Date.now() - this.readAt < EVERY_MS) return;
    const c = this.contract, newest = Math.max(0, ...this.rounds.keys());
    const old = [...this.rounds.values()].filter((r) => r.id <= newest - NEWEST && this.waits(r)).map((r) => [c, "getRound", [BigInt(r.id)]]);
    const [info, list, ...left] = await readMany([[c, "info"], [c, "roundsFrom", [0n, BigInt(first ? PAGE : NEWEST)]], ...old.slice(0, 20)]);
    if (!info || !list) throw new Error("the PvP contract didn't answer");
    const time = Number(info.time);
    for (const v of [...list, ...left]) if (v) this.keep(v, time);
    // at the start: everything an earlier run left behind. Two pages without anything to do are enough
    let from = first && list.length ? Number(list[list.length - 1].id) - 1 : 0, idle = 0;
    while (from > 0 && idle < 2) {
      const [page] = await readMany([[c, "roundsFrom", [BigInt(from), BigInt(PAGE)]]]);
      if (!page?.length) throw new Error("the PvP contract didn't answer");
      for (const v of page) this.keep(v, time);
      idle = page.some((v) => this.waits(this.rounds.get(Number(v.id)))) ? 0 : idle + 1;
      from -= PAGE;
    }
    this.readAt = Date.now();
    const top = Math.max(0, ...this.rounds.keys());
    for (const r of this.rounds.values()) {
      if (r.closeAt && r.id > this.started) { this.started = r.id; if (r.state === OPEN) this.log(`PvP round ${r.id} runs with ${some(r.players, "player")}: decided by drand round ${r.drand}`); }
      if (r.id < top - NEWEST && !this.waits(r)) this.rounds.delete(r.id);
    }
  }

  /** The number of a drand round, or null for now. Asks in the background, so that a slow answer never holds up the other games. */
  number(round) {
    const n = this.numbers.get(round) ?? { askedAt: 0, tries: 0 };
    this.numbers.set(round, n);
    if (n.signature) return n;
    if (!n.asking && Date.now() - n.askedAt >= ASK_EVERY) {
      n.asking = true;
      n.askedAt = Date.now();
      getDrand(round, SERVERS.length ? SERVERS : DRAND_URLS).then((x) => { n.asking = false; if (x) n.signature = x.signature; else if (++n.tries === 10 || n.tries % 200 === 0) this.log(`! drand doesn't answer: PvP round waits for its number ${round}. Still trying`); });
    }
    return null;
  }

  /** Something happens within the next seconds, so the engine should look every second. */
  soon(head) { return [...this.rounds.values()].some((r) => this.waits(r) && r.closeAt - head.time <= 3); }

  plan(head) {
    const todo = [], add = (kind, rank, r, label) => todo.push({ kind, rank, r, pvp: true, key: `pvp-${kind}:${r.id}:${r.unpaid}`, label: `${label} PvP round ${r.id}` });
    for (const r of this.rounds.values()) {
      if (!this.waits(r)) continue;
      if (r.state !== OPEN) add("pay", 1, r, "pay");
      else if (head.time > r.closeAt + RETURN_AFTER) add("giveBack", 3, r, "return");
      // seen after closing, so the number of bets is final
      else if (r.seen >= r.closeAt && head.time >= r.closeAt && Math.max(head.time, Date.now() / 1000) >= drandTime(r.drand)) { if (this.number(r.drand)) add("draw", 0, r, "draw"); }
    }
    for (const k of this.numbers.keys()) if (![...this.rounds.values()].some((r) => r.drand === k && r.state === OPEN)) this.numbers.delete(k);
    return todo;
  }

  build(a) {
    const { r } = a, id = BigInt(r.id), pay = 80_000 * Math.min(a.kind === "pay" ? r.unpaid : r.bets, a.kind === "pay" ? PAY : PAY_NOW);
    const args = a.kind === "draw" ? [id, this.numbers.get(r.drand).signature] : a.kind === "pay" ? [id, BigInt(PAY)] : [id];
    return { key: a.key, label: a.label, to: this.contract.address, data: encodeFunctionData({ abi: this.contract.abi, functionName: a.kind, args }), gas: BigInt((a.kind === "draw" ? 450_000 : 200_000) + pay), a };
  }

  /** One line for the log once a transaction is on the chain. */
  told(a, receipt) {
    let paid = 0, sum = 0n, drawn = null;
    for (const l of receipt.logs) {
      if (!same(l.address, this.contract.address)) continue;
      try {
        const d = decodeEventLog({ abi: this.contract.abi, data: l.data, topics: l.topics });
        if (d.eventName === "Paid") { paid++; sum += d.args.amount; }
        if (d.eventName === "RoundDrawn") drawn = d.args;
      } catch { /* another event */ }
    }
    this.readAt = Math.min(this.readAt, 1); // look again soon: there may be more to pay
    const what = drawn ? `PvP round ${a.r.id}: number ${drawn.tile}${drawn.bonanza ? ", Bonanza" : ""}` : a.kind === "giveBack" ? `PvP round ${a.r.id} couldn't be drawn in time, everything goes back` : `PvP round ${a.r.id}, more payouts`;
    return `${what}: ${some(a.r.bets, "bet")}, ${paid} paid, ${eth(sum)}`;
  }
}
