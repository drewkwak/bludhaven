// The 3D view's scene (ADR 0022): the lot's building and its neighbors as prisms in metres around
// the building, from the footprint cells. Pure, so the worker, the main-thread fallback and the
// tests share it.
import { decodeRing, footCellOf, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { m } from "../../../../paraglide/messages.js";
import { count } from "@bludhaven/schema/format";

export type XY = [number, number];
export interface Prism {
  rings: XY[][];
  /** Base and roof, metres above the lot's ground. */
  z0: number;
  z1: number;
  target: boolean;
  /** Distance from the building's centre to the prism's first vertex, metres. */
  d: number;
  /** The tax lot the building stands on, when the footprints know it: a click opens its page. */
  bbl?: string | null;
}
export interface LitFloor {
  floor: number;
  worst: string;
  n: number;
}
export interface Scene {
  prisms: Prism[];
  /** The tallest of the lot's buildings: its roof, floors and the floor height. */
  top: number;
  floors: number;
  floorM: number;
  /** Half the width of ground kept around the building (neighbors, the sunlit plate), metres. */
  view: number;
  /** Half the width of ground the camera fills the stage with: the lot's buildings and a margin, metres. */
  frame?: number;
  lit: LitFloor[];
  /** Where the scene's metres start: the building's centre on the flat frame, and its ground. */
  origin: { x: number; y: number; ground: number };
  /** Planned buildings nearby (ADR 0025): each a box filling its lot at its permitted height, and its stories. */
  plans?: (Prism & { stories: number; i: number })[];
  /** The tallest thing the camera frames: the building, or a planned building in view. */
  frameTop?: number;
}

/** A planned building as the scene needs it: its height, stories and stored outline. */
export interface PlanIn {
  heightM: number;
  stories: number;
  cell: [number, number];
  rings: number[][];
}
/** A planned building is framed when it stands within this many metres of the building. */
export const PLAN_FRAME_M = 220;
/** The least ground the camera frames around a small lot, metres: enough for the buildings next door. */
const FRAME_MIN_M = 28;

/** The 3 × 3 cells around a point: always at least one cell's width of ground in every direction. */
export function cellsAround(lon: number, lat: number): [number, number][] {
  return ring(lon, lat, 0, 1);
}

/** The cells from ring `from` to ring `to` around a point's cell: ring 2 adds the 16 that make 5 × 5. */
export function ring(lon: number, lat: number, from: number, to: number): [number, number][] {
  const [ix, iy] = footCellOf(...footXY(lon, lat));
  const out: [number, number][] = [];
  for (let dy = -to; dy <= to; dy++)
    for (let dx = -to; dx <= to; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) >= from) out.push([ix + dx, iy + dy]);
  return out;
}

/** Every building in the cells as a prism in the scene's metres, for shadows; none of them the lot's. */
export function prismsIn(cells: readonly FootCell[], origin: Scene["origin"]): Prism[] {
  return cells.flatMap((c) =>
    c.b.map((b) => {
      const rings = b[3].map((r) => decodeRing(r, c.c).map(([x, y]) => [x - origin.x, y - origin.y] as XY));
      const z0 = Math.max(-6, Math.min(6, b[2] / 10 - origin.ground));
      return { rings, z0, z1: z0 + b[1] / 10, target: false, d: Math.hypot(rings[0]![0]![0], rings[0]![0]![1]) };
    }),
  );
}

