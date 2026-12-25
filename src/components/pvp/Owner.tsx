import React from "react";
import type { Abi } from "viem";
import { COIN_ABI, GBP, PVP, PVP_ABI, PVP_READY } from "../../lib/contracts";
import { poller, readMany } from "../../lib/read";
import { eth, refreshPvp, toWei, type PvpState } from "../../lib/pvp";
import { useWrite, type Sent } from "../../lib/useWrite";
import { useSession } from "../../lib/session";
import { Progress } from "../Mint";
import { toast } from "../../ui/Toasts";

type Facts = { owner: string; allowed: boolean };
type Run = (go: () => Promise<Sent>, title: string, body: string) => Promise<void>;
let facts: Facts | null = null;
const live = poller(async () => {
  if (!PVP_READY) return;
  try {
    const [owner, allowed] = await readMany([{ to: PVP, abi: PVP_ABI as Abi, fn: "owner" }, { to: GBP, abi: COIN_ABI as Abi, fn: "allowed", args: [PVP] }]);
    if (owner == null || allowed == null || (facts?.owner === String(owner).toLowerCase() && facts.allowed === allowed)) return;
    facts = { owner: String(owner).toLowerCase(), allowed };
    live.tell();
  } catch { /* the next try is seconds away */ }
}, 20_000);
/** Who owns the PvP contract, and whether it may give out points. Null until it is read. */
export const usePvpFacts = () => React.useSyncExternalStore(live.subscribe, () => facts);

/** For the owner, right at the top until it is done: Mystery Boxes need one permission that only this wallet can give. */
export function AllowBoxes() {
  const { addr } = useSession();
  const { allowBoxes, phase } = useWrite();
  const f = usePvpFacts();
  if (!addr || !f || f.owner !== addr || f.allowed) return null;
  const run = async () => {
    const r = await allowBoxes();
    live.refresh();
    toast(r.ok === true ? { tone: "win", title: "Mystery Boxes are on", body: "Players can open their boxes from now on." } : { tone: "warn", title: "Nothing changed", body: r.message, ms: 10_000 });
  };
  return (
    <aside className="g-nudge g-need" aria-label="For the owner">
      <p><b>Players can't open their Mystery Boxes yet.</b> <span>PvP needs your permission to give out points. You sign once, and only you see this.</span></p>
      <button className="g-btn sm" disabled={phase !== "idle"} onClick={run}>{phase === "idle" ? "Allow Mystery Boxes" : phase === "mining" ? "Waiting for the next block" : "Check your wallet"}</button>
    </aside>
  );
}

/** What only the wallet that owns the contract sees: its fees, a pause switch and the rules. */
export default function Owner({ state }: { state: PvpState }) {
  const { addr, refetchPurse } = useSession();
  const { pvpDo, fillPot, phase, needsSwitch } = useWrite();
  const f = usePvpFacts();
  const [gift, setGift] = React.useState("0.05");
  const [switched, setSwitched] = React.useState(false);
  if (!addr || !f || f.owner !== addr) return null;
  const run: Run = async (go, title, body) => {
    setSwitched(needsSwitch);
    const r = await go();
    refreshPvp(); live.refresh(); refetchPurse();
    toast(r.ok === true ? { tone: "win", title, body } : { tone: "warn", title: "Nothing changed", body: r.message, ms: 10_000 });
  };
  return (
    <section className="g-dock-box g-pvp-owner" aria-label="For the owner">
      <h2 className="g-h3">Only you see this</h2>
      <p className="g-small g-muted">Your wallet owns the PvP contract.</p>
      <dl className="g-lines">
        <div><dt>Fees for you</dt><dd className="g-n">{eth(state.fees)} ETH</dd></div>
        <div><dt>New bets</dt><dd>{state.paused ? "Paused" : "On"}</dd></div>
      </dl>
      {phase !== "idle" ? <Progress phase={phase} switched={switched} /> : (
        <div className="g-row">
          <button className="g-btn soft sm" disabled={state.fees === 0} onClick={() => run(() => pvpDo("takeFees", addr), "The fees are in your wallet", `${eth(state.fees)} ETH.`)}>Take the fees</button>
          <button className="g-btn line sm" onClick={() => run(() => pvpDo("setPaused", !state.paused), state.paused ? "PvP takes bets again" : "PvP is paused", state.paused ? "" : "Rounds that are running are still drawn and paid.")}>{state.paused ? "Take bets again" : "Pause new bets"}</button>
        </div>
      )}
      <div className="gift">
        <label htmlFor="g-gift">Add to the Bonanza pot</label>
        <span className="g-field"><input id="g-gift" inputMode="decimal" autoComplete="off" value={gift} onChange={(e) => setGift(e.target.value.replace(/[^\d.]/g, ""))} />ETH</span>
        <button className="g-btn soft sm" disabled={phase !== "idle" || !(Number(gift) > 0)} onClick={() => run(() => fillPot(Number(gift) * 1e9), "The Bonanza pot has grown", `${gift} ETH more is waiting for the next Bonanza round.`)}>Add</button>
      </div>
      <Rules key={[state.roundSeconds, state.minBet, state.keepPercent, state.matched].join()} state={state} busy={phase !== "idle"} save={(rules, ...said) => run(() => pvpDo("setRules", ...rules), ...said)} />
    </section>
  );
}

/** The four rules the owner can change. */
function Rules({ state, busy, save }: { state: PvpState; busy: boolean; save: (rules: [bigint, bigint, bigint, boolean], title: string, body: string) => Promise<void> }) {
  const [f, setF] = React.useState({ secs: String(state.roundSeconds), min: String(state.minBet / 1e9), keep: String(state.keepPercent), matched: state.matched });
  const secs = Number(f.secs), min = Math.round(Number(f.min) * 1e9), keep = Number(f.keep);
  const err = !Number.isInteger(secs) || secs < 20 || secs > 86_400 ? "A round takes 20 to 86,400 seconds" : !(min >= 1) ? "Enter a smallest bet" : !Number.isInteger(keep) || keep < 0 || keep > 100 ? "Your part is 0 to 100 percent" : null;
  const same = secs === state.roundSeconds && min === state.minBet && keep === state.keepPercent && f.matched === state.matched;
  const field = (id: "secs" | "min" | "keep", label: string, unit: string) => (
    <label><span>{label}</span><span className="g-field"><input inputMode="decimal" value={f[id]} onChange={(e) => setF({ ...f, [id]: e.target.value.replace(/[^\d.]/g, "") })} />{unit}</span></label>
  );
  return (
    <details className="rules">
      <summary>Change the rules</summary>
      {field("secs", "Length of a round", "s")}
      {field("min", "Smallest bet per tile", "ETH")}
      {field("keep", "Your part of the 5%", "%")}
      <label className="check"><input type="checkbox" checked={f.matched} onChange={(e) => setF({ ...f, matched: e.target.checked })} /><span>A tile wins from each other tile only what it has on it itself</span></label>
      <button className="g-btn soft sm" disabled={busy || same || !!err} onClick={() => save([BigInt(secs), toWei(min), BigInt(keep), f.matched], "The new rules are set", "A new smallest bet counts right away, the rest for rounds that start from now on.")}>{err ?? "Save the rules"}</button>
    </details>
  );
}
