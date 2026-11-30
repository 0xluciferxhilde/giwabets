/** points.ts — Season 1 points + weekly leaderboard, read from the points API (points/index.mjs). */
import React from "react";
import { POINTS_API } from "./config";

export type BoardRow = { rank: number; wallet: string; bets: number; points: number };
export type WeekInfo = { index: number; start: string; end: string };
export type Board = {
  season: { name: string; start: string };
  week: WeekInfo & { resetsInSec: number };
  players: number;
  top: BoardRow[];
  lastWeek: (WeekInfo & { top: BoardRow[] }) | null;
  rules: { dailyBets: number; dailyPoints: number; tiers: Array<[number, number, number]>; minStakeWei: string };
  indexedTo: number;
  updatedAt: string;
};
export type Profile = {
  wallet: string;
  excluded: boolean;
  points: { total: number; daily: number; weekly: number };
  today: { bets: number; needed: number; earned: boolean; resetsInSec: number };
  week: WeekInfo & { bets: number; rank: number | null; projected: number };
  history: Array<WeekInfo & { bets: number; rank: number; points: number }>;
  indexedTo: number;
};
export type PointsStatus = "loading" | "ok" | "offline";

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${POINTS_API}${path}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** Polls the leaderboard (and this wallet's profile when connected). */
export function usePoints(wallet: string | null, active = true) {
  const [board, setBoard] = React.useState<Board | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [status, setStatus] = React.useState<PointsStatus>("loading");

  React.useEffect(() => {
    if (!active) return;
    let alive = true;
    setProfile(null);
    const load = async () => {
      try {
        const [b, p] = await Promise.all([
          getJson<Board>("/leaderboard"),
          wallet ? getJson<Profile>(`/profile/${wallet}`) : Promise.resolve(null),
        ]);
        if (!alive) return;
        setBoard(b);
        setProfile(p);
        setStatus("ok");
      } catch {
        if (alive) setStatus((s) => (s === "ok" ? "ok" : "offline")); // keep showing the last good data
      }
    };
    load();
    const id = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(id); };
  }, [wallet, active]);

  return { board, profile, status };
}

/** "2d 4h 12m" until an ISO time. */
export function timeLeft(iso: string, now = Date.now()) {
  let s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** All-time bet count (every wallet, every game) from the points API; null until it answers. */
export function useTotalBets() {
  const [total, setTotal] = React.useState<number | null>(null);
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const s = await getJson<{ totalBets: number }>("/stats");
        if (alive && Number.isFinite(s.totalBets)) setTotal(s.totalBets);
      } catch { /* keep the last number */ }
    };
    load();
    const id = setInterval(load, 10_000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return total;
}
