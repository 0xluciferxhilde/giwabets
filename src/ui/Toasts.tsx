import React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { X } from "lucide-react";
import Tick from "./Tick";

export type Toast = {
  id: number; tone: "win" | "info" | "warn"; title: string; body?: string;
  action?: { label: string; run: () => void }; ms?: number;
};

let list: Toast[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(t: Omit<Toast, "id">) {
  list = [...list, { ...t, id: next++ }].slice(-4);
  emit();
}
const drop = (id: number) => { list = list.filter((t) => t.id !== id); emit(); };

/** Notices that must stay visible above open dialogs, so they live in the browser's top layer. */
export default function Toasts() {
  const items = React.useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => list);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = ref.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el?.showPopover) return;
    if (!items.length) {
      const id = setTimeout(() => { try { el.hidePopover?.(); } catch { /* already hidden */ } }, 260); // after the exit animation
      return () => clearTimeout(id);
    }
    // showing it again puts it above whatever opened since
    try { if (el.matches(":popover-open")) el.hidePopover!(); el.showPopover(); } catch { /* plain fixed box */ }
  }, [items.length]);
  return (
    <div ref={ref} className="g-toasts" {...{ popover: "manual" }} role="status" aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        {items.map((t) => <Item key={t.id} t={t} />)}
      </AnimatePresence>
    </div>
  );
}

const Item = React.forwardRef<HTMLDivElement, { t: Toast }>(function Item({ t }, ref) {
  const [hold, setHold] = React.useState(false);
  React.useEffect(() => {
    if (hold) return;
    const id = setTimeout(() => drop(t.id), t.ms ?? 7000);
    return () => clearTimeout(id);
  }, [hold, t]);
  return (
    <m.div ref={ref} layout className={`g-toast ${t.tone}`} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
      {t.tone === "win" && <Tick size={42} />}<div><b>{t.title}</b>{t.body && <p>{t.body}</p>}</div>
      {t.action && <button className="g-btn sm soft" onClick={() => { t.action!.run(); drop(t.id); }}>{t.action.label}</button>}
      <button className="g-icon sm" onClick={() => drop(t.id)} aria-label="Dismiss"><X size={15} /></button>
    </m.div>
  );
});
