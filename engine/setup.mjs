#!/usr/bin/env node
/**
 * Puts the contracts on GIWA Sepolia (contracts/Coins.sol, Games.sol and Pvp.sol) and connects them.
 * deploy/start-gbets.mjs runs this for you; by hand:
 *
 *   node engine/setup.mjs                                          what is there and what is missing; sends nothing
 *   node engine/setup.mjs --env-file /path/to/.env --execute       does what is missing
 *   node engine/setup.mjs --env-file /path/to/.env --min-eth 0.01  changes how much ETH a wallet needs to mint
 *   node engine/setup.mjs --env-file /path/to/.env --point-bets 50 only the first 50 bets of a day earn GBP (0 = all)
 *
 * The .env holds the key of the wallet that will own the contracts. It is needed for the coins and the games. The
 * engine gets a wallet of its own: its key is made on this machine, kept in engine/.env, and can only open and settle
 * rounds. That wallet also puts the PvP contract on the chain, in the owner's name and without any rights of its own,
 * so adding PvP needs no key of the owner. What the owner still has to allow, giving GBP in Mystery Boxes, is one
 * click on giwabets.fun/pvp.
 * Running this again is safe: it only does what is still missing.
 */
import fs from "node:fs";
import { encodeAbiParameters, encodeDeployData, encodeFunctionData, formatEther, getAddress, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { BUILD, ENGINE_ENV, EXPLORER, accountsIn, accountsInText, contract, ethOf, getBlock, hasCode, readAddresses, readMany, same, saveAddresses, sleep } from "./chain.mjs";
import { Wallet } from "./wallet.mjs";

const argv = process.argv.slice(2);
const opt = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const say = (...a) => console.log(...a);
const FUND = parseEther("0.01"), ENOUGH = parseEther("0.004"); // about 0.0002 ETH a day goes on transactions
const COINS = [["gbets", "GBETS"], ["gbp", "GBP"]];
const BASE = ["gbets", "gbp", "games"], ALL = [...BASE, "pvp"];

/** What is on the chain already. `left` lists the steps that are still missing, `needsOwner` says whether one of them
 *  takes the owner's key, and `boxes` whether PvP may give GBP in Mystery Boxes. */
export async function look() {
  const now = readAddresses(), left = [], there = {};
  for (const key of BASE) {
    there[key] = await hasCode(now[key]);
    if (!there[key]) left.push(`deploy ${contract(key).name}`);
  }
  const engine = accountsIn(ENGINE_ENV, "ENGINE_KEY")[0] ?? null;
  if (BASE.every((k) => there[k])) {
    const c = Object.fromEntries(BASE.map((k) => [k, contract(k, now[k])]));
    const [a, b, e] = await readMany([[c.gbets, "allowed", [now.games]], [c.gbp, "allowed", [now.games]], [c.games, "engine"]]);
    if (!a || !b) left.push("let the games use both coins");
    if (!engine || !same(e, engine.address)) left.push("tell the games which wallet the engine uses");
  } else left.push("connect them");
  if (!engine || (await ethOf(engine.address)) < ENOUGH) left.push(`send the engine's wallet ${formatEther(FUND)} ETH for its transactions`);
  const needsOwner = left.length > 0;
  if (!engine) left.unshift("make the engine's own wallet");
  there.pvp = await hasCode(now.pvp);
  if (!there.pvp) left.push("deploy GiwaBetsPvp, paid by the engine's wallet; the owner stays the same");
  const boxes = there.pvp && there.gbp ? !!(await readMany([[contract("gbp", now.gbp), "allowed", [now.pvp]]]))[0] : false;
  return { now, there, engine, left, needsOwner, boxes };
}

/** What only the owner's wallet can do, and does best in the browser: no key has to be copied anywhere for it. */
export const BOXES_LEFT = "\nOne click is left for the owner's wallet: open https://giwabets.fun/pvp with it and press \"Allow Mystery Boxes\".\nPvP works without it, but players can't open their boxes yet.";

/** Blockscout checks the source against the deployed code. The games work without it, so a failure only gets a note. */
async function verify(key, address, args) {
  const c = BUILD.contracts[contract(key).name], url = `${EXPLORER}/api/v2/smart-contracts/${address}`;
  const isDone = async () => { try { return (await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json()).is_verified === true; } catch { return false; } };
  if (await isDone()) return true;
  const form = new FormData();
  const sources = Object.fromEntries(c.files.map((f) => [f, { content: fs.readFileSync(new URL(`../contracts/${f}`, import.meta.url), "utf8") }]));
  const input = { language: "Solidity", sources, settings: BUILD.settings };
  form.set("compiler_version", BUILD.compiler);
  form.set("contract_name", contract(key).name);
  form.set("license_type", "mit");
  form.set("autodetect_constructor_args", "false");
  form.set("constructor_args", args.length ? encodeAbiParameters(args.map(() => ({ type: "address" })), args).slice(2) : "");
  form.set("files[0]", new Blob([JSON.stringify(input)], { type: "application/json" }), "input.json");
  let sent = false;
  for (let i = 0; i < 3 && !sent; i++) {
    sent = !!(await fetch(`${url}/verification/via/standard-input`, { method: "POST", body: form, signal: AbortSignal.timeout(15_000) }).catch(() => null))?.ok;
    if (!sent) await sleep(5000); // the explorer needs a moment to see a new contract
  }
  for (let i = 0; sent && i < 12; i++) { if (await isDone()) return true; await sleep(2500); }
  return false;
}

/** Does everything that is missing. `owner` is the account that owns the contracts, or will; null when only PvP is
 *  missing, which the engine's own wallet can add. */
export async function execute(owner) {
  const { now, there, engine: had, needsOwner } = await look();
  if (needsOwner && !owner) throw new Error("The owner's key is needed for this.");
  let engine = had;
  const wallets = new Map();
  const send = async (account, label, tx) => {
    if (!wallets.has(account.address)) { const w = new Wallet(account, say); await w.settleDown(); wallets.set(account.address, w); }
    const d = await wallets.get(account.address).run({ label, ...tx });
    if (!d.ok) throw new Error(`${label} failed on the chain. Run this again; what is done stays done.`);
    return d.receipt;
  };
  const deploy = async (account, key, args, gas) => {
    if (there[key]) { say(`  ${contract(key).name} is already at ${now[key]}`); return; }
    const { name } = contract(key), { abi, bytecode } = BUILD.contracts[name];
    const receipt = await send(account, `deploy ${name}`, { data: encodeDeployData({ abi, bytecode, args }), gas });
    now[key] = getAddress(receipt.contractAddress);
    if (key === "pvp") now.pvpFrom = Number(receipt.blockNumber); else now.fromBlock = Math.min(now.fromBlock || Infinity, Number(receipt.blockNumber));
    saveAddresses(now); // after each one, so a stop in between loses nothing
    for (let i = 0; i < 20 && !(await hasCode(now[key])); i++) await sleep(1000);
    say(`  ${name}: ${now[key]}`);
  };
  const call = (label, to, functionName, args) => send(owner, label, { to: to.address, data: encodeFunctionData({ abi: to.abi, functionName, args }), gas: 120_000n });

  await deploy(owner, "gbets", [], 1_600_000n);
  await deploy(owner, "gbp", [], 1_600_000n);
  await deploy(owner, "games", [now.gbets, now.gbp], 4_000_000n);
  const c = Object.fromEntries(BASE.map((k) => [k, contract(k, now[k])]));
  if (needsOwner) for (const [key, name] of COINS) if (!(await readMany([[c[key], "allowed", [now.games]]]))[0]) await call(`let the games use ${name}`, c[key], "setAllowed", [now.games, true]);

  if (!engine) {
    const key = generatePrivateKey();
    engine = privateKeyToAccount(key);
    fs.appendFileSync(ENGINE_ENV, `# The wallet that opens and settles rounds, made by engine/setup.mjs on this machine. It owns nothing: if this\n# file gets lost, run setup again and it makes a new one.\nENGINE_KEY=${key}\n`, { mode: 0o600 });
    fs.chmodSync(ENGINE_ENV, 0o600);
  }
  if (!same((await readMany([[c.games, "engine"]]))[0], engine.address)) await call("set the engine's wallet", c.games, "setEngine", [engine.address]);
  say(`  Engine wallet: ${engine.address} (key in engine/.env, only on this machine)`);
  if ((await ethOf(engine.address)) < ENOUGH) {
    const has = await ethOf(owner.address), amount = has > FUND * 2n ? FUND : has / 2n;
    await send(owner, "send ETH to the engine's wallet", { to: engine.address, value: amount, gas: 50_000n });
    say(`  Sent it ${formatEther(amount)} ETH for transactions${amount < ENOUGH ? ". That is little: send it some more soon" : ""}`);
  }

  // PvP belongs to the wallet that owns the coins, whoever pays for putting it there
  const [boss] = await readMany([[c.gbets, "owner"]]);
  if (!boss) throw new Error("The GBETS contract doesn't answer. Run this again in a minute.");
  await deploy(engine, "pvp", [now.gbp, boss], 5_500_000n);
  c.pvp = contract("pvp", now.pvp);
  if (owner && !(await readMany([[c.gbp, "allowed", [now.pvp]]]))[0]) await call("let PvP give GBP in Mystery Boxes", c.gbp, "setAllowed", [now.pvp, true]);

  // a slow RPC node may still show the old state for a moment
  for (let i = 0; ; i++) {
    const [o1, o2, o3, o4, a1, a2, e, g1, g2, g3, min] = await readMany([[c.gbets, "owner"], [c.gbp, "owner"], [c.games, "owner"], [c.pvp, "owner"], [c.gbets, "allowed", [now.games]], [c.gbp, "allowed", [now.games]], [c.games, "engine"], [c.games, "gbets"], [c.games, "gbp"], [c.pvp, "gbp"], [c.gbets, "minEth"]]);
    const fine = [o1, o2, o3, o4].every((o) => o && same(o, owner?.address ?? boss)) && a1 && a2 && same(e, engine.address) && same(g1, now.gbets) && same(g2, now.gbp) && same(g3, now.gbp);
    if (fine) { say(`  All four answer correctly. A wallet needs ${formatEther(min)} ETH to mint.`); break; }
    if (i >= 10) throw new Error("The contracts are on the chain but don't answer as expected. Send me this whole output.");
    await sleep(1500);
  }
  return now;
}

export async function verifyAll(now) {
  const bad = [], [owner] = await readMany([[contract("gbets", now.gbets), "owner"]]);
  for (const [key, args] of [["gbets", []], ["gbp", []], ["games", [now.gbets, now.gbp]], ["pvp", [now.gbp, owner]]]) if (!(await verify(key, now[key], args))) bad.push(`${contract(key).name}: ${EXPLORER}/address/${now[key]}/contract-verification`);
  return bad;
}

/** The key for `--env-file`: the owner's once there are contracts, otherwise the wallet the old games belong to.
 *  `text` is searched instead of a file when there is none. */
export async function ownerIn(file, text) {
  const now = readAddresses(), first = { address: "0x17b1B887da0985335AA3112a9a93CB34844BA562", abi: BUILD.contracts.GBETS.abi }; // the first Coin Flip contract also has owner()
  const at = (await hasCode(now.gbets)) ? contract("gbets", now.gbets) : first;
  const [owner] = await readMany([[at, "owner"]]);
  const accounts = text ? accountsInText(text) : accountsIn(file, "PRIVATE_KEY"), hit = accounts.find((a) => same(a.address, owner));
  return { owner, account: hit ?? null, others: accounts.map((a) => a.address) };
}

async function main() {
  const file = opt("--env-file");
  const { left, now, engine, needsOwner, boxes } = await look();
  const minEth = opt("--min-eth"), pointBets = opt("--point-bets");
  if (minEth != null || pointBets != null || argv.includes("--execute")) {
    const { owner, account, others } = await ownerIn(file);
    const enough = argv.includes("--execute") && !needsOwner && minEth == null && pointBets == null; // PvP alone needs no key
    if (!account && !(enough && !file)) throw new Error(others.length ? `The key there is for ${others.join(", ")}, but the contracts belong to ${owner}.` : `No private key found${file ? ` in ${file}` : ""}. Pass the file: --env-file /path/to/.env`);
    if (minEth != null || pointBets != null) {
      const [gbets, games] = [contract("gbets", now.gbets), contract("games", now.games)], wallet = new Wallet(account, say);
      const call = async (label, to, functionName, args) => { const d = await wallet.run({ label, to: to.address, data: encodeFunctionData({ abi: to.abi, functionName, args }), gas: 120_000n }); say(d.ok ? `Done: ${label}` : `Failed: ${label}`); };
      if (minEth != null) { const eth = parseEther(minEth); await call(`a wallet now needs ${formatEther(eth)} ETH to mint`, gbets, "setMintRules", [eth, (await readMany([[gbets, "walletsOnly"]]))[0]]); }
      if (pointBets != null) await call(Number(pointBets) ? `the first ${pointBets} bets of a day earn GBP` : "every bet earns GBP", games, "setPointBetsPerDay", [BigInt(pointBets)]);
      return;
    }
    say(`Owner: ${owner}, ${formatEther(await ethOf(owner))} ETH`);
    const done = await execute(account);
    say("Verifying the source on the explorer…");
    const bad = await verifyAll(done);
    say(bad.length ? `  Not verified yet. The games work without it; it can be done by hand later:\n  ${bad.join("\n  ")}` : "  All four are verified");
    if (!(await look()).boxes) say(BOXES_LEFT);
    say("\nDone. The addresses are in shared/gbets.json.");
    return;
  }
  const head = await getBlock();
  say(`GIWA Sepolia, block ${head.number.toLocaleString("en-US")}`);
  for (const k of ALL) say(`  ${contract(k).name}: ${now[k] || "not deployed"}`);
  say(`  Engine wallet: ${engine ? `${engine.address}, ${formatEther(await ethOf(engine.address))} ETH` : "none yet"}`);
  say(left.length ? `\nStill to do:\n  ${left.join("\n  ")}\n\nnode deploy/start-gbets.mjs does all of it and starts the engine and the site.` : "\nEverything is set up.");
  if (!left.length && !boxes) say(BOXES_LEFT);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("engine/setup.mjs")) main().catch((e) => { console.error("\nStopped:", e.shortMessage || e.message || e); process.exit(1); });
