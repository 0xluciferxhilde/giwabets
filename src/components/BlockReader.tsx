import React from "react";
import { CLOSEST_REACH, MODES, outcomeOf, perfectOffset, showPick, signals, type ModeId } from "../lib/modes";
import { MARKET, num } from "../lib/markets";
import { lineAt, useLine, useRounds } from "../lib/rounds";
import GameArt from "./GameArt";

export type ReadableBlock = { number: number; hash: string; txCount: number; gasUsed: string };

type Part = "hex" | "dec2" | "dec3" | "tx" | "gas";
const READS: Record<ModeId, Part> = { coinflip: "dec2", hilo: "hex", digit: "hex", number: "dec2", closest: "dec3", txou: "tx", gasou: "gas", perfectblock: "dec2" };

/** Works all 8 results out from one block. Pointing at a game lights up the part it reads. */
export default function BlockReader({ b, start = "coinflip", line }: { b: ReadableBlock; start?: ModeId; /** the round's limit, when the block is opened from a round of `start` */ line?: number | null }) {
  const [on, setOn] = React.useState<ModeId>(start);
  const part = READS[on];
  const s = signals(b);
  const dec = s.decimal;
  const cut = part === "dec2" ? 2 : 3;
  const hot = (p: boolean) => (p ? "hot" : undefined);
  const d = s.digit;
  // the limit of the round this block decided; for any other block, the one that is being played now
  const { slots } = useRounds();
  const next = { txou: useLine("txou"), gasou: useLine("gasou") };
  const own = (m: "txou" | "gasou") => (m === start ? line : null) ?? lineAt(slots, m, b.number);
  const lines = { txou: own("txou") ?? next.txou, gasou: own("gasou") ?? next.gasou };
  const against = (m: "txou" | "gasou") => (lines[m] == null ? "" : own(m) != null ? `, and the limit was ${num(lines[m]!)}` : `. The limit is ${num(lines[m]!)} in the next round`);
  const later = perfectOffset(b.hash);
  const how: Record<ModeId, string> = {
    coinflip: `The last two digits are ${s.mod100}`,
    hilo: `The last character is ${d}${s.lastNibble > 9 ? `, which stands for ${s.lastNibble}` : ""}`,
    digit: "The last character of the hash",
    number: "The last two digits of the long number",
    closest: `The last three digits. Within ${CLOSEST_REACH} of it wins`,
    txou: `${num(b.txCount)} transactions${against("txou")}`,
    gasou: `${num(Number(b.gasUsed))} gas${against("gasou")}`,
    perfectblock: `The last two digits give ${later}, plus 1`,
  };
  const resultOf = (m: ModeId) => outcomeOf(m, b, m === "txou" || m === "gasou" ? lines[m] : null);
  return (
    <div className="g-reader">
      <dl className="g-reader-block">
        <div><dt>Block</dt><dd className="g-n">{num(b.number)}</dd></div>
        <div className="long"><dt>Its hash, the code nobody knows before</dt><dd className="code">{b.hash.slice(0, -1)}<span className={hot(part === "hex")}>{b.hash.slice(-1)}</span></dd></div>
        <div className="long"><dt>The same hash, written as an ordinary number</dt><dd className="code">{dec.slice(0, -cut)}<span className={hot(part === "dec2" || part === "dec3")}>{dec.slice(-cut)}</span></dd></div>
        <div className="half"><dt>Transactions</dt><dd className="g-n"><span className={hot(part === "tx")}>{num(b.txCount)}</span></dd></div>
        <div className="half"><dt>Gas used</dt><dd className="g-n"><span className={hot(part === "gas")}>{num(Number(b.gasUsed))}</span></dd></div>
      </dl>
      <ul className="g-reader-games" aria-label="Result of each game for this block">
        {MODES.map((m) => (
          <li key={m.id}>
            <button aria-pressed={on === m.id} onClick={() => setOn(m.id)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOn(m.id); }} onFocus={() => setOn(m.id)}>
              <GameArt art={m.id} />
              <span className="n"><b>{MARKET[m.id].label}</b><span>{how[m.id]}</span></span>
              <b className="g-n res">{showPick(m.id, resultOf(m.id), b.number)}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
