#!/usr/bin/env node
/**
 * Brings GiwaBets up to date with this version of the code, on the VPS, in one go:
 *
 *   node deploy/start-gbets.mjs
 *
 * It shows what it found and what it will do, and waits for a "yes". Then it puts on the chain what is still missing
 * there, starts the engine, restarts the leaderboard and publishes the site. If something goes wrong it stops and says
 * so; running it again carries on where it left off.
 *
 *   --env-file /path/to/.env   a file with the owner's private key. Only a first setup needs it: the coins and the
 *                              games belong to that wallet. Adding PvP later works without it
 *   --yes                      don't ask
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
process.chdir(REPO);
const argv = process.argv.slice(2);
const given = argv.includes("--env-file") ? path.resolve(argv[argv.indexOf("--env-file") + 1] ?? "") : "";
const say = (...a) => console.log(...a);
const stop = (text) => { console.error(`\nStopped: ${text}`); process.exit(1); };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
const pm2 = (...args) => { try { return run("pm2", args); } catch (e) { throw new Error(`pm2 ${args.join(" ")}: ${(e.stderr || e.message).toString().trim().split("\n").pop()}`); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (Number(process.versions.node.split(".")[0]) < 20) stop(`Node 20 or newer is needed, this is ${process.versions.node}.`);
if (!fs.existsSync("node_modules/viem")) {
  say("Installing the site's packages first…");
  if (spawnSync("npx", ["--yes", "bun@1.2.14", "install", "--frozen-lockfile"], { stdio: "inherit" }).status !== 0) stop("the packages couldn't be installed.");
}
const setup = await import("../engine/setup.mjs");
const { ethOf, deployed, readAddresses, readMany, getBlock, saveAddresses } = await import("../engine/chain.mjs");
const { formatEther } = await import("viem");

/* ------------------------------------------------------------ what is there */

let list;
try { const out = run("pm2", ["jlist"]); list = JSON.parse(out.slice(out.search(/\[(\{|\])/))); } catch { stop("PM2 doesn't answer. Is it installed for this user? (pm2 list)"); }
const real = (f) => { try { return fs.realpathSync(f); } catch { return f; } };
const program = (p) => real(p.pm2_env?.pm_exec_path || ""), online = (p) => p.pm2_env?.status === "online";
const ours = (file) => list.find((p) => program(p) === path.join(REPO, file));
const engine = ours("engine/engine.mjs"), points = ours("points/index.mjs");
// Other projects on this server can have programs with the same file names, so what a program says about itself counts too
const read = (f) => { try { return fs.statSync(f).size < 2_000_000 ? fs.readFileSync(f, "utf8") : ""; } catch { return ""; } };
const cwdOf = (p) => p.pm2_env?.pm_cwd || "/", commandOf = (p) => [program(p), ...[p.pm2_env?.args ?? []].flat()].join(" ");
const viaScript = (p) => /\/(npm|npx|yarn|pnpm|bun|bash|sh)(-cli\.js)?$/.test(program(p)) && fs.existsSync(path.join(cwdOf(p), "chain-server.cjs"));
const isGiwa = (p) => /0x17b1b887da0985335aa3112a9a93cb34844ba562|91342|giwa/i.test([p.name, commandOf(p), cwdOf(p), read(program(p)), read(path.join(cwdOf(p), "chain-server.cjs")), read(path.join(cwdOf(p), ".env")), read(path.join(path.dirname(program(p)), ".env"))].join("\n"));
const isOld = (p) => (/chain-server\.[cm]?js\b/.test(commandOf(p)) || viaScript(p)) && isGiwa(p); // the engine of the ETH games
const isCopy = (p, mine, file, says) => p !== mine && program(p).endsWith(file) && read(program(p)).includes(says);
const olds = list.filter((p) => isOld(p) || isCopy(p, engine, "/engine/engine.mjs", "GiwaBets")), old = olds.find((p) => isOld(p) && online(p)) ?? olds.find(isOld);
const otherPoints = list.find((p) => online(p) && isCopy(p, points, "/points/index.mjs", "giwabets-points"));
const nameFor = (mine, want, instead) => mine?.name ?? (list.some((p) => p.name === want) ? instead : want);
const ENGINE = nameFor(engine, "giwabets-engine", "gbets-engine"), POINTS = nameFor(points, "giwabets-points", "gbets-points");
const toStop = olds.filter(online);

const { left, needsOwner, boxes } = await setup.look();
let owner = null, envFile = "";
if (needsOwner || given) {
  // the key of the wallet that owns the old games: in the .env the old engine used, in its config, or in the program itself
  const near = [];
  if (old) {
    const { pm_cwd: cwd, pm_exec_path: file } = old.pm2_env, dirs = new Set([cwd, path.dirname(file), path.resolve(cwd, ".."), path.resolve(path.dirname(file), "..")]);
    for (const d of dirs) for (const f of [".env", ".env.local", ".env.production", "ecosystem.config.js", "ecosystem.config.cjs"]) near.push(path.join(d, f));
    near.push(file);
  }
  const args = [engine?.pm2_env?.args ?? []].flat();
  if (args.includes("--env-file")) near.push(args[args.indexOf("--env-file") + 1]);
  let who = null;
  for (const f of new Set(given ? [given] : near)) {
    if (!f || !fs.existsSync(f)) continue;
    who = await setup.ownerIn(f);
    if (who.account) { owner = who.account; envFile = f; break; }
  }
  if (!owner && !given && old) {
    who = await setup.ownerIn("", JSON.stringify(old.pm2_env));
    if (who.account) { owner = who.account; envFile = `the PM2 settings of "${old.name}"`; }
  }
  if (!owner) stop(given
    ? `${given} ${fs.existsSync(given) ? `doesn't hold the key of ${who?.owner}` : "doesn't exist"}.`
    : `the private key of ${who?.owner ?? "the wallet that owns the old games"} wasn't found next to the old engine. Run it again with the file that holds it: node deploy/start-gbets.mjs --env-file /path/to/.env`);
}
const free = Math.floor(Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync("/proc/meminfo", "utf8"))?.[1] ?? 0) / 1024);
const need = Number(process.env.MIN_FREE_MB || 2500);
if (free < need) stop(`building the site needs ${need} MB of free memory and there are ${free}. Nothing was changed.`);

