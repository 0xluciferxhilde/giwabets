/** roof.ts — the roof that is the scoreboard: a canvas full of giwa, the Korean roof tiles.
 *  Every tile knows its colour and turns over, a little later the further away it is, when that colour changes.
 *  Numbers are tiles that were turned. Only columns with a moving tile are drawn again. */

/** The outline of one roof tile: its top edge dips, its bottom edge follows. `d` is how deep, `r` rounds the corners. */
export function tileShape(w: number, h: number, d: number, r: number): string {
  type P = [number, number];
  const s = Math.min(w * 0.025, 6), p: P[] = [[s, 0], [w - s, 0], [w, h - d], [0, h - d]], a: P = [w / 2, 2 * d], b: P = [w / 2, h + d], t = r / w;
  const point = (x: P, c: P, y: P, k: number): P => [0, 1].map((i) => (1 - k) ** 2 * x[i] + 2 * k * (1 - k) * c[i] + k * k * y[i]) as P;
  const bend = (x: P, c: P, y: P, k: number): P => [0, 1].map((i) => (1 - k) * k * x[i] + ((1 - k) ** 2 + k * k) * c[i] + k * (1 - k) * y[i]) as P;
  const along = (x: P, y: P): P => { const l = Math.hypot(y[0] - x[0], y[1] - x[1]); return [0, 1].map((i) => x[i] + ((y[i] - x[i]) * r) / l) as P; };
  const f = (q: P) => q.map((v) => v.toFixed(2)).join(" ");
  return `M${f(point(p[0], a, p[1], t))}Q${f(bend(p[0], a, p[1], t))} ${f(point(p[0], a, p[1], 1 - t))}Q${f(p[1])} ${f(along(p[1], p[2]))}L${f(along(p[2], p[1]))}Q${f(p[2])} ${f(point(p[2], b, p[3], t))}Q${f(bend(p[2], b, p[3], t))} ${f(point(p[2], b, p[3], 1 - t))}Q${f(p[3])} ${f(along(p[3], p[0]))}L${f(along(p[0], p[3]))}Q${f(p[0])} ${f(point(p[0], a, p[1], t))}Z`;
}

/** Figures of 7 rows. Most are 5 tiles wide. */
export const FIGURES: Record<string, string> = {
  0: "01110100011001110101110011000101110", 1: "00100011000010000100001000010001110", 2: "01110100010000100010001000100011111", 3: "11111000100010000010000011000101110", 4: "00010001100101010010111110001000010",
  5: "11111100001111000001000011000101110", 6: "00110010001000011110100011000101110", 7: "11111000010001000100010000100001000", 8: "01110100011000101110100011000101110", 9: "01110100011000101111000010001001100",
  "?": "01110100010000100010001000000000100", "#": "01010010101111101010111110101001010", K: "10001100101010011000101001001010001", M: "10001110111010110101100011000110001",
  ":": "0010100", ".": "0000001", ",": "00000000000110",
};
export const figureWidth = (c: string) => (FIGURES[c]?.length ?? 0) / 7;
export const wide = (text: string) => [...text].reduce((n, c) => n + figureWidth(c) + 1, -1);

/** What the roof shows: the last numbers and a question mark, or one thing in the middle. */
export type Show =
  | { kind: "past"; past: string[] }
  | { kind: "text"; text: string; /** the same in fewer tiles, for narrow roofs; the first that fits is taken */ short?: string[]; tone: "lit" | "hot"; wave?: boolean };
/** Where the turning starts, in shares of the roof, and how many ms it takes to go one tile further. */
export type From = { x: number; y: number; slow: number } | null;

const NONE = 0, PAST = 1, LIT = 2, HOT = 3;
type Cell = { shade: number; now: number; to: number; at: number; wave: boolean };
type Word = { text: string; tone: number };
/** How long one tile takes to turn over, in ms. */
const FLIP = 230;

