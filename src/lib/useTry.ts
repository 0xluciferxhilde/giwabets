/** useTry.ts — a free try: no wallet and no coins. The guess is fixed first, and a real GIWA block that is made
 *  a few seconds later answers it, the same way it answers a bet. */
import React from "react";
import { headNow, timeOfBlock } from "./blocks";
import { chainNow } from "./clock";
import { hex, rpc, sleep } from "./rpc";
import { isRight, outcomeOf, rolled, type ModeId } from "./modes";
import type { ReadableBlock } from "../components/BlockReader";

/** How many blocks ahead, one a second: soon enough to wait for, and nobody can know it yet. */
const AHEAD = 6;

export type Try = {
  pick: string; line: number | null;
  /** when its number is expected (ms) */
  at: number;
  /** null while it hasn't come */
  got: { block: ReadableBlock; number: number; result: string; right: boolean } | null;
};

export function useTry(mode: ModeId) {
  const [now, setNow] = React.useState<Try | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const run = React.useRef(0);
  React.useEffect(() => () => { run.current++; }, []);

  const start = async (pick: string, line: number | null) => {
    const id = ++run.current, live = () => run.current === id;
    setMsg(null);
    // right after the page has opened, the newest block may still be on its way
    if (headNow() == null) setNow({ pick, line, at: chainNow() + AHEAD * 1000 + 900, got: null });
    for (let i = 0; i < 20 && headNow() == null && live(); i++) await sleep(250);
    if (!live()) return;
    const head = headNow();
    if (head == null) { setNow(null); setMsg("GIWA isn't answering right now. Try again in a moment."); return; }
    const n = head + AHEAD, at = Math.max(chainNow() + 3000, timeOfBlock(n) + 900);
    setNow({ pick, line, at, got: null });
    await sleep(at - chainNow());
    for (let i = 0; i < 12 && live(); i++) {
      const b = (headNow() ?? 0) >= n || i > 1 ? await rpc("eth_getBlockByNumber", [hex(n), false]).catch(() => null) : null;
      if (!live()) return;
      if (b) {
        const block = { number: n, hash: b.hash as string, txCount: b.transactions.length as number, gasUsed: String(BigInt(b.gasUsed)) };
        const number = rolled(mode, block), result = mode === "perfectblock" ? String(number) : outcomeOf(mode, block, line);
        setNow({ pick, line, at, got: { block, number, result, right: isRight(mode, pick, result) } });
        return;
      }
      await sleep(700);
    }
    if (live()) { setNow(null); setMsg("GIWA didn't answer in time. Try again in a moment."); }
  };
  const stop = () => { run.current++; setNow(null); setMsg(null); };
  return { now, start, stop, msg };
}
