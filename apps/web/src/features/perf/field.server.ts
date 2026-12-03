// POST /api/v1/vitals: one row per metric into Workers Analytics Engine (binding VITALS), which
// scripts/perf/field.ts reads back as p75s. Without the binding (local work) beacons are dropped.
import { env } from "cloudflare:workers";
import { parseBeacon } from "./shape";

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
  // blob7/blob8 and double2-4: where a slow interaction went (INP only; empty otherwise).
  for (const m of beacon.m)
    ds?.writeDataPoint({
      indexes: [beacon.p],
      blobs: [m.n, beacon.p, beacon.d, m.r, m.t, beacon.s ?? "", m.a?.el ?? "", m.a?.sc ?? ""],
      doubles: [m.v, m.a?.i ?? 0, m.a?.p ?? 0, m.a?.d ?? 0],
    });
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
