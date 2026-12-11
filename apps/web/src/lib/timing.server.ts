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
  /** Published files answered from this data center's cache (lib/pub.server). */
  edge: number;
  /** Each read's file, size and time, to name the heaviest; and when it started, for a trace. */
  each: [string, number, number, number][];
  t0: number;
}

const store = new AsyncLocalStorage<Trace>();
let started = false;

/** Time one published-file read (R2, or the dev server). */
export async function timedRead<T extends { size?: number } | null | undefined>(f: () => Promise<T>, path = ""): Promise<T> {
  const t = store.getStore();
  if (!t) return f();
  const now = performance.now();
  if (t.inflight++ === 0) t.since = now;
  try {
    const v = await f();
    t.reads++;
    t.bytes += v?.size ?? 0;
    t.each.push([path, v?.size ?? 0, performance.now() - now, now - t.t0]);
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

/** A published file found in this data center's cache. */
export function edgeHit() {
  const t = store.getStore();
  if (t) t.edge++;
}

/**
 * Run a request with a trace, and put Server-Timing on its response. `trace` (our own benchmark's
 * requests only) adds one `read` entry a file: when it started and how long it took, in ms.
 */
export async function withTiming(f: () => Promise<Response> | Response, trace = false): Promise<Response> {
  const cold = !started;
  started = true;
  const t0 = performance.now();
  const t: Trace = { reads: 0, bytes: 0, busy: 0, inflight: 0, since: 0, kept: 0, edge: 0, each: [], t0 };
  const res = await store.run(t, async () => f());
  const app = performance.now() - t0;
  const kb = Math.round(t.bytes / 1024);
  const timing = [
    `app;dur=${app.toFixed(1)}`,
    `pub;dur=${t.busy.toFixed(1)};desc="${t.reads} reads, ${kb} KB, ${t.kept} kept, ${t.edge} edge"`,
    `isolate;desc=${cold ? "cold" : "warm"}`,
    ...heaviest(t.each),
    ...(trace ? t.each.map(([p, b, ms, at]) => `read;dur=${ms.toFixed(0)};desc="${Math.round(at)} ${Math.round(b / 1024)}KB ${p.replace(/[^\w./-]/g, "")}"`) : []),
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

/** The three largest and three slowest reads, as `big` and `slow` entries: which file to make smaller or keep. */
export function heaviest(each: [string, number, number, number?][]): string[] {
  if (!each.length) return [];
  // A path's first two parts and its file name: enough to tell the dataset, short in a header.
  const name = (p: string) => {
    const parts = p.split("/");
    return (parts.length > 3 ? [...parts.slice(0, 2), parts.at(-1)!] : parts).join("/").replace(/[^\w./-]/g, "");
  };
  const top = (by: 1 | 2, f: (x: [string, number, number, number?]) => string) =>
    [...each].sort((a, b) => b[by] - a[by]).slice(0, 3).map(f).join(" ");
  return [
    `big;desc="${top(1, (x) => `${name(x[0])}:${Math.round(x[1] / 1024)}KB`)}"`,
    `slow;desc="${top(2, (x) => `${name(x[0])}:${Math.round(x[2])}ms`)}"`,
  ];
}
