/** payout.ts — what the games contract pays: one over the chance of being right, and no fee.
 *  Every bet is 1 GBETS and earns 10 GBP. Mirrors multipleOf() in contracts/Games.sol. */
import type { ModeId } from "./modes";

export const STAKE = 1;
export const GBP_PER_BET = 10;

/** GBETS a right answer pays, for a 1 GBETS bet. */
export const PAYS: Record<ModeId, number> = { coinflip: 2, hilo: 2, txou: 2, gasou: 2, digit: 16, number: 100, closest: 8, perfectblock: 50 };

/** An amount of GBETS or GBP: "10,000", or "1.5" should there ever be parts of one. */
export const fmt = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** ETH for reading: never rounds something down to zero. */
export function fmtEth(n: number): string {
  if (n === 0) return "0";
  if (n < 0.0001) return "<0.0001";
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

/** A gain or loss with its sign, e.g. "+15" or "−1". */
export function fmtSigned(n: number): string {
  const v = Math.round(n * 100) / 100;
  return v === 0 ? "0" : `${v > 0 ? "+" : "−"}${fmt(Math.abs(v))}`;
}
