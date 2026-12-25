/** chain.mjs: what the engine, the setup script and the points API share: contracts, RPC calls, keys. */
import fs from "node:fs";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const CHAIN_ID = 91342;
export const EXPLORER = process.env.EXPLORER_URL || "https://sepolia-explorer.giwa.io";
const ADDRESS_FILE = new URL("../shared/gbets.json", import.meta.url);
export const ENGINE_ENV = new URL("./.env", import.meta.url);
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
/** first one that answers is used; the second is GIWA's Flashblocks endpoint */
const RPC_URLS = (process.env.RPC_URL || "https://sepolia-rpc.giwa.io,https://sepolia-rpc-flashblocks.giwa.io").split(",").map((s) => s.trim()).filter(Boolean);

/* ------------------------------------------------------------------ contracts */

export const BUILD = JSON.parse(fs.readFileSync(new URL("../contracts/contracts.json", import.meta.url), "utf8"));
const NAMES = { gbets: "GBETS", gbp: "GBP", games: "GiwaBetsGames", pvp: "GiwaBetsPvp" };
export const isAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || "");
const load = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {});
/** The addresses are in git. The copy isn't: checking out code that came without one of them must never lead to a second
 *  contract, because everybody's GBETS and GBP, and the ETH in PvP rounds, are in the first one. */
const ADDRESS_COPY = new URL("./live.json", import.meta.url);
export const readAddresses = () => {
  const a = load(ADDRESS_FILE), copy = load(ADDRESS_COPY);
  if (isAddress(a.gbets) && !same(a.gbets, copy.gbets)) return a; // the copy belongs to other contracts
  return { ...copy, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v)) };
};
export function saveAddresses(a) { for (const f of [ADDRESS_FILE, ADDRESS_COPY]) fs.writeFileSync(f, JSON.stringify(a, null, 2) + "\n"); }
export const contract = (key, address) => ({ address, abi: BUILD.contracts[NAMES[key]].abi, name: NAMES[key] });

/** The contracts, or null until engine/setup.mjs has put them on the chain. `pvp` can still be missing: it came later. */
export function deployed() {
  const a = readAddresses();
  if (!["gbets", "gbp", "games"].every((k) => isAddress(a[k]))) return null;
  return { gbets: contract("gbets", a.gbets), gbp: contract("gbp", a.gbp), games: contract("games", a.games), pvp: isAddress(a.pvp) ? contract("pvp", a.pvp) : null, fromBlock: a.fromBlock, pvpFrom: a.pvpFrom ?? a.fromBlock };
}

/** States of a round, as the contract numbers them. */
export const OPEN = 0, SETTLED = 1, REFUNDED = 2;

/* ------------------------------------------------------------------------ RPC */

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const hex = (n) => "0x" + n.toString(16);
let using = 0, nextId = 1;

/** Several calls in one request. Each answer is { result } or { error }; throws only when nothing came back. */
export async function rpcBatch(calls) {
  let last;
  for (let i = 0; i < Math.max(4, RPC_URLS.length * 2); i++) {
    const url = RPC_URLS[using % RPC_URLS.length], base = nextId;
    nextId += calls.length;
    try {
      const body = calls.map(([method, params], k) => ({ jsonrpc: "2.0", id: base + k, method, params }));
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body.length === 1 ? body[0] : body), signal: AbortSignal.timeout(8000) });
      const json = await res.json().catch(() => null);
      const list = Array.isArray(json) ? json : json ? [json] : [];
      const byId = new Map(list.map((r) => [r.id, r]));
      if (calls.some((_, k) => byId.has(base + k))) return calls.map((_, k) => { const r = byId.get(base + k); return r && r.error == null && "result" in r ? { result: r.result } : { error: r?.error?.message || "no answer" }; });
      last = new Error(`${res.status} ${list[0]?.error?.message || "no answer"}`);
    } catch (e) { last = e; }
    using++; // try the other endpoint
    await sleep(300 * (i + 1));
  }
  throw last;
}

export async function rpc(method, params) {
  for (let i = 0; ; i++) {
    const [r] = await rpcBatch([[method, params]]);
    if (r.result != null) return r.result;
    if (i >= 3) throw new Error(`${method}: ${r.error || "empty answer"}`);
    await sleep(400 * (i + 1));
  }
}

