/** markets.ts — how each game is presented as a market: its question, sides, and
 *  what it reads from a block. Results and payouts come from modes.ts and payout.ts. */
import { HEX, MODES, MODE_MAP, showPick, type ModeId, type ModeMeta } from "./modes";
import type { LiveBlock } from "./blocks";
import type { Slot } from "./rounds";

export type Tone = "cool" | "warm";
export type Side = { pick: string; label: string; hint: string; tone: Tone };

export type Market = ModeMeta & {
  slug: string;
  /** the page's title */
  question: string;
  /** what comes up, e.g. "The next number, 0 to 99," */
  what: string;
  /** the same for a free try, whose block comes right after the guess */
  soon: string;
  /** what being right brings */
  wins: string;
  /** how the block settles it, for those who want to know */
  rule: string;
  sides: [Side, Side] | null;
  /** which chart shows this game's live data */
  chart: "wave" | "line" | "rows" | "offset";
};

/** Where the numbers come from. Each `rule` goes on from here. */
export const HASH = "Every block on GIWA has a long code, its hash, that nobody can know before the block is made.";
const DOUBLE = "Guess right, get double.";

const EXTRA: Record<ModeId, Omit<Market, keyof ModeMeta>> = {
  coinflip: {
    slug: "coin-flip", question: "Even or odd?", what: "The next number, 0 to 99,", soon: "A number from 0 to 99 comes up a few seconds after you guess.", wins: DOUBLE, chart: "wave",
    rule: "Written as an ordinary number, the hash ends in two digits. They are the number that comes up. 0 counts as even.",
    sides: [{ pick: "even", label: "Even", hint: "24, 56, 80", tone: "cool" }, { pick: "odd", label: "Odd", hint: "13, 47, 91", tone: "warm" }],
  },
  hilo: {
    slug: "hi-lo", question: "High or low?", what: "The next number, 0 to 15,", soon: "A number from 0 to 15 comes up a few seconds after you guess.", wins: DOUBLE, chart: "wave",
    rule: "The last character of the hash stands for a number: 0 to 9 for themselves, and a to f for 10 to 15. 0 to 7 is low, 8 to 15 is high.",
    sides: [{ pick: "low", label: "Low", hint: "0 to 7", tone: "cool" }, { pick: "high", label: "High", hint: "8 to 15", tone: "warm" }],
  },
  // these two are asked about a limit, which every round has its own of: see withLine()
  txou: {
    slug: "transactions", question: "Busy or quiet?", what: "The block that counts", soon: "A new block on GIWA comes a few seconds after you guess.", wins: DOUBLE, chart: "line",
    rule: "A block holds the transactions people have just sent. Every round has its own limit: the middle of the last 10 minutes of blocks when the round opens. More than that is busy.",
    sides: [{ pick: "over", label: "Busy", hint: "above the limit", tone: "warm" }, { pick: "under", label: "Quiet", hint: "up to the limit", tone: "cool" }],
  },
  gasou: {
    slug: "gas", question: "Heavy or light?", what: "The block that counts", soon: "A new block on GIWA comes a few seconds after you guess.", wins: DOUBLE, chart: "line",
    rule: "Gas is the work a block does. Every round has its own limit: the middle of the last 10 minutes of blocks when the round opens. More than that is heavy.",
    sides: [{ pick: "over", label: "Heavy", hint: "above the limit", tone: "warm" }, { pick: "under", label: "Light", hint: "up to the limit", tone: "cool" }],
  },
  closest: {
    slug: "closest", question: "How close can you get?", what: "The next number, 0 to 999,", soon: "A number from 0 to 999 comes up a few seconds after you guess.", wins: "Be within 62 of it and get 8 coins for 1.", chart: "rows", sides: null,
    rule: "Written as an ordinary number, the hash ends in three digits. They are the number that comes up. You win if you are at most 62 away. 999 and 0 are neighbours, so every guess has the same chance.",
  },
  digit: {
    slug: "lucky-digit", question: "What's your lucky number?", what: "The next number, 0 to 15,", soon: "A number from 0 to 15 comes up a few seconds after you guess.", wins: "Name it and get 16 coins for 1.", chart: "rows", sides: null,
    rule: "The last character of the hash stands for a number: 0 to 9 for themselves, and a to f for 10 to 15.",
  },
  perfectblock: {
    slug: "perfect-block", question: "Which block of 50?", what: "The next number, 1 to 50,", soon: "A number from 1 to 50 comes up a few seconds after you guess.", wins: "Name it and get 50 coins for 1.", chart: "offset", sides: null,
    rule: "The round's own block and the 49 after it are numbered 1 to 50. The hash of the round's block, written as an ordinary number, says which of them wins: its last two digits, minus 50 if they are 50 or more, plus 1. All 50 are equally likely.",
  },
  number: {
    slug: "number", question: "Name the exact number", what: "The next number, 0 to 99,", soon: "A number from 0 to 99 comes up a few seconds after you guess.", wins: "Name it and get 100 coins for 1.", chart: "rows", sides: null,
    rule: "Written as an ordinary number, the hash ends in two digits. They are the number that comes up.",
  },
};

