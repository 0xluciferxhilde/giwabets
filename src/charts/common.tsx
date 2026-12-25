import React from "react";

/** Width of an element, kept up to date. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null);
  const [w, setW] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.round(el.clientWidth));
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One roof tile: the top edge sags, the bottom edge follows it. */
export const tilePath = (x: number, y: number, w: number, h: number, sag = 3) =>
  `M${x} ${y}q${w / 2} ${sag * 2} ${w} 0v${h}q${-w / 2} ${sag * 2} ${-w} 0z`;

/** A round-topped axis maximum with room above the tallest value. */
export function niceMax(v: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  for (const k of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * p >= v) return k * p;
  return 10 * p;
}

/** 5,212,331 → "5.2M" for axis labels */
export const shortNum = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n));

/** Pointer and keyboard position over a plot, in plot pixels. */
export function useProbe(step: number) {
  const [x, setX] = React.useState<number | null>(null);
  const props = {
    tabIndex: 0,
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => setX(e.clientX - e.currentTarget.getBoundingClientRect().left),
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => setX(e.clientX - e.currentTarget.getBoundingClientRect().left),
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse") setX(null); },
    onBlur: () => setX(null),
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === "Escape") { setX(null); return; }
      const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      const w = e.currentTarget.clientWidth;
      setX((v) => Math.min(w - 1, Math.max(0, (v ?? w) + d * step)));
    },
  };
  return { x, setX, props };
}

/** Hover card that stays inside the plot. */
export function ChartTip({ x, width, top = 8, children }: { x: number; width: number; top?: number; children: React.ReactNode }) {
  const right = x > width / 2;
  return (
    <div className="g-ctip" style={right ? { right: width - x + 14, top } : { left: x + 14, top }}>
      {children}
    </div>
  );
}
