import React from "react";
import { Minus, Plus } from "lucide-react";
import { CLOSEST_REACH, HEX, PERFECT_SPAN, showPick } from "../lib/modes";
import type { Market } from "../lib/markets";
import { useMedia } from "../lib/ui";
import { SmallTile, TileShape } from "./Roof";

const any = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const N16 = Array.from({ length: 16 }, (_, i) => i);

/** The answers of a game, ready to be tapped. Two big tiles, a field of small ones, or a line to slide on. */
export default function Pick({ market, pick, onPick, disabled = false }: { market: Market; pick: string; onPick: (pick: string, el: HTMLElement | null) => void; disabled?: boolean }) {
  const phone = useMedia("(max-width: 860px)"), wide = useMedia("(min-width: 1240px)");
  if (market.sides) return (
    <div className="g-two" role="group" aria-label={market.question}>
      {market.sides.map((s, i) => (
        <div key={s.pick} className="g-side">
          {market.id === "hilo" && <Numbers from={i * 8} on={pick === s.pick} />}
          <button className={`g-tile${pick === "" ? "" : pick === s.pick ? " on" : " off"}`} style={{ height: phone ? 134 : market.id === "hilo" ? 158 : 190 }} aria-pressed={pick === s.pick} disabled={disabled} onClick={(e) => onPick(s.pick, e.currentTarget)}>
            <TileShape height={phone ? 134 : market.id === "hilo" ? 158 : 190} />
            <b>{s.label}</b><small>{s.hint}</small>
          </button>
        </div>
      ))}
    </div>
  );
  if (market.kind === "closest") return <Near pick={pick} onPick={onPick} disabled={disabled} />;
  const list = market.kind === "digit" ? HEX : Array.from({ length: market.kind === "number" ? 100 : PERFECT_SPAN }, (_, i) => String(market.kind === "number" ? i : i + 1));
  return <Field market={market} list={list} cols={market.kind === "digit" ? 8 : market.kind === "number" && wide ? 20 : 10} pick={pick} onPick={onPick} disabled={disabled} />;
}

/** High or low: the eight numbers of one side. */
export const Numbers = ({ from, on }: { from: number; on: boolean }) => (
  <div className={`g-nums${on ? " on" : ""}`} aria-hidden="true">{N16.slice(from, from + 8).map((n) => <span key={n} className="g-num-t"><SmallTile /><b className="g-n">{n}</b></span>)}</div>
);

/** One small tile per number. A single stop for the tab key; the arrow keys move and pick. */
function Field({ market, list, cols, pick, onPick, disabled }: { market: Market; list: string[]; cols: number; pick: string; onPick: (pick: string, el: HTMLElement | null) => void; disabled: boolean }) {
  const box = React.useRef<HTMLDivElement>(null);
  const at = Math.max(0, list.indexOf(pick));
  const keys = (e: React.KeyboardEvent, i: number) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = i + d;
    if (next < 0 || next >= list.length) return;
    onPick(list[next], null);
    (box.current?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div>
      <div className={`g-field-t c${cols}`} ref={box} role="radiogroup" aria-label={market.question} style={{ "--cols": cols } as React.CSSProperties}>
        {list.map((v, i) => (
          <button key={v} role="radio" aria-checked={pick === v} tabIndex={i === at ? 0 : -1} disabled={disabled} className={`g-num-t${pick === v ? " on" : ""}`} onClick={(e) => onPick(v, e.currentTarget)} onKeyDown={(e) => keys(e, i)}>
            <SmallTile /><b className="g-n">{showPick(market.id, v)}</b>
          </button>
        ))}
      </div>
      <button className="g-text-link g-any" disabled={disabled} onClick={() => onPick(list[any(list.length)], null)}>Pick one for me</button>
    </div>
  );
}

