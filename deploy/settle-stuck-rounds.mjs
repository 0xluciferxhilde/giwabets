#!/usr/bin/env node
/**
 * Settle game rounds that hold player bets but were never settled.
 *
 * The contracts have no refund function, so the only way out for those stakes is
 * settleRound (and lockRound first if the round is still open). Settling pays out
 * by the normal game rules against a recent block: winners are paid, and a round
 * nobody won refunds the stakes (50% on two-sided games, 99% on pool games).
 * The target block is always the newest block minus 3; the script never picks one.
 *
 * It must run as the contracts' owner, which is also the round engine's wallet.
 * STOP THE ENGINE FIRST (pm2 stop <name>): two programs sending from one wallet
 * clash on nonces and make each other's transactions fail. The script checks the
 * wallet is quiet before it starts and stops if anything else sends from it.
 *
 *   node deploy/settle-stuck-rounds.mjs --env-file /path/to/engine/.env            # dry run: report only
 *   node deploy/settle-stuck-rounds.mjs --env-file /path/to/engine/.env --execute --max 5
 *   node deploy/settle-stuck-rounds.mjs --env-file /path/to/engine/.env --execute
 *
 * The private key is read from PRIVATE_KEY or the --env-file and is never printed.
 * Re-running is safe: every run re-reads the chain and only touches unsettled rounds.
 */
import fs from "node:fs";
import { createPublicClient, http, encodeFunctionData, formatEther, defineChain } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const EXECUTE = flag("--execute");
const MAX = Number(opt("--max", "0")) || Infinity;
const ENV_FILE = opt("--env-file", "");
const CACHE_FILE = opt("--cache", "stuck-rounds-scan.json");
const RPC_URL = process.env.RPC_URL || "https://sepolia-rpc.giwa.io";
const DEPLOY_BLOCK = 32_158_812;
const MAX_RANGE = 10_000;
const MIN_AGE_SEC = 600;          // only rounds whose settle time passed 10+ minutes ago
const BATCH_ROUNDS = 8;           // up to 16 txs in flight (lock + settle per round)
const GAP_MS = 250;               // pacing between RPC calls: ~4 req/s, under the RPC's ~7/s limit
const SEND_GAP_MS = 150;          // pacing between sends; with the RPC's own latency this stays under ~5 req/s

const chain = defineChain({
  id: 91342, name: "GIWA Sepolia", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});
