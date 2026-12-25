/** router.tsx — a small history router. Real links, so new tabs and back work as usual. */
import React from "react";
import { flushSync } from "react-dom";

export type Page = "home" | "rounds" | "market" | "portfolio" | "activity" | "leaderboard" | "mint" | "docs" | "pvp" | "about" | "missing";
export type Route = { page: Page; slug: string; query: URLSearchParams; hash: string; path: string };

function parse(): Route {
  const { pathname, search, hash } = window.location;
  const seg = pathname.split("/").filter(Boolean);
  const first = seg[0] ?? "";
  const base = { slug: seg[1] ?? "", query: new URLSearchParams(search), hash, path: pathname + search + hash };
  const page: Page =
    first === "" ? "home"
    : first === "markets" || first.startsWith("bettingzone") ? "home" // where these pages were until December 2026
    : first === "market" ? (seg[1] ? "market" : "home")
    : first === "rounds" || first === "portfolio" || first === "activity" || first === "leaderboard" || first === "mint" || first === "docs" || first === "pvp" || first === "about" ? first
    : "missing";
  return { ...base, page };
}

let route = parse();
const listeners = new Set<() => void>();
const spots = new Map<string, number>();
let key = String(Math.random());

if (typeof window !== "undefined") {
  window.history.scrollRestoration = "manual";
  key = window.history.state?.k ?? key;
  window.history.replaceState({ ...window.history.state, k: key }, "");
  window.addEventListener("popstate", () => {
    spots.set(key, window.scrollY);
    key = window.history.state?.k ?? String(Math.random());
    const y = spots.get(key) ?? 0;
    change(() => window.scrollTo(0, y));
  });
}

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Swaps the page inside a view transition where the browser has them, plainly where it doesn't. */
function change(after: () => void) {
  const from = route;
  const to = parse();
  const apply = () => {
    flushSync(() => { route = to; listeners.forEach((l) => l()); });
    after();
  };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  const same = from.page === to.page && from.slug === to.slug;
  if (same || !doc.startViewTransition || calm() || document.visibilityState !== "visible" || document.querySelector("dialog[open]")) { apply(); return; }
  // a window that is resized halfway cancels the transition; the page has changed all the same
  const t = doc.startViewTransition(apply);
  t.ready.catch(() => {});
  t.finished.catch(() => {});
}

export function navigate(to: string, { replace = false }: { replace?: boolean } = {}) {
  const url = new URL(to, window.location.origin);
  const next = url.pathname + url.search + url.hash;
  const now = window.location.pathname + window.location.search + window.location.hash;
  if (replace) {
    window.history.replaceState({ k: key }, "", next);
    route = parse();
    listeners.forEach((l) => l());
    return;
  }
  spots.set(key, window.scrollY);
  if (next !== now) { key = String(Math.random()); window.history.pushState({ k: key }, "", next); }
  change(() => {
    const el = url.hash ? document.getElementById(url.hash.slice(1)) : null;
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
  });
}

export const useRoute = () => React.useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => route);

/** An anchor that changes page without a reload. Modified clicks keep their browser meaning. */
export function Link({ to, onClick, ...rest }: { to: string } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <a {...rest} href={to} onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(to);
    }} />
  );
}