export class Roof {
  private ctx: CanvasRenderingContext2D;
  private cells: Cell[] = [];
  private cols = 0; private rows = 0; private w = 0; private cw = 0; private rh = 0; private th = 0;
  private shape: Path2D | null = null;
  private raf = 0; private all = true;
  private paint = { tiles: ["#000", "#000", "#000", "#000"], line: "#000", past: "#000", lit: "#000", hot: "#000" };
  private show: Show = { kind: "past", past: [] };
  private seed = 7;

  constructor(private cv: HTMLCanvasElement, private low: boolean, private calm: () => boolean) { this.ctx = cv.getContext("2d")!; }

  /** Reads the colours of the theme and draws everything again. */
  colours() {
    const css = getComputedStyle(this.cv), v = (n: string) => css.getPropertyValue(n).trim() || "#888";
    this.paint = { tiles: ["--r-1", "--r-2", "--r-3", "--r-4"].map(v), line: v("--r-line"), past: v("--r-past"), lit: v("--r-lit"), hot: v("--r-hot") };
    this.all = true; this.run();
  }

  size() {
    const w = this.cv.clientWidth;
    if (!w || w === this.w) return;
    this.w = w;
    this.cols = w > 760 ? Math.max(48, Math.round(w / 17.5)) : 27;
    this.rows = this.low ? 11 : w > 760 ? 18 : 17;
    this.cw = w / this.cols; this.rh = this.cw * 0.77; this.th = this.rh * 1.42;
    const dpr = Math.min(2, window.devicePixelRatio || 1), h = Math.ceil((this.rows - 1) * this.rh + this.th);
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.cv.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.shape = new Path2D(tileShape(this.cw - 1.4, this.th, this.th * 0.17, Math.min(4, this.cw * 0.14)));
    this.cells = Array.from({ length: this.rows * this.cols }, () => ({ shade: this.dice(4), now: 0, to: 0, at: 0, wave: false }));
    this.all = true;
    this.set(this.show, null, true);
  }

  private dice(n: number) { this.seed = (this.seed * 16807) % 2147483647; return this.seed % n; }

  /** The words for the space there is, and how big they are. */
  private words(show: Show): { list: Word[]; z: number } {
    const room = this.cols - 2, big = this.rows >= 16 ? 2 : 1;
    if (show.kind === "text") {
      const fits = (t: string, z: number) => wide(t) * z <= room;
      const text = [show.text, ...(show.short ?? [])].find((t) => fits(t, 1)) ?? show.short?.at(-1) ?? show.text;
      return { list: [{ text, tone: show.tone === "hot" ? HOT : LIT }], z: fits(text, big) ? big : 1 };
    }
    // as many of the last numbers as fit in front of the question mark, the newest next to it
    const z = this.cols >= 48 ? big : 1, list: Word[] = [];
    let used = 5 * z;
    for (let i = show.past.length - 1; i >= 0 && list.length < 4; i--) {
      const need = (wide(show.past[i]) + 3) * z;
      if (used + need > this.cols - 2 * z) break;
      used += need;
      list.unshift({ text: show.past[i], tone: PAST });
    }
    return { list: [...list, { text: "?", tone: HOT }], z };
  }

  set(show: Show, from: From = null, still = false) {
    this.show = show;
    if (!this.cells.length) return;
    const { list, z } = this.words(show), gap = 3 * z, { cols, rows } = this;
    const want = new Uint8Array(rows * cols);
    let x = Math.round((cols - (list.reduce((n, w) => n + wide(w.text) * z, 0) + gap * (list.length - 1))) / 2);
    const y0 = Math.round((rows - 7 * z) / 2);
    for (const w of list) {
      for (const c of w.text) {
        const bits = FIGURES[c] ?? "", n = figureWidth(c);
        for (let r = 0; r < 7; r++) for (let k = 0; k < n; k++) if (bits[r * n + k] === "1")
          for (let a = 0; a < z; a++) for (let b = 0; b < z; b++) {
            const X = x + k * z + b, Y = y0 + r * z + a;
            if (X >= 0 && X < cols && Y >= 0 && Y < rows) want[Y * cols + X] = w.tone;
          }
        x += (n + 1) * z;
      }
      x += gap - z;
    }
    const now = performance.now(), wave = show.kind === "text" && !!show.wave;
    this.cells.forEach((o, i) => {
      if (still || this.calm()) { if (o.now !== want[i] || o.at) this.all = true; o.now = o.to = want[i]; o.at = 0; return; }
      if (want[i] === o.to && !wave) return;
      if (o.at && now > o.at + FLIP / 2) o.now = o.to;
      o.to = want[i]; o.wave = wave;
      const c = i % cols, r = Math.floor(i / cols);
      o.at = now + (from ? Math.hypot(c - from.x * cols, (r - from.y * rows) * 0.9) * from.slow : c * 5 + r * 8) + Math.random() * 30;
    });
    this.run();
  }

