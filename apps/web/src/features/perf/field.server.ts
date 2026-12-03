// POST /api/v1/vitals: one row per metric into Workers Analytics Engine (binding VITALS), which
// scripts/perf/field.ts reads back as p75s. Without the binding (local work) beacons are dropped.
import { env } from "cloudflare:workers";
import { parseBeacon, type InpCause, type ShiftCause } from "./shape";

export async function vitalsResponse(req: Request): Promise<Response> {
  const text = await req.text();
  if (text.length > 2048) return new Response(null, { status: 413 });
  let beacon;
  try {
    beacon = parseBeacon(JSON.parse(text));
  } catch {
    beacon = undefined;
  }
  if (!beacon) return new Response(null, { status: 400 });
  const ds = (env as { VITALS?: AnalyticsEngineDataset }).VITALS;
  // blob7: what was tapped (INP) or what moved (CLS); blob8 and double2-4: the longest script and
  // where a slow tap's time went (INP); blob9: the route it happened on. Empty or 0 otherwise.
  for (const m of beacon.m) {
    const a: Partial<InpCause & ShiftCause> = m.a ?? {};
    ds?.writeDataPoint({
      indexes: [beacon.p],
      blobs: [m.n, beacon.p, beacon.d, m.r, m.t, beacon.s ?? "", a.el ?? "", a.sc ?? "", a.w ?? ""],
      doubles: [m.v, a.i ?? 0, a.p ?? 0, a.d ?? 0],
    });
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
