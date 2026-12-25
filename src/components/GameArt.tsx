import React from "react";
import { FIGURES, tileShape, wide } from "../lib/roof";
import { calm } from "../charts/common";
import { useTheme } from "../lib/theme";
import type { ModeId } from "../lib/modes";

/* Every game as a picture of 13 by 9 roof tiles that acts out what the game is about. */
export type Art = ModeId | "pvp";
type Grid = number[][];
const blank = (): Grid => Array.from({ length: 9 }, () => Array<number>(13).fill(0));
const box = (g: Grid, x: number, y: number, w: number, h: number, v: number) => { for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (g[r]?.[c] !== undefined) g[r][c] = v; };
const text = (t: string): Grid => { const g = blank(); let x = Math.floor((13 - wide(t)) / 2); for (const c of t) { for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) if (FIGURES[c][r * 5 + k] === "1") g[r + 1][x + k] = 2; x += 6; } return g; };
const arrow = (g: Grid, x: number, y: number, up: boolean, v: number) => { for (let r = 0; r < 7; r++) { const w = r < 3 ? r : 0; box(g, x - w, up ? y + r : y + 6 - r, 2 * w + 1, 1, v); } };
const slow = (p: number) => 1 - (1 - p) ** 3;
const hop = (p: number, h: number) => Math.round(Math.sin(Math.min(1, Math.max(0, p)) * Math.PI) * h);
const CIRCLE = [[4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [3, 2], [9, 2], [3, 3], [9, 3], [3, 4], [9, 4], [3, 5], [9, 5], [3, 6], [9, 6], [4, 7], [5, 7], [6, 7], [7, 7], [8, 7]];
const RING = [[6, 1], [7, 1], [8, 1], [9, 2], [10, 3], [10, 4], [10, 5], [9, 6], [8, 7], [7, 7], [6, 7], [5, 7], [4, 7], [3, 6], [2, 5], [2, 4], [2, 3], [3, 2], [4, 1], [5, 1]];

/** p runs from 0 to 1. At 1 the picture is at rest. */
const DRAW: Record<Art, (p: number) => Grid> = {
  coinflip: (p) => { const g = blank(), left = p >= 1 || Math.floor(p * 7) % 2 === 1; box(g, 1, 2, 5, 5, left ? 2 : 1); box(g, 7, 2, 5, 5, left ? 1 : 2); return g; },
  hilo: (p) => { const g = blank(); arrow(g, 3, 1 + hop(p * 2, 2), false, p < 0.5 ? 2 : 1); arrow(g, 9, 1 - hop(p * 2 - 1, 2), true, p < 0.5 ? 1 : 2); return g; },
  txou: (p) => { const g = blank(); [3, 5, 3, 7].forEach((h, i) => { const n = p >= 1 ? h : i === 3 ? Math.max(1, Math.round(h * slow(p))) : Math.max(1, Math.round(h * (0.55 + 0.45 * Math.abs(Math.cos(p * 7 + i))))); box(g, 1 + i * 3, 8 - n, 2, n, i === 3 ? 2 : 1); }); return g; },
  gasou: (p) => { const g = blank(); box(g, 0, 7, 13, 1, 1); box(g, 9, 5 - (p > 0.56 && p < 0.95 ? hop((p - 0.56) / 0.39, 3) : 0), 2, 2, 1); box(g, 2, Math.round(-5 + 7 * Math.min(1, (p * 1.8) ** 2)), 5, 5, 2); return g; },
  closest: (p) => { const g = blank(), q = slow(Math.min(1, p / 0.75)); for (const [x, y] of CIRCLE) g[y][x] = p > 0.75 && p < 1 ? 2 : 1; if (p > 0.7) for (const [x, y] of [[5, 4], [7, 4], [6, 3], [6, 5]]) g[y][x] = 2; g[Math.round(8 - 4 * q)][Math.round(11 - 5 * q)] = 2; return g; },
  digit: (p) => text(p > 0.82 ? "7" : String(Math.floor(p * 26) % 10)),
  perfectblock: (p) => { const g = blank(), hit = p > 0.85 ? 5 : Math.floor(p * 22) % 9; for (let i = 0; i < 9; i++) box(g, 2 + (i % 3) * 3, 1 + Math.floor(i / 3) * 3 - (i > 5 ? 1 : 0), 2, 2, i === hit ? 2 : 1); return g; },
  number: (p) => text(`${p > 0.6 ? 9 : Math.floor(p * 29) % 10}${p > 0.88 ? 1 : Math.floor(p * 41) % 10}`),
  pvp: (p) => { const g = blank(), at = Math.round(p * 20); RING.forEach(([x, y], i) => { g[y][x] = (i - at + 40) % 20 < 4 ? 2 : 1; }); return g; },
};

function draw(cv: HTMLCanvasElement, art: Art, p: number) {
  const w = cv.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!w) return;
  const a = w / 13, h = a * 0.8, t = h * 1.3, H = Math.ceil(8 * h + t);
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr); cv.style.height = `${H}px`; }
  const x = cv.getContext("2d")!, g = DRAW[art](p), shape = new Path2D(tileShape(a - 1.2, t, t * 0.15, 2));
  const css = getComputedStyle(cv), v = (n: string) => css.getPropertyValue(n);
  const base = [v("--c-1"), v("--c-2"), v("--c-3")], dim = v("--c-dim"), lit = v("--c-lit");
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, w, H);
  for (let r = 8; r >= 0; r--) for (let k = 0; k < 13; k++) {
    x.setTransform(dpr, 0, 0, dpr, (k * a + 0.6) * dpr, r * h * dpr);
    x.fillStyle = g[r][k] === 2 ? lit : g[r][k] === 1 ? dim : base[(r * 31 + k * 17 + ((r * k) % 5)) % 3];
    x.fill(shape);
  }
}

/** `turn` starts the picture once each time it changes. */
export default function GameArt({ art, turn = 0 }: { art: Art; turn?: number }) {
  const cv = React.useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  React.useLayoutEffect(() => {
    const el = cv.current!, still = () => draw(el, art, 1);
    still();
    const ro = new ResizeObserver(still);
    ro.observe(el);
    return () => ro.disconnect();
  }, [art, theme]);
  React.useEffect(() => {
    if (!turn || calm()) return;
    const from = performance.now();
    let id = 0;
    const step = () => { const p = Math.min(1, (performance.now() - from) / 1700); if (cv.current) draw(cv.current, art, p); if (p < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); if (cv.current) draw(cv.current, art, 1); };
  }, [turn, art]);
  return <canvas ref={cv} className="g-art" aria-hidden="true" />;
}
