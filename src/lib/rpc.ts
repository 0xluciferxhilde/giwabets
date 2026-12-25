/** rpc.ts — small JSON-RPC helper for the calls viem has no batch form for.
 *  The GIWA RPC counts every call in a batch against a per-IP limit (a burst of about
 *  50, then about 15 a second), so callers keep batches small and spaced out. */
import { RPC_URL } from "./config";

export type RpcCall = [method: string, params: unknown[]];

let nextId = 1;

/** Sends calls in one HTTP request. A call that fails on its own comes back as null. */
export async function rpcBatch(calls: RpcCall[], signal?: AbortSignal): Promise<any[]> {
  const base = nextId;
  nextId += calls.length;
  const body = calls.map(([method, params], i) => ({ jsonrpc: "2.0", id: base + i, method, params }));
  const res = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.length === 1 ? body[0] : body),
    signal,
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = await res.json();
  const list: any[] = Array.isArray(json) ? json : [json];
  const byId = new Map(list.map((r) => [r.id, r]));
  return calls.map((_, i) => byId.get(base + i)?.result ?? null);
}

/** One call. The RPC turns callers away when they go too fast, so a refusal is retried after a pause. */
export async function rpc(method: string, params: unknown[]): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const [r] = await rpcBatch([[method, params]]);
      if (r != null) return r;
    } catch (e) { if (i >= 3) throw e; }
    if (i >= 3) throw new Error(`${method} failed`);
    await sleep(500 * (i + 1));
  }
}

export const hex = (n: number) => `0x${n.toString(16)}`;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
