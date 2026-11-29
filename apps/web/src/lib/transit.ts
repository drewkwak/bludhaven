// Travel time by subway between two points (usefulness Q17 "near Midtown", Q10), from the transit
// set: scheduled weekday-morning minutes between every pair of stations, the first wait included.
// A trip is a walk to one of the nearest stations, the ride, and a walk from a station near the end;
// the best of a few stations at each end wins, and walking the whole way counts too. Pure.

/** [GTFS parent stop id, name, lon, lat, routes ("A C E")]. */
export type Station = [id: string, name: string, lon: number, lat: number, routes: string];
export interface TransitFile { stations: Station[]; minutes: string; walk_m_per_min: number }
export interface Transit { stations: Station[]; m: Uint8Array; walk: number }

/** No path between the two stations. */
export const NO_PATH = 255;
/** Stations tried at each end. */
const TRY = 3;
/**
 * Street paths run longer than a straight line; on the city's grid a walk is about 1.3 times the
 * crow-flies distance (the Manhattan-distance ratio for a random direction is 4/π ≈ 1.27).
 */
export const DETOUR = 1.3;

export function decodeTransit(f: TransitFile): Transit {
  const bin = atob(f.minutes);
  const m = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) m[i] = bin.charCodeAt(i);
  return { stations: f.stations, m, walk: f.walk_m_per_min };
}

/** Metres between two [lon, lat] points (equirectangular; good to well under 1% across the city). */
export function metresBetween([x1, y1]: readonly [number, number], [x2, y2]: readonly [number, number]) {
  const k = Math.cos((((y1 + y2) / 2) * Math.PI) / 180);
  return Math.hypot((x2 - x1) * 111_320 * k, (y2 - y1) * 110_540);
}

/** The `n` nearest stations to a point, with their walking minutes. */
export function nearestStations(t: Transit, p: readonly [number, number], n = TRY): { i: number; walk: number; m: number }[] {
  return t.stations.map((s, i) => ({ i, m: metresBetween(p, [s[2], s[3]]) }))
    .sort((a, b) => a.m - b.m).slice(0, n).map((x) => ({ ...x, walk: (x.m * DETOUR) / t.walk }));
}

export interface Trip { minutes: number; from?: number; to?: number; walkOnly: boolean }

/** The quickest trip from `a` to `b`: walk, ride, walk, over the nearest stations at each end; or all on foot. */
export function tripMinutes(t: Transit, a: readonly [number, number], b: readonly [number, number], ends?: { i: number; walk: number }[]): Trip {
  const n = t.stations.length;
  const walkAll = (metresBetween(a, b) * DETOUR) / t.walk;
  let best: Trip = { minutes: walkAll, walkOnly: true };
  const to = ends ?? nearestStations(t, b);
  for (const s of nearestStations(t, a)) {
    for (const e of to) {
      const ride = s.i === e.i ? 0 : t.m[s.i * n + e.i]!;
      if (ride === NO_PATH) continue;
      const total = s.walk + ride + e.walk;
      if (total < best.minutes) best = { minutes: total, from: s.i, to: e.i, walkOnly: false };
    }
  }
  return best;
}

/** "within 30 minutes", "a 45 minute commute", else undefined. */
export function commuteMinutes(q: string): number | undefined {
  const m = /\b(\d{1,3})\s*(?:-\s*)?(?:min(?:ute)?s?)\b/i.exec(q);
  return m ? Number(m[1]) : undefined;
}

/** Route letters as a list: "A C E" -> ["A", "C", "E"]. */
export const routesOf = (s: Station) => s[4].split(" ").filter(Boolean);