const client = createPublicClient({ chain, transport: http(RPC_URL, { retryCount: 5, retryDelay: 1500, timeout: 60_000 }) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* shape: index of betCount / targetBlock in getRound's outputs; metric = settleRound takes a 3rd arg */
const GAMES = [
  { mode: "coinflip", address: "0x17b1B887da0985335AA3112a9a93CB34844BA562", shape: "binary" },
  { mode: "hilo", address: "0x7DBeB4311B620a27af9925232be1CC877E5dA7D3", shape: "binary" },
  { mode: "digit", address: "0x1BfFF6a04E53392Cf4A03FeE3c05e312AE8F0f8B", shape: "pool" },
  { mode: "number", address: "0xD2abE17989bD5e2F54c95959D15DeCd6409F2b09", shape: "pool" },
  { mode: "closest", address: "0x04764Cca2A234046Dbe68761aa268DD4c2F189dC", shape: "pool" },
  { mode: "perfectblock", address: "0x68a94e5c4Eb96A560B78e4E83b1aECfF5293319F", shape: "pool" },
  { mode: "txou", address: "0x9131DFc812321E7C93BA985Dad49FbBBd9cfc564", shape: "metric", metric: "txCount" },
  { mode: "gasou", address: "0x429Fa7120f24e4dDBd29a187a96cC27eC207281e", shape: "metric", metric: "gasUsed" },
];
const BY_ADDRESS = new Map(GAMES.map((g) => [g.address.toLowerCase(), g]));
const BET_TOPICS = [
  "0x4f1eed5e863a822b0f9eb960dfdab2cc5a99beec4b191f2a7a9c7e28e5a15524",
  "0xa16988db649bdb4ec7cf0e32e4dbe1dd9dac70c28d09323c820d395740320b1b",
  "0x1b8a9031cb9351278d70a994f81536e9e08c91162e64f92b2fe4766fb7a891b4",
];
const u = "uint256";
const GET_ROUND = {
  binary: [u, u, u, "uint8", u, u, u, u, "bytes32", "uint8"],
  pool: [u, u, u, "uint8", u, u, u, "bytes32", u],
  metric: [u, u, u, "uint8", u, u, u, u, "bytes32", u, "uint8"],
};
const getRoundAbi = (shape) => [{
  type: "function", name: "getRound", stateMutability: "view", inputs: [{ name: "roundId", type: u }],
  outputs: GET_ROUND[shape].map((type, i) => ({ name: `o${i}`, type })),
}];
const OWNER_ABI = [{ type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }];
const LOCK_ABI = [{ type: "function", name: "lockRound", stateMutability: "nonpayable", inputs: [{ name: "roundId", type: u }], outputs: [] }];
const SETTLE2_ABI = [{ type: "function", name: "settleRound", stateMutability: "nonpayable", inputs: [{ name: "roundId", type: u }, { name: "targetBlockNumber", type: u }], outputs: [] }];
const SETTLE3_ABI = [{ type: "function", name: "settleRound", stateMutability: "nonpayable", inputs: [{ name: "roundId", type: u }, { name: "blockNumber", type: u }, { name: "metric", type: u }], outputs: [] }];

/* ---------------- key: from PRIVATE_KEY or an .env file, matched to the owner ---------------- */
function candidateKeys() {
  const keys = [];
  if (process.env.PRIVATE_KEY) keys.push(process.env.PRIVATE_KEY);
  if (ENV_FILE) {
    for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
      const i = line.indexOf("=");
      if (line.trim().startsWith("#") || i < 1) continue;
      keys.push(line.slice(i + 1));
    }
  }
  return keys
    .map((v) => v.trim().replace(/^["']+|["']+$/g, ""))
    .map((v) => (v.startsWith("0x") ? v : "0x" + v))
    .filter((v) => /^0x[0-9a-fA-F]{64}$/.test(v));
}
/* other 64-hex values in the .env (hashes, ids) may not be valid keys: skip them quietly */
const addressOf = (key) => { try { return privateKeyToAccount(key).address; } catch { return null; } };

/* ---------------- 1. find every round that ever got a bet ---------------- */
async function scanBetRounds() {
  let cache = { scannedTo: DEPLOY_BLOCK - 1, rounds: [] };
  try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")); } catch { /* first run */ }
  const seen = new Set(cache.rounds);
  const head = Number(await client.getBlockNumber());
  let from = cache.scannedTo + 1;
  const total = Math.ceil((head - from + 1) / MAX_RANGE);
  let done = 0;
  if (total > 0) console.log(`Scanning ${total} chunks of 10,000 blocks for bets (about ${Math.ceil(total * 0.6 / 60)} min)…`);
  while (from <= head) {
    const to = Math.min(from + MAX_RANGE - 1, head);
    const logs = await client.request({ method: "eth_getLogs", params: [{ address: GAMES.map((g) => g.address), topics: [BET_TOPICS], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }] });
    for (const l of logs) seen.add(`${l.address.toLowerCase()}:${BigInt(l.topics[1])}`);
    cache = { scannedTo: to, rounds: [...seen] };
    if (++done % 50 === 0 || to === head) {
      fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
      process.stdout.write(`  ${done}/${total} chunks, ${seen.size} rounds with bets\n`);
    }
    from = to + 1;
    await sleep(GAP_MS);
  }
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
  return [...seen].map((k) => { const [a, id] = k.split(":"); return { game: BY_ADDRESS.get(a), roundId: BigInt(id) }; });
}

/* ---------------- 2. read each round; keep unsettled ones past their settle time ---------------- */
async function readRounds(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 100) {
    const slice = list.slice(i, i + 100);
    // allowFailure: false on purpose: a failed read must stop the run, never look like "nothing stuck"
    const res = await client.multicall({
      allowFailure: false, batchSize: 0,
      contracts: slice.map((r) => ({ address: r.game.address, abi: getRoundAbi(r.game.shape), functionName: "getRound", args: [r.roundId] })),
    });
    res.forEach((o, j) => {
      const g = slice[j].game;
      const betIdx = g.shape === "pool" ? 5 : 6;
      const pool = g.shape === "pool" ? o[4] : o[4] + o[5];
      out.push({ ...slice[j], settleAt: Number(o[2]), status: Number(o[3]), bets: Number(o[betIdx]), pool });
    });
    await sleep(GAP_MS);
  }
  return out;
}

async function main() {
  console.log(`GiwaBets stuck-round settler · ${EXECUTE ? "EXECUTE" : "dry run"}${MAX !== Infinity ? ` · max ${MAX} rounds` : ""}`);
  const owner = (await client.readContract({ address: GAMES[0].address, abi: OWNER_ABI, functionName: "owner" })).toLowerCase();
  for (const g of GAMES.slice(1)) {
    const o = (await client.readContract({ address: g.address, abi: OWNER_ABI, functionName: "owner" })).toLowerCase();
    if (o !== owner) throw new Error(`${g.mode} has a different owner (${o}); this script expects one owner for all 8`);
  }
  console.log(`Contracts' owner: ${owner}`);

  const rounds = await readRounds(await scanBetRounds());
  const now = Math.floor(Date.now() / 1000);
  const stuck = rounds.filter((r) => r.status !== 2 && r.bets > 0 && r.settleAt < now - MIN_AGE_SEC)
    .sort((a, b) => a.game.mode.localeCompare(b.game.mode) || Number(a.roundId - b.roundId));
  const byMode = {};
  for (const r of stuck) {
    const m = (byMode[r.game.mode] ||= { rounds: 0, open: 0, locked: 0, bets: 0, wei: 0n });
    m.rounds++; m.bets += r.bets; m.wei += r.pool; r.status === 0 ? m.open++ : m.locked++;
  }
  const totalWei = stuck.reduce((s, r) => s + r.pool, 0n);
  const txs = stuck.reduce((s, r) => s + (r.status === 0 ? 2 : 1), 0);
  console.log(`\nRounds with bets that were never settled: ${stuck.length} (${formatEther(totalWei)} ETH of stakes)`);
  for (const [mode, m] of Object.entries(byMode)) {
    console.log(`  ${mode.padEnd(13)} ${String(m.rounds).padStart(5)} rounds · ${String(m.bets).padStart(6)} bets · ${formatEther(m.wei)} ETH · ${m.open} open (need lock + settle), ${m.locked} locked (settle only)`);
  }
  const balance = await client.getBalance({ address: owner });
  console.log(`Transactions needed: ${txs} (recent fee ≈ 0.0000002 ETH each → ~${(txs * 0.0000002).toFixed(5)} ETH) · owner balance ${formatEther(balance)} ETH`);
  if (stuck.length === 0) return console.log("Nothing to do.");
  if (!EXECUTE) return console.log("\nDry run only. Stop the engine, then re-run with --execute (try --max 5 first).");

  /* ---------------- 3. execute ---------------- */
  const key = candidateKeys().find((k) => addressOf(k)?.toLowerCase() === owner);
  if (!key) {
    const found = candidateKeys().map(addressOf).filter(Boolean);
    throw new Error(`No private key for the owner ${owner} (keys found for: ${found.join(", ") || "none"}). Pass --env-file or PRIVATE_KEY.`);
  }
  const account = privateKeyToAccount(key);
  if (balance < BigInt(Math.ceil(txs * 2e12))) throw new Error("Owner balance looks too low for these transactions; top it up first.");

  console.log("\nChecking nobody else is sending from this wallet (75 s)… if the engine is running, stop it first.");
  const n0 = await client.getTransactionCount({ address: owner, blockTag: "pending" });
  await sleep(75_000);
  let nonce = await client.getTransactionCount({ address: owner, blockTag: "pending" });
  if (nonce !== n0) throw new Error(`The wallet sent ${nonce - n0} transaction(s) during the check: the engine is still running. Stop it (pm2 stop <name>) and retry.`);

  const tip = 1000n; // wei; GIWA base fee is a few hundred wei
  const todo = stuck.slice(0, MAX);
  let sent = 0, batchNo = 0;
  const startBalance = balance;
  for (let i = 0; i < todo.length; i += BATCH_ROUNDS) {
    const batch = todo.slice(i, i + BATCH_ROUNDS);
    const chainNonce = await client.getTransactionCount({ address: owner, blockTag: "pending" });
    if (chainNonce !== nonce) throw new Error(`Nonce moved (${nonce} expected, ${chainNonce} on chain): another program is using this wallet. Stopped safely; re-run when it is quiet.`);
    const block = await client.getBlock({ blockTag: "latest" });
    const target = block.number - 3n;
    const needMetric = batch.some((r) => r.game.shape === "metric");
    const tb = needMetric ? await client.getBlock({ blockNumber: target }) : null;
    const maxFeePerGas = block.baseFeePerGas * 3n + tip;
    let lastHash = null;
    for (const r of batch) {
      const sendTx = async (data, gas) => {
        const raw = await account.signTransaction({ chainId: chain.id, type: "eip1559", to: r.game.address, data, gas, nonce, maxFeePerGas, maxPriorityFeePerGas: tip, value: 0n });
        lastHash = await client.request({ method: "eth_sendRawTransaction", params: [raw] });
        nonce++; sent++;
        await sleep(SEND_GAP_MS);
      };
      if (r.status === 0) await sendTx(encodeFunctionData({ abi: LOCK_ABI, functionName: "lockRound", args: [r.roundId] }), 80_000n);
      const gas = BigInt(Math.min(15_000_000, 180_000 + 45_000 * r.bets));
      const data = r.game.shape === "metric"
        ? encodeFunctionData({ abi: SETTLE3_ABI, functionName: "settleRound", args: [r.roundId, target, BigInt(r.game.metric === "txCount" ? tb.transactions.length : tb.gasUsed)] })
        : encodeFunctionData({ abi: SETTLE2_ABI, functionName: "settleRound", args: [r.roundId, target] });
      await sendTx(data, gas);
    }
    // the last nonce of the batch being mined means every earlier one is mined too
    for (let t = 0; t < 120; t++) {
      const rc = await client.request({ method: "eth_getTransactionReceipt", params: [lastHash] });
      if (rc) break;
      await sleep(1000);
    }
    if (++batchNo % 10 === 0 || i + BATCH_ROUNDS >= todo.length) {
      console.log(`  ${Math.min(i + BATCH_ROUNDS, todo.length)}/${todo.length} rounds sent (${sent} txs)`);
    }
  }

  // verify from chain state, not from our own bookkeeping
  await sleep(3000);
  const after = await readRounds(todo.map((r) => ({ game: r.game, roundId: r.roundId })));
  const ok = after.filter((r) => r.status === 2).length;
  const endBalance = await client.getBalance({ address: owner });
  console.log(`\nSettled now: ${ok}/${todo.length} rounds · fees spent ${formatEther(startBalance - endBalance)} ETH (payouts come from the game contracts, not this wallet)`);
  const bad = after.filter((r) => r.status !== 2);
  if (bad.length) console.log(`Still unsettled (re-run to retry): ${bad.slice(0, 20).map((r) => `${r.game.mode}#${r.roundId}`).join(", ")}${bad.length > 20 ? " …" : ""}`);
  console.log("Done. Restart the engine: pm2 start <name>");
}

main().catch((e) => { console.error("\nStopped:", e.shortMessage || e.message || e); process.exit(1); });
