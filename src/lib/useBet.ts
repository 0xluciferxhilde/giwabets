/** useBet.ts — sends one bet on one of the 8 games and says how it is going. */
import React from "react";
import { useWrite } from "./useWrite";
import { useSession } from "./session";
import type { GameRound } from "./rounds";
import { chainPick, type ModeId } from "./modes";
import { nameOf, showPick } from "./markets";
import { navigate } from "./router";
import { toast } from "../ui/Toasts";

export type Placed = { round: GameRound; pick: string; hash: string };

export function useBet(mode: ModeId) {
  const { addr, afterBet } = useSession();
  const { bet, phase, needsSwitch } = useWrite();
  const [msg, setMsg] = React.useState<string | null>(null);
  const [placed, setPlaced] = React.useState<Placed | null>(null);
  /** fixed at the start, so that the progress bar keeps its steps */
  const [switched, setSwitched] = React.useState(false);
  const sending = React.useRef(false), alive = React.useRef(true);
  React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // another account has its own bets
  React.useEffect(() => { setPlaced(null); setMsg(null); }, [addr]);

  const place = async (round: GameRound, pick: string) => {
    if (sending.current) return;
    sending.current = true;
    setMsg(null);
    setSwitched(needsSwitch);
    const r = await bet(mode, round.id, chainPick(mode, pick, round.target));
    sending.current = false;
    if (r.ok === true) {
      afterBet(round.id, mode, r.hash);
      if (alive.current) setPlaced({ round, pick, hash: r.hash });
      // the page may have been left while the wallet was open
      else toast({ tone: "win", title: "You're in", body: `${nameOf(mode)}: you said ${showPick(mode, pick, round.target).toLowerCase()}.`, action: { label: "My bets", run: () => navigate("/portfolio") } });
      return true;
    }
    if (alive.current) setMsg(r.message);
    else toast({ tone: "warn", title: `${nameOf(mode)}: you're not in`, body: r.message, ms: 10_000 });
    return false;
  };
  return { place, phase, busy: phase !== "idle", switched, msg, clear: () => setMsg(null), placed, forget: () => setPlaced(null) };
}
