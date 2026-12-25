/** coins.ts — GBETS and GBP: what everybody has minted, and what one wallet holds. */
import React from "react";
import type { Abi } from "viem";
import { COIN_ABI, FREE_MINT, GAMES, GAMES_ABI, GBETS, GBP, READY } from "./contracts";
import { ETH_ABI, MULTICALL, poller, readMany, type Read } from "./read";

const coin = (to: `0x${string}`, fn: string, ...args: unknown[]): Read => ({ to, abi: COIN_ABI as Abi, fn, args });
const game = (fn: string, ...args: unknown[]): Read => ({ to: GAMES, abi: GAMES_ABI as Abi, fn, args });
/** token units to a number; four decimals are more than anything here needs */
const amount = (v: bigint | null) => (v == null ? 0 : Number(v / 10n ** 14n) / 1e4);

export type Totals = {
  /** wallets that minted, and the GBETS they got */
  minters: number;
  minted: number;
  /** GBETS in all wallets now */
  supply: number;
  /** ETH a wallet has to hold to mint; the owner can change it */
  minEth: number;
  latest: Array<{ wallet: string; at: number }>;
  bets: number;
  players: number;
  /** bets a day that earn GBP; 0 means all */
  pointBetsPerDay: number;
};

let totals: Totals | null = null;
const board = poller(async () => {
  if (!READY) return;
  try {
    const [minters, supply, minEth, latest, bets, players, perDay] = await readMany([
      coin(GBETS, "minters"), coin(GBETS, "totalSupply"), coin(GBETS, "minEth"), coin(GBETS, "latestMints", 8n), game("betCount"), game("playerCount"), game("pointBetsPerDay"),
    ]);
    if (minters == null) return;
    const n = Number(minters);
    if (totals && n < totals.minters) return; // a node that lags behind
    totals = {
      minters: n, minted: n * FREE_MINT, supply: amount(supply), minEth: Number(minEth ?? 0n) / 1e18,
      latest: latest ? (latest[0] as string[]).map((wallet, i) => ({ wallet: wallet.toLowerCase(), at: Number(latest[1][i]) * 1000 })) : [],
      bets: Number(bets ?? 0n), players: Number(players ?? 0n), pointBetsPerDay: Number(perDay ?? 0n),
    };
    board.tell();
  } catch { /* keep the last numbers */ }
}, 10_000);
/** null until the first answer */
export const useTotals = () => React.useSyncExternalStore(board.subscribe, () => totals);
export const refreshTotals = board.refresh;

export type Purse = {
  eth: number;
  gbets: number;
  /** all GBP ever earned: this is what ranks a wallet */
  gbp: number;
  /** when this wallet minted (ms), or null if it hasn't */
  mintedAt: number | null;
  bets: number;
  wins: number;
  /** bets placed on the current UTC day */
  today: number;
};

/** What one wallet holds; null until it is read. Call this once (session.tsx) and share the result. */
export function usePurse(address: string | null) {
  const [purse, setPurse] = React.useState<Purse | null>(null);
  const poke = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    setPurse(null);
    if (!address || !READY) return;
    let alive = true;
    const p = poller(async () => {
      try {
        const [eth, gbets, earned, mintedAt, player] = await readMany([
          { to: MULTICALL, abi: ETH_ABI as unknown as Abi, fn: "getEthBalance", args: [address] },
          coin(GBETS, "balanceOf", address), coin(GBP, "earned", address), coin(GBETS, "mintedAt", address), game("players", address),
        ]);
        if (!alive || gbets == null || mintedAt == null) return;
        const day = Math.floor(Date.now() / 86_400_000);
        setPurse({ eth: Number(eth ?? 0n) / 1e18, gbets: amount(gbets), gbp: amount(earned), mintedAt: Number(mintedAt) ? Number(mintedAt) * 1000 : null, bets: player?.[0] ?? 0, wins: player?.[1] ?? 0, today: player?.[2] === day ? player[3] : 0 });
      } catch { /* keep the last numbers */ }
    }, 7000);
    poke.current = p.refresh;
    const off = p.subscribe(() => {});
    return () => { alive = false; off(); poke.current = () => {}; };
  }, [address]);
  const refetch = React.useCallback(() => poke.current(), []);
  return { purse, refetch };
}
