/** settle.ts — notices when one of this wallet's bets is decided while the site is open. */
import React from "react";
import { useSession } from "./session";
import { rpc, hex } from "./rpc";
import { nameOf, showPick } from "./markets";
import { rolled, type ModeId } from "./modes";
import { STAKE, fmt, fmtSigned } from "./payout";
import { headNow } from "./blocks";
import { navigate } from "./router";
import type { Verdict } from "./ui";
import { toast } from "../ui/Toasts";
import type { Bet } from "./bets";

/** Reads the block that decided a bet. */
async function verdictOf(b: Bet): Promise<Verdict> {
  const x = await rpc("eth_getBlockByNumber", [hex(b.target), false]);
  return { mode: b.mode, roundId: b.roundId, block: { number: b.target, hash: x.hash, txCount: x.transactions.length, gasUsed: Number(x.gasUsed) }, line: b.line, pick: b.pick, payout: b.payout, kind: b.win ? "win" : "loss" };
}

/** The game on screen shows its own results on its roof. */
let stage: { mode: ModeId; take: (v: Verdict) => boolean } | null = null;
export function useVerdict(mode: ModeId, fn: (v: Verdict) => boolean) {
  const ref = React.useRef(fn);
  ref.current = fn;
  React.useEffect(() => {
    const mine = { mode, take: (v: Verdict) => ref.current(v) };
    stage = mine;
    return () => { if (stage === mine) stage = null; };
  }, [mode]);
}

export function useSettleWatch() {
  const { addr, bets, history } = useSession();
  const seen = React.useRef<{ addr: string | null; open: Set<number> | null }>({ addr: null, open: null });
  React.useEffect(() => {
    if (!addr || !history.loaded) { seen.current = { addr, open: null }; return; }
    const before = seen.current.addr === addr ? seen.current.open : null;
    seen.current = { addr, open: new Set(bets.filter((b) => !b.settled).map((b) => b.number)) };
    if (!before) return;
    const done = bets.filter((b) => b.settled && before.has(b.number)), see = { label: "My bets", run: () => navigate("/portfolio") };
    const alone = done.filter((b) => b.mode === stage?.mode), others = done.filter((b) => !alone.includes(b));
    // several at once: one line says it all, next to what the roof shows
    if (others.length > 3) {
      const net = others.reduce((s, b) => s + b.payout - STAKE, 0), wins = others.filter((b) => b.win).length;
      toast({ tone: net > 0 ? "win" : "info", ms: 14_000, title: `You were right ${wins} of ${others.length} times`, body: `Together that is ${fmtSigned(net)} ${Math.abs(net) === 1 ? "coin" : "coins"}.`, action: see });
    }
    for (const b of others.length > 3 ? alone : done) {
      void (async () => {
        const v = b.state === "settled" ? await verdictOf(b).catch(() => null) : null;
        // only a block that has just landed goes on the roof; older ones stay a notice
        const head = headNow();
        if (v && (head == null || head - b.target < 180) && stage?.mode === b.mode && stage.take(v)) return;
        const said = showPick(b.mode, b.pick, b.target), was = v ? fmt(rolled(b.mode, v.block)) : showPick(b.mode, b.result, b.target);
        toast({
          tone: b.win ? "win" : "info", ms: 12_000, action: see,
          title: b.win ? `You won ${fmt(b.payout)} coins` : b.state === "refunded" ? "Your coin came back" : `${nameOf(b.mode)}: not this time`,
          body: b.state === "refunded" ? `That round of ${nameOf(b.mode)} had no result in time.` : `It was ${was}. You said ${said.toLowerCase()}.`,
        });
      })();
    }
  }, [addr, bets, history.loaded]);
}
