import React from "react";
import * as m from "framer-motion/m";
import { TILES, TILE_NUMBERS, eth } from "../../lib/pvp";
import { sounds } from "../../lib/sounds";

/* The ring is a round roof seen from above: 30 giwa, each with its end tile at the rim. The end tile carries the
 * number, the body fills with the ETH that is on it. */
const C = 300, RIM = 293, CAP = 236, INNER = 172, STEP = 360 / TILES;
const rad = (deg: number) => (deg * Math.PI) / 180;
const mid = (tile: number) => -90 + (tile - 1) * STEP;
const at = (r: number, a: number) => `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;

/** A piece of the ring from radius r0 to r1, with straight gaps and rounded corners: a roof tile. */
function piece(tile: number, r0: number, r1: number, gap = 4.4, round = 6): string {
  const a = rad(mid(tile)), half = rad(STEP / 2), k = Math.min(round, Math.max(0.01, (r1 - r0) / 2));
  const L = (r: number) => a - half + Math.asin(gap / 2 / r), R = (r: number) => a + half - Math.asin(gap / 2 / r);
  return `M${at(r0 + k, L(r0 + k))}L${at(r1 - k, L(r1 - k))}Q${at(r1, L(r1))} ${at(r1, L(r1) + k / r1)}A${r1} ${r1} 0 0 1 ${at(r1, R(r1) - k / r1)}Q${at(r1, R(r1))} ${at(r1 - k, R(r1 - k))}`
    + `L${at(r0 + k, R(r0 + k))}Q${at(r0, R(r0))} ${at(r0, R(r0) - k / r0)}A${r0} ${r0} 0 0 0 ${at(r0, L(r0) + k / r0)}Q${at(r0, L(r0))} ${at(r0 + k, L(r0 + k))}Z`;
}
const CAPS = TILE_NUMBERS.map((t) => piece(t, CAP, RIM, 4.4, 9)), BODIES = TILE_NUMBERS.map((t) => piece(t, INNER, CAP - 4)), HITS = TILE_NUMBERS.map((t) => piece(t, INNER, RIM, 0.5, 1));
const DEPTH = CAP - 4 - INNER;

export type Draw = { id: number; /** null while the number isn't known */ tile: number | null; landed: boolean };

/** The 30 tiles. `onTile` is everything on them and `mine` this wallet's part, both in gwei. While `draw` is set, a light
 *  runs around the ring and comes to rest on the tile that was drawn. */
export default function Ring({ onTile, mine, picked, onPick, disabled, draw, onLand, children }: {
  onTile: number[]; mine: number[]; picked: number[]; onPick: (tiles: number[]) => void; disabled: boolean;
  draw: Draw | null; onLand: () => void; children: React.ReactNode;
}) {
  const svg = React.useRef<SVGSVGElement>(null);
  const most = Math.max(1, ...onTile);
  const landed = draw?.landed ? draw.tile : null;
  const calm = React.useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  useLight(svg, draw, onLand, calm);

  /* ---- picking: click, drag with the mouse, or arrow keys and space */
  const [focus, setFocus] = React.useState(1);
  const chosen = React.useMemo(() => new Set(picked), [picked]);
  const now = React.useRef(chosen);
  now.current = chosen;
  const paint = React.useRef<boolean | null>(null);
  const put = (tile: number, on: boolean) => {
    if (disabled || now.current.has(tile) === on) return;
    const next = new Set(now.current);
    if (on) next.add(tile); else next.delete(tile);
    now.current = next;
    sounds.pick();
    onPick([...next].sort((a, b) => a - b));
  };
  React.useEffect(() => {
    const stop = () => { paint.current = null; };
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, []);
  const go = (tile: number) => {
    const next = ((tile - 1 + TILES) % TILES) + 1;
    setFocus(next);
    svg.current?.querySelector<SVGGElement>(`[data-tile="${next}"]`)?.focus();
  };
  const keys = (e: React.KeyboardEvent, tile: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) go(tile + step);
    else if (e.key === "Home") go(1);
    else if (e.key === "End") go(TILES);
    else if (e.key === " " || e.key === "Enter") put(tile, !now.current.has(tile));
    else return;
    e.preventDefault();
  };

  return (
    <div className="g-pvp-ring">
      <svg ref={svg} viewBox="0 0 600 600" className={draw ? (landed ? "landed" : "running") : disabled ? "off" : ""} role="group" aria-label="Tiles 1 to 30. Arrow keys move, space picks">
        {TILE_NUMBERS.map((tile, i) => {
          const all = onTile[i], own = Math.min(all, mine[i]), rest = all - own;
          // the fullest tile is filled to the end. By the square root, so that 0.01 ETH still shows next to 1 ETH
          const full = all ? Math.max(own && rest ? 18 : 8, DEPTH * Math.sqrt(all / most)) : 0, gap = own && rest ? 2 : 0;
          const a = own ? (rest ? Math.max(7, Math.min(full - gap - 7, ((full - gap) * own) / all)) : full) : 0, b = full - gap - a;
          const top = CAP - 4, split = top - a - gap, on = chosen.has(tile), won = landed === tile;
          const says = all ? `${eth(all)} ETH on it${own ? (rest ? `, ${eth(own)} of it yours` : ", all yours") : ""}` : "nothing on it yet";
          const x = C + 264 * Math.cos(rad(mid(tile))), y = C + 264 * Math.sin(rad(mid(tile)));
          return (
            <g key={tile} data-tile={tile} className={`t${on ? " on" : ""}${own ? " mine" : ""}${won ? (all ? " won" : " empty") : ""}`} role="checkbox" aria-checked={on} aria-disabled={disabled || undefined} aria-label={`Tile ${tile}, ${says}`} data-tip={`Tile ${tile}: ${says}`}
              tabIndex={focus === tile ? 0 : -1} style={{ "--x": `${(9 * Math.cos(rad(mid(tile)))).toFixed(1)}px`, "--y": `${(9 * Math.sin(rad(mid(tile)))).toFixed(1)}px` } as React.CSSProperties}
              onKeyDown={(e) => keys(e, tile)} onFocus={() => setFocus(tile)}
              onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button === 0) { paint.current = !now.current.has(tile); put(tile, paint.current); } }}
              onPointerEnter={(e) => { if (e.pointerType === "mouse" && paint.current != null) put(tile, paint.current); }}
              onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType !== "mouse") put(tile, !now.current.has(tile)); }}>
              <path className="body" d={BODIES[i]} />
              {rest > 0 && <m.path className="warm" initial={{ d: piece(tile, split - 0.5, split, 4.4) }} animate={{ d: piece(tile, split - b, split) }} transition={{ duration: calm ? 0 : 0.5 }} />}
              {own > 0 && <m.path className="cool" initial={{ d: piece(tile, top - 0.5, top) }} animate={{ d: piece(tile, top - a, top) }} transition={{ duration: calm ? 0 : 0.5 }} />}
              <path className="cap" d={CAPS[i]} />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central">{tile}</text>
              <path className="hit" d={HITS[i]} />
            </g>
          );
        })}
      </svg>
      <div className="mid">{children}</div>
    </div>
  );
}

const CRUISE = 17; // tiles a second

/** The light that runs around the ring. It touches the page directly: 60 renders a second would be a waste. */
function useLight(svg: React.RefObject<SVGSVGElement | null>, draw: Draw | null, onLand: () => void, calm: boolean) {
  const land = React.useRef(onLand);
  land.current = onLand;
  const tile = React.useRef<number | null>(null);
  tile.current = draw?.tile ?? null;
  const id = draw?.id ?? null, over = !!draw?.landed;
  React.useEffect(() => {
    if (id == null || over) return;
    const tiles = [...(svg.current?.querySelectorAll<SVGGElement>("[data-tile]") ?? [])];
    const light = (head: number, tail = 4) => tiles.forEach((el, i) => { const k = (((head - i) % TILES) + TILES) % TILES; if (k < tail) el.dataset.light = String(k); else delete el.dataset.light; });
    const dark = () => tiles.forEach((el) => { delete el.dataset.light; });
    let frame = 0, last = -1, from = performance.now(), end: { at: number; pos: number; way: number; time: number } | null = null;
    // a result that is there from the start, or a reader who doesn't want motion: no run, just the result
    if (calm) {
      const timer = setInterval(() => { if (tile.current != null) { clearInterval(timer); land.current(); } }, 120);
      return () => clearInterval(timer);
    }
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const sec = (now - from) / 1000;
      let pos = sec < 1 ? (CRUISE * sec * sec) / 2 : CRUISE * (sec - 0.5), speed = Math.min(1, sec); // gathers speed for a second
      if (!end && tile.current != null && sec > 1.4) {
        // the way that is left at this speed, stretched so that it ends on the tile
        const goal = tile.current - 1, way = (((goal - pos) % TILES) + TILES) % TILES;
        const far = way < 16 ? way + TILES : way;
        end = { at: now, pos, way: far, time: Math.min(5, (3 * far) / CRUISE) };
      }
      if (end) {
        const p = Math.min(1, (now - end.at) / 1000 / end.time);
        pos = end.pos + end.way * (1 - (1 - p) ** 3);
        speed = (1 - p) ** 2;
        if (p >= 1) { cancelAnimationFrame(frame); dark(); land.current(); return; }
      }
      const head = Math.floor(pos + (end ? 0.02 : 0)); // the light sits on a tile until it reaches the next one
      if (head !== last) { last = head; light(head); sounds.step(speed); }
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); dark(); };
  }, [id, over, calm, svg]);
}
