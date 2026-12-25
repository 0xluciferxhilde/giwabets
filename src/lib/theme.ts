/** theme.ts — dark by default, light on request; the choice survives reloads.
 *  One shared store, so every reader (toggle, wallet dialog) changes together.
 *  index.html applies a saved "light" choice before first paint (no flash). */
import React from "react";

export type Theme = "dark" | "light";

const KEY = "giwabets-theme";
const listeners = new Set<() => void>();

let current: Theme = "dark";
try {
  if (localStorage.getItem(KEY) === "light") current = "light";
} catch { /* storage blocked (private mode) */ }

/** Phone browsers colour their own bars from this tag. */
function paintBrowser() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", current === "dark" ? "#121618" : "#eceff0");
}
paintBrowser();

function swap() {
  current = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", current);
  paintBrowser();
  try { localStorage.setItem(KEY, current); } catch { /* theme still applies for this visit */ }
  listeners.forEach((l) => l());
}

/** Both themes cross-fade where the browser can do it; otherwise the change is instant. */
function toggle() {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.querySelector("dialog[open]")) { swap(); return; }
  const root = document.documentElement;
  root.dataset.vt = "theme";
  const t = doc.startViewTransition(swap);
  t.ready.catch(() => {});
  t.finished.catch(() => {}).finally(() => { delete root.dataset.vt; });
}

export function useTheme() {
  const theme = React.useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => current,
  );
  return { theme, toggle };
}
