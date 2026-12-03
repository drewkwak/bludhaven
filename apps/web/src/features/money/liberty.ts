// The donate page's hologram: the Statue of Liberty as contour lines cut from a 3D scan (figureOf),
// on her star-shaped fort and pedestal (drawn from proportions), with Lower
// Manhattan behind her across the harbor from the city's building footprints. Pure geometry in
// metres, x east, y north, z up, the statue's base at the origin; LibertyStage draws it.
import { FOOT_CELL_M, decodeRing, footXY, type FootCell } from "@bludhaven/schema/footprints";

/** Line segments as [x1, y1, z1, x2, y2, z2, ...]. */
export type Segs = number[];

/** Liberty Island, where the statue stands. */
export const LIBERTY = { lon: -74.0445, lat: 40.6892 } as const;
/** The part of Lower Manhattan drawn behind her: the Battery to about Chambers Street. */
export const DOWNTOWN = { west: -74.0195, east: -73.999, south: 40.7, north: 40.7175 } as const;
/** Buildings shorter than this are left out: from the harbor only the towers read. */
export const SKYLINE_MIN_M = 40;

/** Which way she faces, radians from east: toward the camera's side of the harbor, a little turned. */
const FACE = Math.atan2(-2087, -2744) + 0.45;

/** Statue height above her base, where the pedestal ends, metres. */
const BASE_Z = 47;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A closed ring as segments. */
function loop(out: Segs, pts: [number, number, number][]) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!,
      b = pts[(i + 1) % pts.length]!;
    out.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }
}

/** The statue's own frame to the city's: u to her right, v the way she faces. */
function place(segs: Segs): Segs {
  const fx = Math.cos(FACE),
    fy = Math.sin(FACE);
  // Her right is the facing direction turned a quarter turn clockwise.
  const rx = fy,
    ry = -fx;
  const out: Segs = Array.from({ length: segs.length }, () => 0);
  for (let i = 0; i < segs.length; i += 3) {
    const u = segs[i]!,
      v = segs[i + 1]!;
    out[i] = u * rx + v * fx;
    out[i + 1] = u * ry + v * fy;
    out[i + 2] = segs[i + 2]!;
  }
  return out;
}

/** The pedestal and the fort under her, as segments in the city's frame. */
export function pedestal(): Segs {
  const s: Segs = [];
  // Fort Wood: an eleven-point star wall, top and bottom, with its corners.
  const star: [number, number][] = [];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + Math.PI / 2,
      r = i % 2 ? 31 : 46;
    star.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (const z of [0, 3.5, 7])
    loop(
      s,
      star.map(([u, v]) => [u, v, z]),
    );
  for (const [u, v] of star) s.push(u, v, 0, u, v, 7);
  // The pedestal: square, stepping in, a ring about every three metres, edges at the corners.
  const steps: [number, number][] = [
    [7, 21],
    [12, 21],
    [12, 17.5],
    [27, 16.5],
    [27, 14],
    [42, 13.5],
    [42, 15],
    [44, 15],
    [44, 13],
    [47, 12.5],
  ];
  for (let i = 1; i < steps.length; i++) {
    const [z0, h0] = steps[i - 1]!,
      [z1, h1] = steps[i]!;
    const corners = (h: number, z: number): [number, number, number][] => [
      [-h, -h, z],
      [h, -h, z],
      [h, h, z],
      [-h, h, z],
    ];
    if (z0 === z1) {
      loop(s, corners(h1, z1));
      continue;
    }
    for (let z = z0; z <= z1 + 1e-6; z += Math.max(1, (z1 - z0) / Math.ceil((z1 - z0) / 3)))
      loop(s, corners(lerp(h0, h1, (z - z0) / (z1 - z0)), z));
    for (const [cu, cv] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const)
      s.push(cu * h0, cv * h0, z0, cu * h1, cv * h1, z1);
  }
  return place(s);
}

