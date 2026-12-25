/** pvpWatch.ts — notices when a PvP round this wallet has a bet in is over, on whichever page it is. */
import React from "react";
import { PVP_READY } from "./contracts";
import { eth, myRound, newestRoundOf, refreshPvpMine, type MyRound } from "./pvp";
import { chainNow, clock } from "./clock";
import { navigate } from "./router";
import { useSession } from "./session";
import { sounds } from "./sounds";
import { toast } from "../ui/Toasts";

/** Runs when somebody looks at the tab, which can be right now: a notice in a hidden tab would be gone before it is read. */
function whenSeen(run: () => void) {
  if (document.visibilityState !== "hidden") run();
  else document.addEventListener("visibilitychange", run, { once: true });
}

/** The PvP page shows a draw in its ring; what it shows needs no notice. */
let stage: ((id: number) => boolean) | null = null;
export function usePvpStage(fn: (id: number) => boolean) {
  const ref = React.useRef(fn);
  ref.current = fn;
  React.useEffect(() => {
    const mine = (id: number) => ref.current(id);
    stage = mine;
    return () => { if (stage === mine) stage = null; };
  }, []);
}

const waiting = new Map<string, Set<number>>(); // wallet -> rounds it has a bet in that weren't over the last time
const running = new Set<number>();              // of those, the ones whose start is known

/** An opponent has joined while this wallet looked at something else: another page, or another tab. */
function started({ round: r }: MyRound) {
  if (running.has(r.id) || !r.closeAt) return;
  running.add(r.id);
  const away = document.visibilityState === "hidden", left = r.closeAt - chainNow();
  if (left < 3000 || (!away && window.location.pathname === "/pvp")) return;
  sounds.start(true);
  whenSeen(() => {
    const still = r.closeAt - chainNow();
    if (still > 0 && window.location.pathname !== "/pvp") toast({ tone: "info", title: "Somebody joined your PvP round", body: `Round ${r.id} is running and closes in ${clock(still)}.`, action: { label: "Open PvP", run: () => navigate("/pvp") } });
  });
  if (!away) return;
  const title = document.title;
  document.title = `Somebody joined: round ${r.id} runs`;
  document.addEventListener("visibilitychange", () => { document.title = title; }, { once: true });
}
let look = () => {};
export function expectRound(address: string, id: number) {
  waiting.set(address, (waiting.get(address) ?? new Set()).add(id));
  look();
}

/** How a round ended for somebody, in two short lines. */
export function outcome(x: MyRound): { tone: "win" | "info"; title: string; body: string } {
  const { round: r, total, back } = x, put = `${eth(total)} ETH`;
  if (r.state !== "drawn") return { tone: "info", title: `Your ${put} came back`, body: `PvP round ${r.id} couldn't be drawn in time.` };
  if (r.onTile[r.tile - 1] === 0) return { tone: "info", title: `Your ${put} came back`, body: `Tile ${r.tile} was drawn and nobody was on it.` };
  if (back > total) return { tone: "win", title: `You won ${eth(back - total)} ETH`, body: `Tile ${r.tile} was drawn${r.bonanza ? " in a Bonanza round" : ""}. ${eth(back)} ETH went to your wallet.` };
  if (x.staked[r.tile - 1] > 0) return { tone: "info", title: `You got ${eth(back)} ETH back`, body: `Tile ${r.tile} was drawn. You were on it, but your other tiles cost more than it won.` };
  return { tone: "info", title: `Tile ${r.tile} was drawn`, body: back > 0 ? `You weren't on it. ${eth(back)} of your ${put} came back.` : `You weren't on it. Your ${put} went to the players who were.` };
}

export function usePvpWatch() {
  const { addr, refetchPurse } = useSession();
  React.useEffect(() => {
    if (!addr || !PVP_READY) return;
    let alive = true, timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      const ids = waiting.get(addr);
      for (const id of [...(ids ?? [])]) {
        const x = await myRound(id, addr).catch(() => null);
        if (!alive) return;
        if (x && !x.round.over) started(x);
        if (!x?.round.over || x.round.unpaid) continue;
        ids!.delete(id);
        refetchPurse();
        refreshPvpMine();
        if (x.round.state === "takenBack" || stage?.(id)) continue;
        const said = outcome(x);
        whenSeen(() => toast({ ...said, ms: 12_000, action: { label: "Open PvP", run: () => navigate("/pvp") } }));
      }
      if (ids?.size) again();
    };
    const again = () => { clearTimeout(timer); timer = setTimeout(() => void check().catch(again), 4000); };
    look = again;
    // a bet from an earlier visit may still be waiting
    void (async () => {
      const id = await newestRoundOf(addr);
      const x = id ? await myRound(id, addr) : null;
      if (alive && x && !x.round.over) expectRound(addr, x.round.id);
    })().catch(() => {});
    again();
    return () => { alive = false; clearTimeout(timer); look = () => {}; };
  }, [addr, refetchPurse]);
}
