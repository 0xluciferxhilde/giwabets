/** sounds.ts — PvP's short sounds, made in the browser. They can be switched off, and the choice is remembered. */
import React from "react";

const KEY = "giwabets-pvp-sound";
let on = true;
try { on = localStorage.getItem(KEY) !== "off"; } catch { /* storage blocked: sounds stay on for this visit */ }
const listeners = new Set<() => void>();
export const useSound = () => React.useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => on);
export function setSound(next: boolean) {
  on = next;
  try { localStorage.setItem(KEY, next ? "on" : "off"); } catch { /* not remembered then */ }
  listeners.forEach((l) => l());
  if (next) { wake(); sounds.pick(); }
}

let ctx: AudioContext | null = null;
/** Browsers only allow sound after a click or a key, so the page calls this from one. */
export function wake() {
  if (!on || typeof AudioContext === "undefined") return;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
}

/** One note: frequency, start and length in seconds, loudness. In a tab nobody looks at, only what `calls` for attention plays. */
function note(freq: number, at: number, length: number, gain: number, type: OscillatorType = "sine", to = freq, calls = false) {
  if (!on || !ctx || ctx.state !== "running" || (!calls && document.visibilityState === "hidden")) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + length + 0.02);
}

/** Wood on clay: everything here sounds like a small tile being tapped. */
export const sounds = {
  pick: () => note(920, 0, 0.05, 0.035, "triangle", 700),
  placed: () => { note(520, 0, 0.12, 0.05, "triangle"); note(780, 0.09, 0.2, 0.05, "triangle"); },
  start: (calls = false) => [392, 523, 659].forEach((f, i) => note(f, i * 0.12, i === 2 ? 0.26 : 0.14, 0.05, "triangle", f, calls)),
  /** the light passes a tile; slower steps sound lower */
  step: (speed: number) => note(420 + Math.min(1, speed) * 380, 0, 0.035, 0.022, "triangle"),
  land: () => { note(196, 0, 0.3, 0.09, "triangle", 130); note(784, 0.02, 0.4, 0.03); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, 0.1 + i * 0.1, 0.32, 0.05, "triangle")),
  box: () => [659, 880, 1175].forEach((f, i) => note(f, i * 0.08, 0.3, 0.045, "triangle")),
};
