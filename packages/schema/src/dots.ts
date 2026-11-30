// C13: a measure's located events one by one (ADR 0031), for the "dots" mark. Written by the points
// pipeline beside the hex bins, per category, for the latest years that fit in DOTS_MAX places, so a
// dot map stays light to load and readable on screen; older years and bigger sets keep their hexagons.

/** Most places a dots file may hold, across the years it keeps. */
export const DOTS_MAX = 20_000;

export interface DotsFile {
  periods: string[];
  /** Longitude and latitude in 1e-5 degrees (about a metre), as offsets from lon0/lat0. */
  lon0: number;
  lat0: number;
  /** [dlon, dlat, period index, count] per place and period, flattened. */
  pts: number[];
}

const S = 1e5;

/**
 * Pack [lon, lat, count, period index] rows. When the whole history is more than DOTS_MAX places,
 * the oldest years drop off until the rest fit, so the latest years still draw as dots (QA-213:
 * shootings, 28,000 places since 2006, about 1,000 a year) and older years keep the hexagons.
 * `periods` then lists only the years kept. Undefined when even the latest year alone doesn't fit.
 */
export function packDots(rows: Iterable<[number, number, number, number]>, periods: string[]): DotsFile | undefined {
  const by = periods.map(() => new Map<string, [number, number, number, number]>());
  for (const [lon, lat, n, p] of rows) {
    if (!(n > 0) || p < 0 || p >= periods.length) continue;
    const x = Math.round(lon * S),
      y = Math.round(lat * S);
    const key = `${x},${y}`;
    const c = by[p]!.get(key);
    if (c) c[3] += n;
    else by[p]!.set(key, [x, y, p, n]);
  }
  // The latest years first, while they fit.
  let first = periods.length,
    size = 0;
  for (let p = periods.length - 1; p >= 0; p--) {
    if (size + by[p]!.size > DOTS_MAX) break;
    size += by[p]!.size;
    first = p;
  }
  if (!size) return undefined;
  const list = by
    .slice(first)
    .flatMap((m) => [...m.values()])
    .map(([x, y, p, n]) => [x, y, p - first, n] as [number, number, number, number]);
  list.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  const lon0 = Math.min(...list.map((r) => r[0])),
    lat0 = Math.min(...list.map((r) => r[1]));
  return {
    periods: periods.slice(first),
    lon0: lon0 / S,
    lat0: lat0 / S,
    pts: list.flatMap(([x, y, p, n]) => [x - lon0, y - lat0, p, n]),
  };
}

/** The dots in the chosen periods as GeoJSON points with `v`, the count at that place. */
export function dotsFeatures(f: DotsFile, periods: number[] | "all") {
  const pick = periods === "all" ? null : new Set(periods);
  const x0 = Math.round(f.lon0 * S),
    y0 = Math.round(f.lat0 * S);
  const at = new Map<string, { lon: number; lat: number; v: number }>();
  for (let i = 0; i + 3 < f.pts.length; i += 4) {
    const p = f.pts[i + 2]!;
    if (pick && !pick.has(p)) continue;
    const x = f.pts[i]! + x0,
      y = f.pts[i + 1]! + y0;
    const key = `${x},${y}`;
    const c = at.get(key);
    if (c) c.v += f.pts[i + 3]!;
    else at.set(key, { lon: x / S, lat: y / S, v: f.pts[i + 3]! });
  }
  return {
    type: "FeatureCollection" as const,
    features: [...at.values()].map((d, id) => ({
      type: "Feature" as const,
      id,
      properties: { v: d.v },
      geometry: { type: "Point" as const, coordinates: [d.lon, d.lat] as [number, number] },
    })),
  };
}
