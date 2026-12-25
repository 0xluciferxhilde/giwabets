/** modes.ts — the 8 games and how a block answers each of them.
 *  Settlement happens in contracts/Games.sol; this is the same arithmetic for the page.
 *  The names are for people who have never seen a blockchain. In the contract the games are called
 *  Coin Flip, Hi-Lo, Txn, Gas, Closest, Lucky Digit, Perfect Block and Number. */

export type ModeId = "coinflip" | "hilo" | "digit" | "number" | "txou" | "gasou" | "closest" | "perfectblock";

export type ModeMeta = {
  id: ModeId;
  label: string;
  desc: string;
  kind: "binary" | "digit" | "number" | "closest" | "perfectblock";
  picks?: string[];
  hint?: string;
};

export const MODES: ModeMeta[] = [
  { id: "coinflip", label: "Even or odd", desc: "Is the next number even or odd?", kind: "binary", picks: ["even", "odd"] },
  { id: "hilo", label: "High or low", desc: "Is the next number from 0 to 15 high or low?", kind: "binary", picks: ["low", "high"] },
  { id: "txou", label: "Busy or quiet", desc: "Does GIWA's block hold more transactions than the round's limit?", kind: "binary", picks: ["over", "under"] },
  { id: "gasou", label: "Heavy or light", desc: "Does GIWA's block use more gas than the round's limit?", kind: "binary", picks: ["over", "under"] },
  { id: "closest", label: "Close guess", desc: "Get within 62 of a number from 0 to 999.", kind: "closest", hint: "0 to 999" },
  { id: "digit", label: "Lucky number", desc: "Name the next number from 0 to 15.", kind: "digit", hint: "0 to 15" },
  { id: "perfectblock", label: "Perfect block", desc: "One block out of 50 wins. Name it.", kind: "perfectblock", hint: "1 to 50" },
  { id: "number", label: "Exact number", desc: "Name the next number from 0 to 99.", kind: "number", hint: "0 to 99" },
];

export const MODE_MAP: Record<string, ModeMeta> = Object.fromEntries(MODES.map((m) => [m.id, m]));

export const HEX = ["0","1","2","3","4","5","6","7","8","9","a","b","c","d","e","f"];

/** Perfect Block ends this many blocks after the round's block: 0 to 49, worked out from that block's hash. */
export const PERFECT_SPAN = 50;
export const perfectOffset = (hash: string) => Number(BigInt(hash) % BigInt(PERFECT_SPAN));

/** Closest: a guess this near to the result wins. 0 and 999 are neighbours, so every guess covers 125 of 1,000. */
export const CLOSEST_REACH = 62;
export const farFrom = (a: number, b: number) => Math.min(Math.abs(a - b), 1000 - Math.abs(a - b));

/** Did this pick win, given the result? */
export const isRight = (mode: ModeId, pick: string, result: string) =>
  mode === "closest" ? farFrom(Number(pick), Number(result)) <= CLOSEST_REACH : pick === result;

/** derive display signals from a settled block (same math as backend) */
export function signals(block: { hash: string; txCount: number; gasUsed: string }) {
  const n = BigInt(block.hash);
  const lastNibble = parseInt(block.hash.slice(-1), 16);
  return {
    even: n % 2n === 0n,
    lastNibble,
    hilo: lastNibble >= 8 ? "high" : "low",
    digit: lastNibble.toString(16),
    mod100: Number(n % 100n),
    mod1000: Number(n % 1000n),
    decimal: n.toString(),
  };
}

/** what a round's block means for one game, e.g. "even", "7", "24". Txn and Gas need the round's line:
 *  without one there is no side to name, so the answer is empty. */
export function outcomeOf(mode: ModeId, block: { number: number; hash: string; txCount: number; gasUsed: string }, line?: number | null): string {
  const s = signals(block);
  switch (mode) {
    case "coinflip": return s.even ? "even" : "odd";
    case "hilo": return s.hilo;
    case "digit": return s.digit;
    case "number": return String(s.mod100);
    case "txou": return line == null ? "" : block.txCount > line ? "over" : "under";
    case "gasou": return line == null ? "" : Number(block.gasUsed) > line ? "over" : "under";
    case "closest": return String(s.mod1000);
    case "perfectblock": return String(block.number + perfectOffset(block.hash));
  }
}

/** The number a game shows for a block: the one on the roof, and the one that decides. */
export function rolled(mode: ModeId, block: { hash: string; txCount: number | null; gasUsed: number | string | null }): number {
  const s = signals({ hash: block.hash, txCount: 0, gasUsed: "0" });
  switch (mode) {
    case "coinflip": case "number": return s.mod100;
    case "hilo": case "digit": return s.lastNibble;
    case "closest": return s.mod1000;
    case "txou": return Number(block.txCount ?? 0);
    case "gasou": return Number(block.gasUsed ?? 0);
    case "perfectblock": return perfectOffset(block.hash) + 1;
  }
}

/** The page's pick as the contract wants it. Perfect Block is picked as 1 to 50 and bet as a block number. */
export const chainPick = (mode: ModeId, pick: string, target: number) => (mode === "perfectblock" ? String(target + Number(pick) - 1) : pick);

/** null when the pick can be played, otherwise what to do. */
export function pickError(mode: ModeMeta, pick: string): string | null {
  if (mode.kind === "binary") return mode.picks!.includes(pick) ? null : "Pick a side";
  if (mode.kind === "digit") return HEX.includes(pick) ? null : "Pick a number";
  if (!/^\d+$/.test(pick)) return "Pick a number";
  const n = Number(pick);
  if (mode.kind === "number") return n <= 99 ? null : "Pick a number from 0 to 99";
  if (mode.kind === "closest") return n <= 999 ? null : "Pick a number from 0 to 999";
  return n >= 1 && n <= PERFECT_SPAN ? null : "Pick a number from 1 to 50";
}

/** A pick or a result in words: "Even", "Busy", "12". `target` is the round's own block, which Perfect Block counts from. */
export function showPick(mode: string, pick: string, target?: number | null): string {
  if (!pick) return "–";
  if (mode === "txou") return pick === "over" ? "Busy" : pick === "under" ? "Quiet" : pick;
  if (mode === "gasou") return pick === "over" ? "Heavy" : pick === "under" ? "Light" : pick;
  if (mode === "digit") return String(parseInt(pick, 16));
  if (mode === "perfectblock") return target != null && Number(pick) > PERFECT_SPAN ? String(Number(pick) - target + 1) : Number(pick) > PERFECT_SPAN ? `#${Number(pick).toLocaleString("en-US")}` : pick;
  return pick.charAt(0).toUpperCase() + pick.slice(1);
}