  /** A small sign of life while nothing happens: the question mark turns over, and a few tiles with it. */
  breathe() {
    if (this.calm() || !this.cells.length || this.raf) return;
    const now = performance.now();
    this.cells.forEach((o, i) => { if (o.to === HOT && !o.at) o.at = now + Math.floor(i / this.cols) * 33; });
    for (let i = 0; i < 9; i++) {
      const o = this.cells[Math.floor(Math.random() * this.cells.length)];
      if (o.to === NONE && !o.at) { o.shade = Math.floor(Math.random() * 4); o.at = now + Math.random() * 900; }
    }
    this.run();
  }

  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  private run() { if (!this.raf) this.raf = requestAnimationFrame(this.frame); }

  private frame = () => {
    this.raf = 0;
    const { ctx, cells, cols, rows, cw, rh, th, shape, paint } = this;
    if (!shape) return;
    const now = performance.now(), height = (rows - 1) * rh + th + 2;
    let busy = false;
    ctx.lineWidth = 1; ctx.strokeStyle = paint.line;
    for (let c = 0; c < cols; c++) {
      let moving = this.all;
      for (let r = 0; r < rows; r++) { const o = cells[r * cols + c]; if (o.at) { busy = true; if (now >= o.at) moving = true; } }
      if (!moving) continue;
      const x = c * cw;
      ctx.clearRect(x, 0, cw, height);
      ctx.fillStyle = paint.line;
      ctx.fillRect(x, th * 0.4, cw, (rows - 1) * rh + th * 0.3);
      for (let r = rows - 1; r >= 0; r--) {
        const o = cells[r * cols + c];
        let tone = o.now, sy = 1;
        if (o.at && now >= o.at) {
          const p = (now - o.at) / (o.wave ? FLIP * 1.7 : FLIP);
          if (p >= 1) { o.now = tone = o.to; o.at = 0; o.wave = false; }
          else if (o.wave) { // to the accent, a moment there, then to its own colour
            tone = p < 0.22 ? o.now : p < 0.86 ? HOT : o.to;
            sy = Math.abs(Math.cos(Math.PI * (p < 0.22 ? p / 0.44 : p < 0.44 ? 0.5 + (p - 0.22) / 0.44 : p < 0.72 ? 1 : p < 0.86 ? (p - 0.72) / 0.28 : 0.5 + (p - 0.86) / 0.28)));
          } else {
            const e = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
            tone = e < 0.5 ? o.now : o.to; sy = Math.abs(Math.cos(Math.PI * e));
          }
        }
        sy = Math.max(0.04, sy);
        ctx.save();
        ctx.translate(x + 0.7, r * rh + th * 0.5 * (1 - sy) - (1 - sy) * 1.5);
        ctx.scale(1, sy);
        ctx.fillStyle = tone === PAST ? paint.past : tone === LIT ? paint.lit : tone === HOT ? paint.hot : paint.tiles[o.shade];
        ctx.fill(shape);
        if (sy < 0.98) { ctx.globalAlpha = (1 - sy) * 0.35; ctx.fillStyle = "#000"; ctx.fill(shape); ctx.globalAlpha = 1; }
        ctx.stroke(shape);
        ctx.restore();
      }
    }
    this.all = false;
    if (busy) this.run();
  };
}