const inside = (p: XY, r: XY[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!,
      b = r[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/** Floors HPD recorded on open violations: a story from 1 to the building's floors, worst class per floor. */
export function litFloors(rows: readonly { cls: string; story: number | null }[], floors: number): LitFloor[] {
  const rank: Record<string, number> = { C: 0, B: 1, A: 2, I: 3 };
  const by = new Map<number, LitFloor>();
  for (const r of rows) {
    if (r.story == null || !Number.isInteger(r.story) || r.story < 1 || r.story > floors) continue;
    const f = by.get(r.story);
    if (!f) by.set(r.story, { floor: r.story, worst: r.cls, n: 1 });
    else {
      f.n++;
      if ((rank[r.cls] ?? 9) < (rank[f.worst] ?? 9)) f.worst = r.cls;
    }
  }
  return [...by.values()].sort((a, b) => a.floor - b.floor);
}

/**
 * The scene around a lot, or null when no footprint is the lot's (vacant land, or a lot the
 * footprints have not caught up with). The lot's buildings are found by BBL; failing that, the one
 * whose outline holds the lot's point.
 */
export function buildScene(
  cells: readonly FootCell[],
  o: {
    bbl: string;
    lon: number;
    lat: number;
    floors: number | null;
    open: readonly { cls: string; story: number | null }[];
    planned?: readonly PlanIn[];
  },
): Scene | null {
  const pt = footXY(o.lon, o.lat);
  const all = cells.flatMap((c) =>
    c.b.map((b) => ({ bbl: b[0], h: b[1] / 10, g: b[2] / 10, rings: b[3].map((r) => decodeRing(r, c.c)) })),
  );
  let mine = all.filter((b) => b.bbl === o.bbl);
  if (!mine.length) mine = all.filter((b) => b.rings[0] && inside(pt, b.rings[0]));
  if (!mine.length) return null;
  const tall = mine.reduce((a, b) => (b.h > a.h ? b : a));
  // The centre: the middle of the lot's buildings' outlines.
  let sx = 0,
    sy = 0,
    n = 0;
  for (const b of mine)
    for (const p of b.rings[0]!) {
      sx += p[0];
      sy += p[1];
      n++;
    }
  const cx = sx / n,
    cy = sy / n;
  let reach = 0;
  for (const b of mine) for (const p of b.rings[0]!) reach = Math.max(reach, Math.hypot(p[0] - cx, p[1] - cy));
  const top = tall.h;
  const plans = (o.planned ?? []).flatMap((q, i) => {
    const r = q.rings[0] ? decodeRing(q.rings[0], q.cell).map(([x, y]) => [x - cx, y - cy] as XY) : [];
    if (r.length < 3) return [];
    const d = Math.min(...r.map((p) => Math.hypot(p[0], p[1])));
    return [{ rings: [r], z0: 0, z1: q.heightM, target: false, d, stories: q.stories, i }];
  });
  const framed = plans.filter((q) => q.d <= PLAN_FRAME_M);
  let view = Math.max(60, top * 1.1, reach * 3);
  for (const q of framed) view = Math.max(view, Math.max(...q.rings[0]!.map((p) => Math.hypot(p[0], p[1]))) * 1.1);
  // The camera fills the stage with the lot's own buildings (and any planned building in view), so a
  // complex of dozens of buildings is as large on screen as a single brownstone; neighbors run off the edges.
  let frame = Math.max(FRAME_MIN_M, reach * 1.2);
  for (const q of framed) frame = Math.max(frame, Math.max(...q.rings[0]!.map((p) => Math.hypot(p[0], p[1]))) * 1.05);
  const keep = view * 1.4;
  const ground = tall.g;
  const prisms: Prism[] = [];
  for (const b of all) {
    const rings = b.rings.map((r) => r.map(([x, y]) => [x - cx, y - cy] as XY));
    const d = Math.hypot(rings[0]![0]![0], rings[0]![0]![1]);
    const target = mine.includes(b);
    if (!target && d > keep) continue;
    // A neighbor on a slope sits on its own ground; a few metres either way at most.
    const z0 = target ? 0 : Math.max(-6, Math.min(6, b.g - ground));
    prisms.push({ rings, z0, z1: z0 + b.h, target, d, bbl: b.bbl });
  }
  const floors = Math.max(1, Math.round(o.floors ?? Math.max(1, top / 3.2)));
  const frameTop = Math.max(top, ...framed.map((q) => q.z1));
  return { prisms, top, floors, floorM: top / floors, view, frame, lit: litFloors(o.open, floors), origin: { x: cx, y: cy, ground }, plans, frameTop };
}

/**
 * The open violations the floor callouts don't name: everything past the shown floors, so the callouts
 * always add up to the open total (QA-52), and in words where they are.
 */
export function restOpen(open: number, shown: readonly { n: number }[], lit: readonly { n: number }[]) {
  const unplaced = Math.max(0, open - shown.reduce((a, f) => a + f.n, 0));
  const noFloor = Math.max(0, open - lit.reduce((a, f) => a + f.n, 0));
  const sub = noFloor >= unplaced ? m.bld_3d_rest_nofloor()
    : noFloor ? m.bld_3d_rest_mixed({ a: count(unplaced - noFloor), b: count(noFloor) }) : m.bld_3d_rest_other();
  return { unplaced, sub };
}
