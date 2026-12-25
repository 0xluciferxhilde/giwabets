import React from "react";
import * as m from "framer-motion/m";

export type TabItem<T extends string> = { id: T; label: string; count?: number };

/** Tabs with a marker that slides to the active one. `line` underlines, `pill` fills. */
export default function Tabs<T extends string>({ items, value, onChange, label, kind = "line", className = "" }: {
  items: TabItem<T>[]; value: T; onChange: (id: T) => void; label: string; kind?: "line" | "pill"; className?: string;
}) {
  const id = React.useId();
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const onKeyDown = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = items[(items.findIndex((i) => i.id === value) + d + items.length) % items.length];
    onChange(next.id);
    refs.current[next.id]?.focus();
  };
  return (
    <div className={`g-tabs ${kind} ${className}`} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button key={it.id} ref={(el) => { refs.current[it.id] = el; }} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(it.id)}>
            {on && <m.i layoutId={id} className="g-tabs-ink" transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }} />}
            <span>{it.label}{it.count != null && <em>{it.count}</em>}</span>
          </button>
        );
      })}
    </div>
  );
}
