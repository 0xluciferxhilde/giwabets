/** Mint.tsx — the free mint of a wallet: where it stands, and the button for it. Used by the page of the free coins. */
import React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { useSession } from "../lib/session";
import { useTotals } from "../lib/coins";
import { useWrite, type Phase } from "../lib/useWrite";
import { FREE_MINT } from "../lib/contracts";
import { toast } from "../ui/Toasts";
import { fmt } from "../lib/payout";

/** connect: no wallet. loading: not read yet. done: minted. poor: too little ETH. ready: can mint now. */
export type MintState = "connect" | "loading" | "done" | "poor" | "ready";

export function useMint() {
  const { addr, purse, afterMint } = useSession();
  const totals = useTotals();
  const { mint, phase, needsSwitch } = useWrite();
  const [msg, setMsg] = React.useState<string | null>(null);
  /** the wallet that has just minted; its balance follows a moment later */
  const [fresh, setFresh] = React.useState<string | null>(null);
  const [switched, setSwitched] = React.useState(false);
  React.useEffect(() => setMsg(null), [addr]);
  const alive = React.useRef(true);
  React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const need = totals?.minEth ?? 0.01;
  const state: MintState = !addr ? "connect" : !purse || !totals ? "loading" : purse.mintedAt || fresh === addr ? "done" : purse.eth < need ? "poor" : "ready";
  const run = async () => {
    if (state !== "ready" || phase !== "idle" || !addr) return;
    setMsg(null);
    setSwitched(needsSwitch);
    const r = await mint();
    if (r.ok === true) {
      setFresh(addr);
      afterMint();
      // the page says it itself, unless it was left while the wallet was open
      if (!alive.current) toast({ tone: "win", title: `${fmt(FREE_MINT)} coins are yours`, body: "Every guess costs 1 of them." });
    } else setMsg(r.message);
  };
  return { state, need, eth: purse?.eth ?? null, phase, switched, msg, run, justMinted: fresh != null && fresh === addr };
}

const STEPS: Array<[Phase, string]> = [
  ["switching", "Switch to GIWA Sepolia in your wallet"],
  ["wallet", "Confirm in your wallet"],
  ["mining", "Waiting for the next block"],
];

/** Where a transaction is, in place of the button that started it. */
export function Progress({ phase, switched }: { phase: Phase; switched: boolean }) {
  const steps = switched ? STEPS : STEPS.slice(1);
  const at = Math.max(0, steps.findIndex(([p]) => p === phase));
  return (
    <div className="g-prog" role="status">
      <div className="bars">{steps.map(([p], i) => <i key={p} className={i < at ? "done" : i === at ? "on" : ""} />)}</div>
      <AnimatePresence mode="popLayout" initial={false}>
        <m.p key={phase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>{steps[at][1]}</m.p>
      </AnimatePresence>
    </div>
  );
}