/**
 * Her figure from the scan (scripts/liberty/slice.ts): Int16 contour lines in centimetres, in her own
 * frame, standing on the pedestal and turned to face the camera's side of the harbor.
 */
export function figureOf(buf: ArrayBuffer): Segs {
  const d = new Int16Array(buf);
  const s: Segs = [];
  let i = 1;
  for (let k = d[0] ?? 0; k > 0; k--) {
    const z = BASE_Z + d[i]! / 100;
    let loops = d[i + 1]!;
    i += 2;
    for (; loops > 0; loops--) {
      const n = d[i++]!;
      for (let j = 1; j < n; j++) {
        const a = i + (j - 1) * 2,
          b = i + j * 2;
        s.push(d[a]! / 100, d[a + 1]! / 100, z, d[b]! / 100, d[b + 1]! / 100, z);
      }
      // A loop that comes back on itself is closed by its last point repeating the first.
      i += n * 2;
    }
  }
  return place(s);
}

/** The statue's segments' end points, one per cubic metre: where the drifting points land. */
export function points(segs: Segs): number[] {
  const seen = new Set<string>();
  const out: number[] = [];
  for (let i = 0; i < segs.length; i += 3) {
    const k = `${Math.round(segs[i]!)},${Math.round(segs[i + 1]!)},${Math.round(segs[i + 2]!)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(segs[i]!, segs[i + 1]!, segs[i + 2]!);
  }
  return out;
}

/** The footprint cells (ix, iy) that cover Lower Manhattan. */
export function downtownCells(): [number, number][] {
  const [x0, y0] = footXY(DOWNTOWN.west, DOWNTOWN.south),
    [x1, y1] = footXY(DOWNTOWN.east, DOWNTOWN.north);
  const out: [number, number][] = [];
  for (let ix = Math.floor(x0 / FOOT_CELL_M); ix <= Math.floor(x1 / FOOT_CELL_M); ix++)
    for (let iy = Math.floor(y0 / FOOT_CELL_M); iy <= Math.floor(y1 / FOOT_CELL_M); iy++) out.push([ix, iy]);
  return out;
}

/** Drops points that barely turn the outline, so a tower is a handful of corners. */
function simplify(r: [number, number][], tol = 2.5): [number, number][] {
  if (r.length <= 4) return r;
  const out: [number, number][] = [];
  for (let i = 0; i < r.length; i++) {
    const a = out[out.length - 1] ?? r[r.length - 1]!,
      p = r[i]!,
      b = r[(i + 1) % r.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const off = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (off > tol || Math.hypot(p[0] - a[0], p[1] - a[1]) > 25) out.push(p);
  }
  return out.length >= 3 ? out : r;
}

/**
 * Downtown's towers from the footprint cells: [height, x0, y0, x1, y1, ...] per building, in whole
 * metres from the statue, outer outlines only, tallest first.
 */
export function skylineOf(cells: readonly FootCell[]): number[][] {
  const [lx, ly] = footXY(LIBERTY.lon, LIBERTY.lat);
  const [x0, y0] = footXY(DOWNTOWN.west, DOWNTOWN.south),
    [x1, y1] = footXY(DOWNTOWN.east, DOWNTOWN.north);
  const out: number[][] = [];
  for (const c of cells)
    for (const b of c.b) {
      const h = b[1] / 10;
      if (h < SKYLINE_MIN_M || !b[3][0]) continue;
      const r = decodeRing(b[3][0], c.c);
      if (!r.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue;
      out.push([Math.round(h), ...simplify(r).flatMap(([x, y]) => [Math.round(x - lx), Math.round(y - ly)])]);
    }
  return out.sort((a, b) => b[0]! - a[0]!);
}

/** The way the skyline lies from the statue, radians from east: its centre, weighted by height. */
export function towardOf(sky: readonly number[][]): number | undefined {
  let x = 0,
    y = 0;
  for (const t of sky) {
    x += t[1]! * t[0]!;
    y += t[2]! * t[0]!;
  }
  return x || y ? Math.atan2(y, x) : undefined;
}
