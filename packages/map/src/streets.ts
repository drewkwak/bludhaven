// The streets a point sits on and near, from the basemap's named roads: "Wilson Avenue at Palmetto
// Street" for a camera card. Pure, so it is tested without MapLibre.

type Line = [number, number][];
export interface NamedRoad {
  name: string;
  /** LineString or MultiLineString coordinates, [lon, lat]. */
  lines: Line[];
}

const M_PER_DEG = 111_320;

/** Metres from a point to a segment, on a local flat projection (fine across a few blocks). */
function toSegment(p: [number, number], a: [number, number], b: [number, number], kx: number) {
  const ax = (a[0] - p[0]) * kx,
    ay = a[1] - p[1];
  const bx = (b[0] - p[0]) * kx,
    by = b[1] - p[1];
  const dx = bx - ax,
    dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy) * M_PER_DEG;
}

/** Two segments meet (cross, or end within 12 m of each other) within a long block (250 m) of p. */
function corner(
  p: [number, number],
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number],
  kx: number,
) {
  if (toSegment(p, a, b, kx) > 250 || toSegment(p, c, d, kx) > 250) return false;
  const cross = (o: [number, number], u: [number, number], v: [number, number]) =>
    (u[0] - o[0]) * kx * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]) * kx;
  const d1 = cross(c, d, a),
    d2 = cross(c, d, b),
    d3 = cross(a, b, c),
    d4 = cross(a, b, d);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return Math.min(toSegment(a, c, d, kx), toSegment(b, c, d, kx), toSegment(c, a, b, kx), toSegment(d, a, b, kx)) <= 12;
}

/**
 * The nearest named street within `within` metres, then the nearest other street that meets it
 * close by (the cross street). Names are compared without case, so one street split into pieces
 * counts once. Empty when nothing named is near.
 */
export function crossStreets(p: [number, number], roads: readonly NamedRoad[], within = 60): string[] {
  const kx = Math.cos((p[1] * Math.PI) / 180);
  const byName = new Map<string, { name: string; d: number; lines: Line[] }>();
  for (const r of roads) {
    const key = r.name.trim().toLowerCase();
    if (!key) continue;
    const e = byName.get(key) ?? { name: r.name.trim(), d: Infinity, lines: [] };
    byName.set(key, e);
    for (const l of r.lines) {
      e.lines.push(l);
      for (let i = 1; i < l.length; i++) e.d = Math.min(e.d, toSegment(p, l[i - 1]!, l[i]!, kx));
    }
  }
  const near = [...byName.values()].sort((a, b) => a.d - b.d);
  const on = near[0];
  if (!on || on.d > within) return [];
  // The cross street: the nearest other street that meets this one (a shared corner) within a
  // long block of the point, not the parallel street one block over.
  const meets = (o: typeof on) =>
    o.lines.some((l) =>
      l.some(
        (_, i) =>
          i > 0 && on.lines.some((m) => m.some((_, j) => j > 0 && corner(p, l[i - 1]!, l[i]!, m[j - 1]!, m[j]!, kx))),
      ),
    );
  const at = near.slice(1).find((o) => o.d <= 250 && meets(o));
  return at ? [on.name, at.name] : [on.name];
}

/** "Wilson Avenue at Palmetto Street", "Near Wilson Avenue", or "" with no street. */
export function streetLine(s: readonly string[]) {
  return s.length > 1 ? `${s[0]} at ${s[1]}` : s.length ? `Near ${s[0]}` : "";
}
