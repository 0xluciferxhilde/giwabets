import React from "react";
import { X } from "lucide-react";

const Close = React.createContext<() => void>(() => {});
/** Closes the dialog this component sits in, with its exit animation. */
export const useClose = () => React.useContext(Close);

const OUT_MS = 170;

/** Stops the page behind from scrolling while any dialog is open. */
export function useScrollLock() {
  React.useEffect(() => {
    const root = document.documentElement;
    root.dataset.dialogs = String(Number(root.dataset.dialogs ?? 0) + 1);
    return () => {
      const left = Number(root.dataset.dialogs ?? 1) - 1;
      if (left > 0) root.dataset.dialogs = String(left); else delete root.dataset.dialogs;
    };
  }, []);
}

/** Native modal: focus stays inside, Escape and backdrop close it. On phones it is a
 *  bottom sheet that can be dragged down; on larger screens a panel or a side drawer. */
export default function Dialog({ title, onClose, size = "md", drawer = false, bare = false, children }: {
  title: string; onClose: () => void; size?: "sm" | "md" | "lg"; drawer?: boolean;
  /** no title bar; the content brings its own heading */
  bare?: boolean; children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [out, setOut] = React.useState(false);
  const done = React.useRef(onClose);
  done.current = onClose;

  React.useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  useScrollLock();

  const close = React.useCallback(() => {
    setOut(true);
    setTimeout(() => done.current(), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : OUT_MS);
  }, []);

  // drag the sheet down by its top edge to dismiss it
  const drag = React.useRef<{ y: number; t: number } | null>(null);
  const move = (dy: number) => { if (ref.current) ref.current.style.setProperty("--drag", `${Math.max(0, dy)}px`); };
  const grip = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" || !window.matchMedia("(max-width: 720px)").matches || (e.target as HTMLElement).closest("button,a,input")) return;
      drag.current = { y: e.clientY, t: Date.now() };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      ref.current?.classList.add("dragging");
    },
    onPointerMove: (e: React.PointerEvent) => { if (drag.current) move(e.clientY - drag.current.y); },
    onPointerUp: (e: React.PointerEvent) => {
      if (!drag.current) return;
      const dy = e.clientY - drag.current.y;
      const speed = dy / Math.max(1, Date.now() - drag.current.t);
      drag.current = null;
      ref.current?.classList.remove("dragging");
      if (dy > 110 || (dy > 24 && speed > 0.5)) close(); else move(0);
    },
    onPointerCancel: () => { drag.current = null; ref.current?.classList.remove("dragging"); move(0); },
  };

  return (
    <dialog
      ref={ref} className={`g-dialog ${size}${drawer ? " drawer" : ""}${out ? " out" : ""}`} aria-label={title}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === ref.current) close(); }}
    >
      <Close.Provider value={close}>
        <div className="g-dialog-in">
          <div className={`g-dialog-head${bare ? " bare" : ""}`} {...grip}>
            <i className="g-grip" aria-hidden="true" />
            {!bare && <h2>{title}</h2>}
            <button className="g-icon" onClick={close} aria-label="Close"><X size={18} /></button>
          </div>
          <div className="g-dialog-body">{children}</div>
        </div>
      </Close.Provider>
    </dialog>
  );
}
