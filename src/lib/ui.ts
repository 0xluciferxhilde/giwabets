/** ui.ts — which dialog is open, and which round and answer a game page is on. */
import React from "react";
import type { ModeId } from "./modes";

/** One of this wallet's bets that has just been decided, with the block that did it. */
export type Verdict = {
  mode: ModeId; roundId: number;
  block: { number: number; hash: string; txCount: number; gasUsed: number };
  /** Txn and Gas: the round's limit */
  line: number | null;
  pick: string; payout: number; kind: "win" | "loss";
};

export type Overlay =
  | { kind: "block"; n: number; mode?: ModeId; line?: number | null }
  | { kind: "search" };

/** key = lock time (seconds) of the chosen round, or null to follow the next one that can take a bet */
export type Target = { mode: ModeId; key: number | null; pick: string };

type UI = { overlays: Overlay[]; target: Target | null };
let ui: UI = { overlays: [], target: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<UI>) => { ui = { ...ui, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const openOverlay = (o: Overlay) => set({ overlays: [...ui.overlays.filter((x) => x.kind !== o.kind), o] });
export const closeOverlay = (kind: Overlay["kind"]) => set({ overlays: ui.overlays.filter((x) => x.kind !== kind) });
export const useOverlays = () => React.useSyncExternalStore(subscribe, () => ui.overlays);

export const useTarget = () => React.useSyncExternalStore(subscribe, () => ui.target);
export const setTarget = (t: Target | null) => set({ target: t });

export function useMedia(query: string): boolean {
  return React.useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches,
  );
}
export const useWide = () => useMedia("(min-width: 1080px)");
