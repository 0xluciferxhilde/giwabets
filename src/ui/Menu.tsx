import React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";

/** A small panel that opens from its button. Escape, outside click and picking an item close it. */
export default function Menu({ label, trigger, className = "", panelClass = "", children }: {
  label: string; trigger: (open: boolean) => React.ReactNode; className?: string; panelClass?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  const close = React.useCallback(() => setOpen(false), []);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); button.current?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open, close]);
  return (
    <div className="g-menu" ref={box}>
      <button ref={button} className={className} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label} onClick={() => setOpen((o) => !o)}>
        {trigger(open)}
      </button>
      <AnimatePresence>
        {open && (
          <m.div id={id} role="dialog" aria-label={label} className={`g-menu-panel ${panelClass}`}
            initial={{ opacity: 0, scale: 0.97, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: -2 }}
            transition={{ duration: 0.15, ease: [0.2, 0.8, 0.2, 1] }}>
            {children(close)}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