/** Close guess: a number from 0 to 999 on a line, with the stretch that wins around it. */
function Near({ pick, onPick, disabled }: { pick: string; onPick: (pick: string, el: HTMLElement | null) => void; disabled: boolean }) {
  const id = React.useId();
  const n = pick === "" ? null : Math.min(999, Number(pick));
  const put = (v: number) => onPick(String(Math.min(999, Math.max(0, v))), null);
  const low = n == null ? 0 : n - CLOSEST_REACH, high = n == null ? 0 : n + CLOSEST_REACH, w = (a: number) => (a + 1000) % 1000;
  // the line is a ring: past 999 it goes on at 0
  const parts = n == null ? [] : low < 0 ? [[0, high], [1000 + low, 999]] : high > 999 ? [[low, 999], [0, high - 1000]] : [[low, high]];
  return (
    <div className="g-near">
      <div className="g-near-n">
        <button className="g-icon" aria-label="One lower" disabled={disabled || !n} onClick={() => put((n ?? 0) - 1)}><Minus size={20} /></button>
        <label htmlFor={id} className="g-sr">Your number, 0 to 999</label>
        <input id={id} type="text" inputMode="numeric" autoComplete="off" maxLength={3} placeholder="0 to 999" value={pick} disabled={disabled} onChange={(e) => onPick(e.target.value.replace(/\D/g, "").slice(0, 3).replace(/^0+(?=\d)/, ""), null)} />
        <button className="g-icon" aria-label="One higher" disabled={disabled || n == null || n >= 999} onClick={() => put((n ?? 0) + 1)}><Plus size={20} /></button>
      </div>
      <div className="g-near-line">
        {parts.map(([a, b]) => <i key={a} style={{ left: `${a / 9.99}%`, width: `${(b - a) / 9.99}%` }} />)}
        <input type="range" min={0} max={999} value={n ?? 500} disabled={disabled} aria-label="Slide to your number" className={n == null ? "none" : ""} onChange={(e) => put(Number(e.target.value))} />
      </div>
      <p className="g-near-says"><span>{n == null ? "Slide to a number, or type it." : <>Every number from <b className="g-n">{w(low)}</b> to <b className="g-n">{w(high)}</b> wins.</>}</span><button className="g-text-link g-any" disabled={disabled} onClick={() => put(any(1000))}>Pick one for me</button></p>
    </div>
  );
}

/** After the guess: what you said, and once it's there what came up. The accent goes to the guess, unless it was wrong. */
export function Picked({ market, pick, result }: { market: Market; pick: string; /** the number that came up, and the answer it makes right */ result?: { number: string; answer: string; right: boolean } }) {
  const phone = useMedia("(max-width: 860px)");
  const h = result ? (phone ? 96 : 110) : phone ? 134 : market.id === "hilo" ? 158 : 190;
  const tile = (key: string, tone: "on" | "off" | "was", big: string, small: string) => <div key={key} className={`g-tile ${tone}`} style={{ height: h }}><TileShape height={h} /><b className="g-n">{big}</b><small>{small}</small></div>;
  if (market.sides) return (
    <div className={`g-two${result ? " small" : ""}`}>
      {market.sides.map((s, i) => (
        <div key={s.pick} className="g-side">
          {market.id === "hilo" && !result && <Numbers from={i * 8} on={pick === s.pick} />}
          {tile(s.pick, !result ? (pick === s.pick ? "on" : "off") : s.pick !== result.answer ? "off" : result.right ? "on" : "was", s.label, pick === s.pick ? "your guess" : result?.answer === s.pick ? "it was this" : s.hint)}
        </div>
      ))}
    </div>
  );
  const n = Number(pick), near = market.kind === "closest" ? `${(n - CLOSEST_REACH + 1000) % 1000} to ${(n + CLOSEST_REACH) % 1000} wins` : "your number";
  return (
    <div className={`g-two${result ? " small" : " one"}`}>
      {tile("you", !result || result.right ? "on" : "off", showPick(market.id, pick), result ? "your number" : near)}
      {result && tile("it", result.right ? "on" : "was", result.number, "came up")}
    </div>
  );
}
