// The subway map's geometry (ADR 0033 addendum): each route's track as it runs on the ground, from
// the MTA's published schedule (GTFS shapes), and the station complexes as points. Drawn by the
// app's Subway layer in line colors; not the MTA's diagram map. Pure, so tests run on a tiny feed.
import type { Table } from "./transit";

const KX = 111_320 * Math.cos((40.7 * Math.PI) / 180);
const KY = 110_540;
type P = [number, number];

/** Metres off the line a vertex may sit and still be dropped. */
export const SIMPLIFY_M = 6;
/** A branch is new only where it runs this far from track already kept for its route. */
const COVER_M = 40;

/** Douglas-Peucker on metre coordinates. */
export function simplify(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [x0, y0] = pts[a]!,
      [x1, y1] = pts[b]!;
    const dx = x1 - x0,
      dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    let best = -1,
      bd = tol;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i]!;
      const d = Math.abs(dy * x - dx * y + x1 * y0 - y1 * x0) / len;
      if (d > bd) {
        bd = d;
        best = i;
      }
    }
    if (best > 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Each route's track, as lines of [lon, lat]: every shape its weekday trains use, longest first,
 * leaving out the parts already drawn (the other direction, a short-turn). Routes are GTFS ids
 * (6X, FX and 7X are folded into their line; the shuttles keep theirs).
 */
export function routeLines(feed: { trips: Table; shapes: Table; calendar: Table }): Record<string, P[][]> {
  const weekday = new Set(feed.calendar.filter((c) => c.monday === "1").map((c) => c.service_id!));
  const shapesOf = new Map<string, Set<string>>();
  for (const t of feed.trips) {
    if (!t.shape_id || (weekday.size && !weekday.has(t.service_id!))) continue;
    const r = t.route_id!.replace(/^([0-9A-Z])X$/, "$1");
    (shapesOf.get(r) ?? shapesOf.set(r, new Set()).get(r)!).add(t.shape_id);
  }
  const pts = new Map<string, [number, number, number][]>();
  for (const r of feed.shapes)
    (pts.get(r.shape_id!) ?? pts.set(r.shape_id!, []).get(r.shape_id!)!).push([
      Number(r.shape_pt_sequence),
      Number(r.shape_pt_lon),
      Number(r.shape_pt_lat),
    ]);
  const metres = (lon: number, lat: number): P => [(lon + 74.3) * KX, (lat - 40.45) * KY];
  const lonlat = ([x, y]: P): P => [Math.round((x / KX - 74.3) * 1e5) / 1e5, Math.round((y / KY + 40.45) * 1e5) / 1e5];
  const out: Record<string, P[][]> = {};
  for (const [route, ids] of [...shapesOf].sort(([a], [b]) => a.localeCompare(b))) {
    const lines = [...ids]
      .map((id) => (pts.get(id) ?? []).sort((a, b) => a[0] - b[0]).map(([, lon, lat]) => metres(lon, lat)))
      .filter((l) => l.length > 1)
      .sort((a, b) => b.length - a.length);
    const cell = (x: number, y: number) => `${Math.floor(x / COVER_M)}|${Math.floor(y / COVER_M)}`;
    const drawn = new Set<string>();
    const near = (x: number, y: number) => {
      const cx = Math.floor(x / COVER_M),
        cy = Math.floor(y / COVER_M);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) if (drawn.has(`${cx + dx}|${cy + dy}`)) return true;
      return false;
    };
    const kept: P[][] = [];
    for (const l of lines) {
      // Runs of this shape not yet drawn, each with one vertex of overlap at its ends so branches join.
      let run: P[] = [];
      const flush = () => {
        if (run.length > 1) kept.push(run);
        run = [];
      };
      for (let i = 0; i < l.length; i++) {
        const p = l[i]!;
        if (near(p[0], p[1])) {
          if (run.length) {
            run.push(p);
            flush();
          }
        } else {
          if (!run.length && i > 0) run.push(l[i - 1]!);
          run.push(p);
        }
      }
      flush();
      for (const p of l) drawn.add(cell(p[0], p[1]));
    }
    out[route] = kept.map((l) => simplify(l, SIMPLIFY_M).map(lonlat));
  }
  return out;
}