/* ------------------------------------------------------------------ the plan */

const steps = [
  toStop.length && `Stop the old engine in PM2 (${toStop.map((p) => p.name).join(", ")}). No new ETH rounds open after that`,
  (left.length || (owner && !boxes)) && `On GIWA Sepolia${owner ? `, from ${owner.address} (${formatEther(await ethOf(owner.address))} ETH, key in ${envFile})` : ""}:\n     - ${[...left, owner && !boxes && "let PvP give GBP in Mystery Boxes"].filter(Boolean).join("\n     - ")}`,
  `${engine ? "Restart" : "Start"} the engine in PM2 as "${ENGINE}" and wait for its first round`,
  points ? `Restart the leaderboard "${POINTS}"` : `Start the leaderboard in PM2 as "${POINTS}"${otherPoints ? `, in place of "${otherPoints.name}"` : ""}`,
  "Build the site and publish it",
].filter(Boolean);
say(`\nThis will:\n\n${steps.map((s, i) => `  ${i + 1}. ${s}`).join("\n")}\n`);
if (!old && needsOwner) say(`  ! The old engine (chain-server) isn't in PM2. If it still runs somewhere else, stop it first: it uses the same wallet.\n`);
if (!argv.includes("--yes")) {
  if (!process.stdin.isTTY) stop("run it in a terminal, or add --yes.");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('Type "yes" to start: ')).trim().toLowerCase();
  rl.close();
  if (answer !== "yes") stop("nothing was changed.");
}

/* -------------------------------------------------------------------- do it */

