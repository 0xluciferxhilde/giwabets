import React from "react";

/** One tooltip for the whole app. Any element with data-tip="…" gets it on hover or focus. */
export default function Tips() {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const tip = ref.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!tip) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let owner: Element | null = null;
    let lastHide = 0;
    const hide = () => {
      clearTimeout(timer);
      if (owner) lastHide = Date.now();
      owner = null;
      tip.classList.remove("on");
    };
    const place = (el: Element) => {
      tip.textContent = el.getAttribute("data-tip");
      try { tip.hidePopover?.(); } catch { /* not open */ }
      try { tip.showPopover?.(); } catch { /* unsupported: fixed box still works */ }
      const r = el.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      const above = r.top - t.height - 8 > 8;
      tip.style.left = `${Math.min(innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2))}px`;
      tip.style.top = `${above ? r.top - t.height - 8 : r.bottom + 8}px`;
      tip.classList.add("on");
    };
    const over = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.("[data-tip]") ?? null;
      if (el === owner) return;
      hide();
      if (!el || !el.getAttribute("data-tip")) return;
      if (e.type === "pointerover" && (e as PointerEvent).pointerType !== "mouse") return;
      if (e.type === "focusin" && !el.matches(":focus-visible")) return;
      owner = el;
      timer = setTimeout(() => owner === el && place(el), Date.now() - lastHide < 300 ? 0 : 320);
    };
    const events = ["pointerdown", "scroll", "keydown", "focusout"] as const;
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", over);
    events.forEach((ev) => document.addEventListener(ev, hide, true));
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", over);
      events.forEach((ev) => document.removeEventListener(ev, hide, true));
      clearTimeout(timer);
    };
  }, []);
  return <div ref={ref} className="g-tip" role="tooltip" {...{ popover: "manual" }} />;
}