export const MARKETS: Market[] = MODES.map((m) => ({ ...m, ...EXTRA[m.id] }));
export const MARKET: Record<ModeId, Market> = Object.fromEntries(MARKETS.map((m) => [m.id, m])) as Record<ModeId, Market>;
export const marketBySlug = (slug: string) => MARKETS.find((m) => m.slug === slug) ?? null;

/** The number that came up in a round, read from its settled results; null if it wasn't settled. */
export function rolledIn(slot: Slot, mode: ModeId): number | null {
  const g = slot.games, r = g[mode];
  if (!r?.result) return null;
  switch (mode) {
    case "coinflip": return g.number?.result ? Number(g.number.result) : null;
    case "hilo": return g.digit?.result ? parseInt(g.digit.result, 16) : null;
    case "digit": return parseInt(r.result, 16);
    case "txou": case "gasou": return r.metric;
    case "perfectblock": return Number(r.result) - r.target + 1;
    default: return Number(r.result);
  }
}
/** The same number as it is written on the roof. */
export const onRoof = (mode: ModeId, n: number) => (mode === "gasou" ? fmtLine(mode, n) : String(n));

/** Txn and Gas: "34" or "5.9M" */
export const fmtLine = (mode: ModeId, v: number) =>
  mode === "gasou" ? (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(0)}K` : String(v)) : num(v);

/** Txn and Gas worded for one round, with its limit. Other games, and rounds that aren't known yet, stay as they are. */
export function withLine(market: Market, line: number | null | undefined): Market {
  if (line == null || !market.sides || (market.id !== "txou" && market.id !== "gasou")) return market;
  const [over, under] = market.sides;
  const how = " This limit was the middle of the last 10 minutes when the round opened, and it can't change.";
  const million = line >= 1e6 ? `${+(line / 1e6).toFixed(1)} million` : num(line);
  return market.id === "txou" ? {
    ...market,
    wins: `Busy is ${num(line + 1)} transactions or more. ${DOUBLE}`,
    rule: `A block holds the transactions people have just sent. ${num(line + 1)} or more is busy, ${num(line)} or fewer is quiet.${how}`,
    sides: [{ ...over, hint: `${num(line + 1)} or more` }, { ...under, hint: `${num(line)} or fewer` }],
  } : {
    ...market,
    wins: `Heavy is more than ${million} gas, the work a block does. ${DOUBLE}`,
    rule: `Gas is the work a block does. More than ${num(line)} is heavy. Exactly that or less is light.${how}`,
    sides: [{ ...over, hint: `above ${fmtLine("gasou", line)}` }, { ...under, hint: `${fmtLine("gasou", line)} or less` }],
  };
}

export function toneOf(mode: string, pick: string | null | undefined): Tone | null {
  return MARKET[mode as ModeId]?.sides?.find((s) => s.pick === pick)?.tone ?? null;
}

const last = (h: string, n: number) => Number(BigInt(h) % BigInt(10 ** n));

/** The number a market reads from a block, or null while that part isn't known. */
export function readingOf(mode: ModeId, b: LiveBlock): number | null {
  switch (mode) {
    case "coinflip": case "hilo": case "digit": return b.hash ? parseInt(b.hash.slice(-1), 16) : null;
    case "number": return b.hash ? last(b.hash, 2) : null;
    case "closest": return b.hash ? last(b.hash, 3) : null;
    case "txou": return b.txCount;
    case "gasou": return b.gasUsed;
    case "perfectblock": return b.number;
  }
}

/** Which pick a block would have paid, as the page writes picks. Txn and Gas need a round's line for that. */
export function pickOf(mode: ModeId, b: LiveBlock, line?: number | null): string | null {
  const v = readingOf(mode, b);
  if (v == null) return null;
  switch (mode) {
    case "coinflip": return v % 2 === 0 ? "even" : "odd";
    case "hilo": return v >= 8 ? "high" : "low";
    case "txou": case "gasou": return line == null ? null : v > line ? "over" : "under";
    case "digit": return HEX[v];
    default: return String(v);
  }
}

export const nameOf = (mode: string) => MODE_MAP[mode]?.label ?? mode;
export { showPick };
export const num = (n: number) => n.toLocaleString("en-US");
/** "1 bet", "2 bets", "1,204 wallets", "3 guesses" */
export const count = (n: number, one: string) => `${num(n)} ${n === 1 ? one : `${one}${one.endsWith("s") ? "es" : "s"}`}`;
export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
