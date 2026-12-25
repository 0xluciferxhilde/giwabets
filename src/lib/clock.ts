/** clock.ts — one shared clock, corrected to chain time when the device clock is wrong.
 *  Only small leaf components subscribe, so a tick never re-renders a page. */
import React from "react";

let skew = 0;

/** Called with each new block. A device clock that is close enough is trusted as it is. */
export function syncClock(blockTsMs: number) {
  const diff = blockTsMs + 500 - Date.now();
  skew = Math.abs(diff) > 5000 ? diff : 0;
}

/** Current time in ms, on the chain's clock. */
export const chainNow = () => Date.now() + skew;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let second = Math.floor(chainNow() / 1000);

function schedule() {
  timer = setTimeout(() => {
    second = Math.floor(chainNow() / 1000);
    listeners.forEach((l) => l());
    schedule();
  }, 1000 - (chainNow() % 1000) + 5);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) { second = Math.floor(chainNow() / 1000); schedule(); }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) { clearTimeout(timer); timer = undefined; }
  };
}

/** Re-renders once a second; returns chain time in ms, rounded down to the second. */
export function useNow(): number {
  return React.useSyncExternalStore(subscribe, () => second) * 1000;
}

/** Re-renders only when `pick(now)` changes, e.g. when a round goes from open to closed. */
export function useAt<T extends string | number | boolean | null>(pick: (now: number) => T): T {
  return React.useSyncExternalStore(subscribe, () => pick(second * 1000));
}

/** "1:46", or "1h 04m" for long waits. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const timeOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "2:31 PM" today, "7 Dec, 2:31 PM" otherwise. */
export function whenOf(ms: number): string {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString() ? timeOf(ms) : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${timeOf(ms)}`;
}
