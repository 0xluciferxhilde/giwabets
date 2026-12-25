import React from "react";
import { Roof as Board, tileShape, type From, type Show } from "../lib/roof";
import { useTheme } from "../lib/theme";
import { calm, useWidth } from "../charts/common";

/** The scoreboard at the top of a page. `label` says the same in words. */
export default function Roof({ show, label, from = null, low = false }: { show: Show; label: string; from?: From; low?: boolean }) {
  const cv = React.useRef<HTMLCanvasElement>(null);
  const board = React.useRef<Board | null>(null);
  const { theme } = useTheme();
  const start = React.useRef(from);
  start.current = from;

  React.useLayoutEffect(() => {
    const el = cv.current!, b = new Board(el, low, calm);
    board.current = b;
    b.colours(); b.size();
    const ro = new ResizeObserver(() => b.size());
    ro.observe(el);
    let seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    io.observe(el);
    const id = setInterval(() => { if (seen && !document.hidden) b.breathe(); }, 2600);
    return () => { ro.disconnect(); io.disconnect(); clearInterval(id); b.stop(); board.current = null; };
  }, [low]);
  React.useEffect(() => { board.current?.colours(); }, [theme]);
  const key = JSON.stringify(show);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { board.current?.set(show, start.current); }, [key]);

  return <canvas ref={cv} className={`g-roof${low ? " low" : ""}`} role="img" aria-label={label} />;
}

/** A number of coins for a roof that is too narrow for all of it: "9999", or "12.3K". */
export const narrow = (n: number) => [String(Math.floor(n)), `${Math.floor(n / 100) / 10}K`, `${Math.floor(n / 1000)}K`];

/** The shape behind a big button: one roof tile, whatever its size. */
export function TileShape({ height, depth = 0.13, round = 15 }: { height: number; depth?: number; round?: number }) {
  const [ref, width] = useWidth<HTMLSpanElement>();
  return (
    <span className="g-tile-bg" ref={ref} aria-hidden="true">
      {width > 0 && <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}><path d={tileShape(width, height, height * depth, round)} /></svg>}
    </span>
  );
}

/** The same for small ones, which all look alike. */
const SMALL = tileShape(44, 36, 4.4, 5);
export const SmallTile = () => <svg className="g-tile-bg" viewBox="0 0 44 36" preserveAspectRatio="none" aria-hidden="true"><path d={SMALL} /></svg>;