let n = 0, halted = false;
const step = (text) => say(`\n[${++n}/${steps.length}] ${text}`);
try {
  if (toStop.length) { step(`Stopping ${toStop.map((p) => p.name).join(", ")}`); for (const p of toStop) pm2("stop", String(p.pm_id)); }
  if (left.length || (owner && !boxes)) {
    step("Contracts");
    // the engine sends from the wallet that is used here
    if (engine && online(engine)) { pm2("stop", String(engine.pm_id)); halted = true; }
    await setup.execute(owner);
  }

  step("Engine");
  if (engine) pm2("delete", String(engine.pm_id));
  pm2("start", "engine/engine.mjs", "--name", ENGINE, "--cwd", REPO);
  halted = false;
  const { games } = deployed();
  const logOf = () => { try { return pm2("logs", ENGINE, "--nostream", "--lines", "15"); } catch { return "(no log)"; } };
  let open = null;
  for (let i = 0; i < 60 && !open; i++) {
    await sleep(2000);
    const [rounds] = await readMany([[games, "latestRounds", [5n]]]).catch(() => [null]);
    const now = (await getBlock().catch(() => ({ time: Date.now() / 1000 }))).time;
    open = rounds?.filter((r) => Number(r.lockAt) > now).sort((a, b) => Number(a.lockAt - b.lockAt))[0] ?? null;
  }
  if (!open) throw new Error(`the engine didn't open a round within two minutes. Its log:\n${logOf()}`);
  // rounds from before can still be open, so see that the program itself stays up
  await sleep(8000);
  const [fresh] = JSON.parse(run("pm2", ["jlist"]).replace(/^[^]*?(?=\[(\{|\]))/, "")).filter((p) => p.name === ENGINE);
  if (!fresh || !online(fresh) || fresh.pm2_env.restart_time > 0) throw new Error(`the engine doesn't stay up. Its log:\n${logOf()}`);
  say(`  Rounds are open: number ${open.id} closes at ${new Date(Number(open.lockAt) * 1000).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" })} IST`);

  step("Leaderboard");
  const portOf = (p) => p?.pm2_env?.PORT ?? p?.pm2_env?.env?.PORT, port = String(portOf(points) ?? portOf(otherPoints) ?? 3917);
  if (points) pm2("restart", String(points.pm_id));
  else {
    if (otherPoints) pm2("stop", String(otherPoints.pm_id));
    Object.assign(process.env, { PORT: port, DATA_FILE: "/var/www/giwabets-points/state.json" });
    pm2("start", "points/index.mjs", "--name", POINTS, "--cwd", REPO);
  }
  let fine = false;
  for (let i = 0; i < 30 && !fine; i++) { await sleep(1500); fine = (await fetch(`http://127.0.0.1:${port}/health`).catch(() => null))?.ok === true; }
  say(fine ? "  It answers" : `  ! It doesn't answer on port ${port} yet. Look at: pm2 logs ${POINTS}`);
  pm2("save");

  step("Site");
  saveAddresses(readAddresses());
  if (run("git", ["status", "--porcelain", "shared/gbets.json"]).trim()) {
    // only a convenience: the site is built from the file, and engine/live.json has the addresses too
    try { run("git", ["commit", "-qm", "Contract addresses", "shared/gbets.json"]); }
    catch (e) { say(`  The addresses in shared/gbets.json aren't committed: ${(e.stderr || e.message).toString().trim().split("\n")[0]}`); }
  }
  if (spawnSync("bash", ["deploy/deploy-vps.sh"], { stdio: "inherit" }).status !== 0) throw new Error("the site wasn't published. The contracts and the engine are fine; fix the message above and run: bash deploy/deploy-vps.sh");
} catch (e) {
  if (halted) { try { pm2("restart", String(engine.pm_id)); say("\nThe engine runs again, as it did before."); } catch { /* the message below says what to do */ } }
  stop(`${e.shortMessage || e.message}\n\nWhat is done stays done. Run the same command again to carry on.`);
}

const now = deployed();
say("\nEverything is running. Last, the source code goes to the explorer (this can take a minute)…");
const bad = await setup.verifyAll({ gbets: now.gbets.address, gbp: now.gbp.address, games: now.games.address, pvp: now.pvp.address }).catch(() => ["the explorer didn't answer"]);
say(bad.length ? `  Not verified yet. Everything works without it; to try again: node engine/setup.mjs --execute\n  ${bad.join("\n  ")}` : "  All four contracts are verified");
const allowed = (await setup.look().catch(() => ({ boxes: true }))).boxes;
say(`
Done. https://giwabets.fun is up to date.
  GBETS  ${now.gbets.address}
  GBP    ${now.gbp.address}
  Games  ${now.games.address}
  PvP    ${now.pvp.address}
${allowed ? "" : `${setup.BOXES_LEFT}\n`}
Is it running?   pm2 logs ${ENGINE}${old ? `
Old ETH rounds   some still hold bets that never settled. To pay them out, half an hour from now or later:
                 node deploy/settle-stuck-rounds.mjs --env-file /path/to/.env --execute` : ""}
To go back:      git checkout -q -B main before-update && pm2 restart ${ENGINE} ${POINTS} && bash deploy/deploy-vps.sh`);
