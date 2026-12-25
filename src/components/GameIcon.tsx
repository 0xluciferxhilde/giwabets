import React from "react";
import type { ModeId } from "../lib/modes";

export const TILE = "M8 3Q44 21 80 3Q84 2 85 6L87 47Q87 51 83 53Q44 73 5 53Q1 51 1 47L3 6Q4 2 8 3Z";

/** What each game reads from a block, drawn on a roof tile. */
const GLYPH: Record<ModeId, React.ReactNode> = {
  coinflip: <><circle cx="44" cy="39" r="14" className="s" /><path d="M44 25a14 14 0 0 1 0 28z" className="f" /></>,
  hilo: <><path d="M44 21l12 14H32z" className="f" /><path d="M44 57l12-14H32z" className="s" /></>,
  txou: <><path d="M27 54v-9M36 54V33M45 54V40M54 54V27M63 54v-15" className="s" /><path d="M21 36.5h46" className="s dash" /></>,
  gasou: <><path d="M28 49a18 18 0 1 1 32 0" className="s" /><path d="M44 43l9-11" className="s" /><circle cx="44" cy="43" r="3.4" className="f" /></>,
  digit: <text x="44" y="50" textAnchor="middle" className="t">F</text>,
  number: <text x="44" y="50" textAnchor="middle" className="t">99</text>,
  closest: <><circle cx="44" cy="39" r="4.4" className="f" /><path d="M32 27a17 17 0 0 0 0 24M56 27a17 17 0 0 1 0 24" className="s" /></>,
  perfectblock: <><path d="M34 34q10 5 20 0v13q-10 5-20 0z" className="f" /><path d="M44 18v8M44 58v-5M22 41h6M60 41h6" className="s" /></>,
};

export default function GameIcon({ mode, size = 44 }: { mode: ModeId; size?: number }) {
  return (
    <svg className="g-gi" width={size} height={(size * 64) / 88} viewBox="0 1 88 64" aria-hidden="true">
      <path d={TILE} className="tile" />
      {GLYPH[mode]}
    </svg>
  );
}
