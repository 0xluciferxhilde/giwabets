/** read.ts — contract reads, as many as needed in one eth_call. */
import { decodeFunctionResult, encodeFunctionData, multicall3Abi, type Abi } from "viem";
import { rpc } from "./rpc";

export const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;
export const ETH_ABI = [{ type: "function", name: "getEthBalance", stateMutability: "view", inputs: [{ name: "addr", type: "address" }], outputs: [{ type: "uint256" }] }] as const;

export type Read = { to: `0x${string}`; abi: Abi; fn: string; args?: unknown[] };

/** A read that failed comes back as null. Throws only when the network doesn't answer at all. */
export async function readMany(reads: Read[]): Promise<Array<any | null>> {
  if (reads.length === 0) return [];
  const calls = reads.map((r) => ({ target: r.to, allowFailure: true, callData: encodeFunctionData({ abi: r.abi, functionName: r.fn, args: r.args ?? [] }) }));
  const out = await rpc("eth_call", [{ to: MULTICALL, data: encodeFunctionData({ abi: multicall3Abi, functionName: "aggregate3", args: [calls] }) }, "latest"]);
  return decodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", data: out }).map((x, i) => {
    if (!x.success || x.returnData === "0x") return null;
    try { return decodeFunctionResult({ abi: reads[i].abi, functionName: reads[i].fn, data: x.returnData }); } catch { return null; }
  });
}

/** Runs `load` now and every `ms` while somebody listens and the tab is visible. The base of every live number. */
export function poller(load: () => Promise<void>, ms: number) {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let busy = false;
  let again = false;
  const run = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try { await load(); } finally {
      busy = false;
      if (again) { again = false; void run(); }
    }
  };
  const start = () => { if (!timer && document.visibilityState !== "hidden") { void run(); timer = setInterval(() => void run(), ms); } };
  const stop = () => { if (timer) { clearInterval(timer); timer = undefined; } };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => { if (listeners.size) { if (document.visibilityState === "hidden") stop(); else start(); } });
  }
  return {
    subscribe(cb: () => void) {
      listeners.add(cb);
      start();
      return () => { listeners.delete(cb); if (listeners.size === 0) stop(); };
    },
    tell: () => listeners.forEach((l) => l()),
    /** Read again now, e.g. right after a bet. */
    refresh: () => { if (listeners.size) void run(); },
  };
}
