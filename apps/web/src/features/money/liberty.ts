// The donate page's hologram: the Statue of Liberty as a stylized line model (contour rings and a
// few edges, drawn from proportions, not a scan), on her star-shaped fort and pedestal, with Lower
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

/** An ellipse ring in the statue's own frame (u to her right, v forward), at height z. */
function ellipse(cu: number, cv: number, ru: number, rv: number, z: number, n = 36): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cu + Math.cos(a) * ru, cv + Math.sin(a) * rv, z]);
  }
  return out;
}

/** Her robe and head as [height above the base, half-width, half-depth, forward offset]. */
const BODY: [number, number, number, number][] = [
  [0, 6.2, 4.8, 0.4],
  [3, 5.7, 4.4, 0.3],
  [8, 5.1, 4, 0.2],
  [13, 4.7, 3.7, 0.1],
  [17, 4.4, 3.4, 0],
  [21, 4.6, 3.5, 0],
  [24, 4.9, 3.6, 0],
  [26, 5.1, 3.4, 0],
  [27.2, 3.6, 2.8, 0],
  [28, 1.9, 1.9, -0.1],
  [29, 2, 2.2, 0],
  [30.5, 2.3, 2.6, 0.1],
  [32, 2.4, 2.7, 0.1],
  [33, 2, 2.2, 0.1],
  [33.8, 1, 1.1, 0.1],
];

/** The robe drawn a little fuller than the table, which reads thin from across the water. */
const WIDE = 1.2;
/** Height above the base, as a ring every STEP metres. */
const STEP = 0.7;

function profile(table: [number, number, number, number][], s: number) {
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1]!,
      b = table[i]!;
    if (s <= b[0]) {
      const t = (s - a[0]) / (b[0] - a[0]);
      return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)] as const;
    }
  }
  return undefined;
}

/** A tube along a path of [u, v, s, radius] points, as horizontal rings. */
function tube(out: Segs, path: [number, number, number, number][], n = 14) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!,
      b = path[i]!;
    const steps = Math.max(1, Math.ceil(Math.abs(b[2] - a[2]) / STEP));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const t = k / steps;
      const r = lerp(a[3], b[3], t);
      loop(out, ellipse(lerp(a[0], b[0], t), lerp(a[1], b[1], t), r, r, BASE_Z + lerp(a[2], b[2], t), n));
    }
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

/** The statue (figure) and the pedestal and fort under her (base), as segments in the city's frame. */
export function statue(): { figure: Segs; base: Segs } {
  let s: Segs = [];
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
  const pedestal: [number, number][] = [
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
  for (let i = 1; i < pedestal.length; i++) {
    const [z0, h0] = pedestal[i - 1]!,
      [z1, h1] = pedestal[i]!;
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
  const base = place(s);
  s = [];
  // Her robe and head, ring by ring, with a few lines down the folds.
  const top = BODY[BODY.length - 1]![0];
  for (let z = 0; z <= top + 1e-6; z += STEP) {
    const p = profile(BODY, z);
    if (p) loop(s, ellipse(0, p[2], p[0] * WIDE, p[1] * WIDE, BASE_Z + z));
  }
  for (const a of [-2.2, -1.2, -0.4, 0.4, 1.2, 2.2]) {
    let prev: [number, number, number] | undefined;
    for (let z = 0; z <= 27.2 + 1e-6; z += STEP * 2) {
      const p = profile(BODY, z)!;
      const q: [number, number, number] = [
        Math.cos(a + Math.PI / 2) * p[0] * WIDE,
        p[2] + Math.sin(a + Math.PI / 2) * p[1] * WIDE,
        BASE_Z + z,
      ];
      if (prev) s.push(...prev, ...q);
      prev = q;
    }
  }
  // The crown: seven rays fanned across the front of her head.
  for (let i = 0; i < 7; i++) {
    const a = Math.PI / 2 + lerp(-1.25, 1.25, i / 6);
    const cu = Math.cos(a),
      cv = Math.sin(a);
    const base: [number, number, number] = [cu * 2.4, 0.1 + cv * 2.7, BASE_Z + 32.2];
    const tip: [number, number, number] = [cu * 6.2, 0.1 + cv * 6.5, BASE_Z + 34.6];
    s.push(...base, ...tip);
    s.push(
      base[0] - cv * 0.35,
      base[1] + cu * 0.35,
      base[2],
      ...tip,
      base[0] + cv * 0.35,
      base[1] - cu * 0.35,
      base[2],
      ...tip,
    );
  }
  // Her right arm raised, and the torch: cup, balcony and flame.
  tube(s, [
    [4.6, 0, 25.5, 1.4],
    [5.7, 0.5, 32, 1.15],
    [5.3, 0.4, 38, 0.95],
  ]);
  tube(
    s,
    [
      [5.3, 0.4, 38, 0.9],
      [5.3, 0.4, 40.6, 1.8],
    ],
    18,
  );
  loop(s, ellipse(5.3, 0.4, 2.4, 2.4, BASE_Z + 40.8, 20));
  for (let z = 40.8; z <= 46; z += 0.5) {
    const t = (z - 40.8) / 5.2;
    const r = 1.6 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)), 0.8) * (1 - t * 0.35);
    if (r > 0.05) loop(s, ellipse(5.3, 0.4, r, r, BASE_Z + z, 14));
  }
  // Her left arm down, holding the tablet against her side.
  tube(s, [
    [-4.8, 0, 25, 1.3],
    [-5.6, 0.6, 20, 1.1],
    [-4.8, 1.8, 21.5, 0.9],
  ]);
  const tab = (dz: number, dv: number): [number, number, number] => [-5.8 + dv * 0.25, 1.7 + dv, BASE_Z + 16.5 + dz];
  for (const [u0, u1] of [[-0.35, 0.35]] as const)
    for (const dz of [0, 1.8, 3.6, 5.4, 7.2]) {
      const a = tab(dz, -1.6),
        b = tab(dz, 1.6);
      s.push(a[0] + u0, a[1], a[2], b[0] + u0, b[1], b[2], a[0] + u1, a[1], a[2], b[0] + u1, b[1], b[2]);
    }
  for (const dv of [-1.6, 1.6]) {
    const a = tab(0, dv),
      b = tab(7.2, dv);
    s.push(...a, ...b);
  }
  return { figure: place(s), base };
}

/** Every distinct end point of the statue's segments: where the drifting points land. */
export function points(segs: Segs): number[] {
  const seen = new Set<string>();
  const out: number[] = [];
  for (let i = 0; i < segs.length; i += 3) {
    const k = `${Math.round(segs[i]! * 2)},${Math.round(segs[i + 1]! * 2)},${Math.round(segs[i + 2]! * 2)}`;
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

/** The towers as segments: the roof outline, a band every `band` metres, and the corners down to the water. */
export function towers(sky: readonly number[][], band = 60): Segs {
  const s: Segs = [];
  for (const t of sky) {
    const h = t[0]!;
    const r: [number, number][] = [];
    for (let i = 1; i + 1 < t.length; i += 2) r.push([t[i]!, t[i + 1]!]);
    for (let z = band; z < h - band / 2; z += band)
      loop(
        s,
        r.map(([x, y]) => [x, y, z]),
      );
    loop(
      s,
      r.map(([x, y]) => [x, y, h]),
    );
    for (const [x, y] of r) s.push(x, y, 0, x, y, h);
  }
  return s;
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
