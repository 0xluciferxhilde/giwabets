/** points.ts — the GBP leaderboard, put in order by the points API (points/index.mjs). */
import React from "react";
import { POINTS_API } from "./config";

export type BoardRow = { rank: number; wallet: string; gbp: number; bets: number; wins: number; won: number };
export type WeekRow = { rank: number; wallet: string; bets: number };
export type Board = {
  players: number;
  week: { start: string; end: string; players: number };
  top: BoardRow[];
  weekTop: WeekRow[];
  updatedAt: string;
};
export type Rank = { wallet: string; rank: number | null; gbp: number; week: { rank: number | null; bets: number }; players: number };
export type BoardStatus = "loading" | "ok" | "offline";

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${POINTS_API}${path}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** The leaderboard, and this wallet's place on it when one is connected. */
export function useBoard(wallet: string | null) {
  const [board, setBoard] = React.useState<Board | null>(null);
  const [rank, setRank] = React.useState<Rank | null>(null);
  const [status, setStatus] = React.useState<BoardStatus>("loading");
  React.useEffect(() => {
    let alive = true;
    setRank(null);
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const [b, r] = await Promise.all([getJson<Board>("/board"), wallet ? getJson<Rank>(`/board/${wallet}`) : null]);
        if (!alive) return;
        if (!Array.isArray(b.top) || !Array.isArray(b.weekTop)) throw new Error("not a leaderboard");
        setBoard(b);
        setRank(r);
        setStatus("ok");
      } catch {
        if (alive) setStatus((s) => (s === "ok" ? "ok" : "offline")); // keep showing the last good data
      }
    };
    void load();
    const id = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(id); };
  }, [wallet]);
  return { board, rank, status };
}

/** "2d 4h 12m" until an ISO time. */
export function timeLeft(iso: string, now = Date.now()) {
  let s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}
