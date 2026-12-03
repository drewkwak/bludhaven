// The donate page's hologram: the Statue of Liberty as contour lines cut from a 3D scan (figureOf),
// on her star-shaped fort and pedestal (drawn from proportions). Pure geometry in
// metres, x east, y north, z up, the statue's base at the origin; LibertyStage draws it.

/** Line segments as [x1, y1, z1, x2, y2, z2, ...]. */
export type Segs = number[];

/** Which way she faces, radians from east (south-east, as on her island). */
export const FACE = -Math.PI / 4;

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
