// Server-Timing for the pages and server functions: how long the response took, how much of it was
// reading published files, and whether this isolate had just started (a cold start has nothing in
// memory yet). The browser shows it in devtools, and the real-user beacon (features/perf) reads
// the cold mark, so slow first bytes can be told apart from slow reads.
// https://www.w3.org/TR/server-timing/
import { AsyncLocalStorage } from "node:async_hooks";

interface Trace {
  reads: number;
  bytes: number;
  /** Reads that waited on R2 at once count once: the time any read was in flight. */
  busy: number;
  inflight: number;
  since: number;
  /** Published files answered from the isolate's memory. */
  kept: number;
}

const store = new AsyncLocalStorage<Trace>();
let started = false;

/** Time one published-file read (R2, or the dev server). */
export async function timedRead<T extends { size?: number } | null | undefined>(
  f: () => Promise<T>,
): Promise<T> {
  const t = store.getStore();
  if (!t) return f();
  const now = performance.now();
  if (t.inflight++ === 0) t.since = now;
  try {
    const v = await f();
    t.reads++;
    t.bytes += v?.size ?? 0;
    return v;
  } finally {
    if (--t.inflight === 0) t.busy += performance.now() - t.since;
  }
}

/** A published file found in the isolate's memory. */
export function keptHit() {
  const t = store.getStore();
  if (t) t.kept++;
}

/** Run a request with a trace, and put Server-Timing on its response. */
export async function withTiming(
  f: () => Promise<Response> | Response,
): Promise<Response> {
  const cold = !started;
  started = true;
  const t: Trace = {
    reads: 0,
    bytes: 0,
    busy: 0,
    inflight: 0,
    since: 0,
    kept: 0,
  };
  const t0 = performance.now();
  const res = await store.run(t, async () => f());
  const app = performance.now() - t0;
  const kb = Math.round(t.bytes / 1024);
  const timing = [
    `app;dur=${app.toFixed(1)}`,
    `pub;dur=${t.busy.toFixed(1)};desc="${t.reads} reads, ${kb} KB, ${t.kept} kept"`,
    `isolate;desc=${cold ? "cold" : "warm"}`,
  ].join(", ");
  try {
    res.headers.append("server-timing", timing);
    return res;
  } catch {
    // Immutable headers (a fetched response): copy them.
    const out = new Response(res.body, res);
    out.headers.append("server-timing", timing);
    return out;
  }
}