const AGG = [{ type: "function", name: "aggregate3", stateMutability: "payable", inputs: [{ name: "calls", type: "tuple[]", components: [{ name: "target", type: "address" }, { name: "allowFailure", type: "bool" }, { name: "callData", type: "bytes" }] }], outputs: [{ name: "returnData", type: "tuple[]", components: [{ name: "success", type: "bool" }, { name: "returnData", type: "bytes" }] }] }];
/** Many contract reads in one eth_call. reads = [[contract, function, args]]; a read that failed comes back as null. */
export async function readMany(reads) {
  if (!reads.length) return [];
  const calls = reads.map(([c, functionName, args = []]) => ({ target: c.address, allowFailure: true, callData: encodeFunctionData({ abi: c.abi, functionName, args }) }));
  const out = await rpc("eth_call", [{ to: MULTICALL, data: encodeFunctionData({ abi: AGG, functionName: "aggregate3", args: [calls] }) }, "latest"]);
  return decodeFunctionResult({ abi: AGG, functionName: "aggregate3", data: out }).map((x, i) => {
    if (!x.success || x.returnData === "0x") return null;
    try { return decodeFunctionResult({ abi: reads[i][0].abi, functionName: reads[i][1], data: x.returnData }); } catch { return null; }
  });
}

export async function getBlock(tag = "latest") {
  const b = await rpc("eth_getBlockByNumber", [typeof tag === "number" ? hex(tag) : tag, false]);
  return { number: Number(b.number), time: Number(b.timestamp), hash: b.hash, tx: b.transactions.length, gas: Number(b.gasUsed), baseFee: BigInt(b.baseFeePerGas) };
}
export const ethOf = async (address) => BigInt(await rpc("eth_getBalance", [address, "latest"]));
export const hasCode = async (a) => isAddress(a) && (await rpc("eth_getCode", [a, "latest"])).length > 2;

/* ------------------------------------------------------------------ the lines */

export const LINE_BLOCKS = 600; // GIWA's traffic repeats every 10 minutes, so the sample is one full cycle

/** Fills `traffic` (block number -> { tx, gas }) with the last 10 minutes: all gas, every 5th transaction count. */
export async function readTraffic(traffic, head) {
  const f = await rpc("eth_feeHistory", [hex(LINE_BLOCKS), hex(head), []]);
  const oldest = Number(f.oldestBlock);
  f.gasUsedRatio.forEach((r, i) => { const n = oldest + i; traffic.set(n, { ...traffic.get(n), gas: Math.round(r * 60_000_000) }); });
  let todo = [];
  for (let n = head - LINE_BLOCKS + 5; n < head; n += 5) if (traffic.get(n)?.tx == null) todo.push(n);
  for (let tries = 0; todo.length && tries < 40; tries++) {
    const part = todo.splice(0, 15);
    const res = await rpcBatch(part.map((n) => ["eth_getBlockTransactionCountByNumber", [hex(n)]])).catch(() => part.map(() => ({ error: "x" })));
    res.forEach((r, i) => { if (r.result) traffic.set(part[i], { ...traffic.get(part[i]), tx: Number(r.result) }); else todo.push(part[i]); });
    if (todo.length) await sleep(1100); // stay well under the RPC's 15 calls a second
  }
}

/** The line that splits the last 10 minutes of blocks as evenly as possible. Null without enough blocks. */
export function lineFor(metric, traffic, head) {
  const v = [];
  for (let n = head - LINE_BLOCKS + 1; n <= head; n++) { const x = traffic.get(n)?.[metric]; if (x != null) v.push(x); }
  if (v.length < 60) return null;
  v.sort((a, b) => a - b);
  const mid = v[Math.floor(v.length / 2)];
  if (metric === "gas") { // round number, still well within 1% of the middle
    const step = mid >= 1_000_000 ? 100_000 : mid >= 100_000 ? 10_000 : 1000;
    return Math.max(step, Math.round(mid / step) * step);
  }
  // counts are whole numbers and many blocks can hold exactly the middle one, so try its neighbours too
  const over = (line) => v.filter((x) => x > line).length / v.length;
  return [mid, mid - 1, mid + 1].filter((l) => l > 0).sort((a, b) => Math.abs(over(a) - 0.5) - Math.abs(over(b) - 0.5))[0] || 1;
}

/* --------------------------------------------------------------------- keys */

/** Every private key in a text, as accounts. A key is 64 hex digits; other values of that shape do no harm,
 *  because callers only use an account whose address they were looking for. Nothing here prints a key. */
export function accountsInText(text) {
  const found = [...new Set(String(text).match(/(?<![0-9a-zA-Z])(?:0x)?[0-9a-fA-F]{64}(?![0-9a-zA-Z])/g) ?? [])].slice(0, 500);
  return found.map((v) => { try { return privateKeyToAccount(v.startsWith("0x") ? v : "0x" + v); } catch { return null; } }).filter(Boolean);
}
/** The same for a file, usually an .env, with one environment variable as an alternative. */
export function accountsIn(file, variable) {
  const text = file && fs.existsSync(file) && fs.statSync(file).size < 2_000_000 ? fs.readFileSync(file, "utf8").replace(/^\s*#.*$/gm, "") : "";
  return accountsInText(`${(variable && process.env[variable]) || ""}\n${text}`);
}
export const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
