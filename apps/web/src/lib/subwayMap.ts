// The Subway map layer (ADR 0033 addendum): the subway set's map file, each route's track and the
// station complexes, turned into what the map draws. Lines carry their line color; stations carry
// their index into the file, so a tap opens that station's next trains.
import { bulletOf } from "./subway";

type P = [number, number];
/** [complex id, name, routes, lon, lat, GTFS parent ids, direction labels per id, late-night routes]. */
export type StationRow = [string, string, string, number, number, string[], [string, string][], string];
export interface SubwayMapFile {
  v: number;
  lines: Record<string, P[][]>;
  stations: StationRow[];
}
export interface MapStation {
  id: string;
  n: string;
  r: string;
  lr: string;
  g: string[];
  dl: [string, string][];
  at: P;
}

export const station = (s: StationRow): MapStation => ({
  id: s[0],
  n: s[1],
  r: s[2],
  at: [s[3], s[4]],
  g: s[5],
  dl: s[6],
  lr: s[7],
});

/** Draw order: shuttles and the railway under the lettered and numbered lines, so trunks read clearly. */
const ORDER = ["s", "sir", "g", "jz", "l", "seven", "ace", "bdfm", "nqrw", "one", "four"];

/** Relative luminance (WCAG) of a #rrggbb color. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
/** Below this a line color is under 3:1 on the dark land (A C E, J Z, 1 2 3, 7, the Staten Island
 * Railway), so the map gives it a pale casing to read against. */
const DARK_LINE = 0.175;
export const isDarkLine = (hex: string) => luminance(hex) < DARK_LINE;

/** `colors`: LINE_HEX from the line tokens (passed in, so this stays importable without the style compiler). */
export function subwayFeatures(f: SubwayMapFile, colors: Record<string, string>) {
  const lines = Object.entries(f.lines)
    .flatMap(([route, ls]) => {
      const b = bulletOf(route);
      return ls.map((coordinates) => ({
        type: "Feature" as const,
        properties: { route: b.text, group: b.group, c: colors[b.group], dk: colors[b.group] && isDarkLine(colors[b.group]!) ? 1 : 0, o: ORDER.indexOf(b.group) },
        geometry: { type: "LineString" as const, coordinates },
      }));
    })
    .sort((a, b) => a.properties.o - b.properties.o);
  const stations = f.stations.map((s, i) => ({
    type: "Feature" as const,
    id: i,
    properties: { name: s[1], routes: s[2], cid: s[0] },
    geometry: { type: "Point" as const, coordinates: [s[3], s[4]] as P },
  }));
  return {
    lines: { type: "FeatureCollection" as const, features: lines },
    stations: { type: "FeatureCollection" as const, features: stations },
  };
}

/** The station and walk asked for in a link from a building page: `#st=<complex id>&from=<lon>,<lat>`. */
/** A building page's link: its station (st), the building (from) and the walk to it in minutes (walk). */
export function subwayHash(hash: string): { st?: string; from?: P; walk?: number } {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const st = q.get("st") ?? undefined;
  const f = q.get("from")?.split(",").map(Number);
  const w = Number(q.get("walk"));
  return {
    st,
    from: f && f.length === 2 && f.every(Number.isFinite) ? [f[0]!, f[1]!] : undefined,
    ...(Number.isFinite(w) && w > 0 ? { walk: Math.round(w) } : {}),
  };
}

const WALK_M_PER_MIN = 80;
/** Street detour over a straight line, as the transit answers use. */
const DETOUR = 1.3;

/** The station complex nearest a point (lon, lat), with its walk in minutes; null when there are none. */
export function nearestStation(
  at: P,
  stations: readonly StationRow[],
): { id: string; name: string; lines: string; at: P; m: number; walk: number } | null {
  let best: StationRow | null = null;
  let bm = Infinity;
  const k = Math.cos((at[1] * Math.PI) / 180);
  for (const s of stations) {
    const m = Math.hypot((s[3] - at[0]) * 111_320 * k, (s[4] - at[1]) * 110_540);
    if (m < bm) [best, bm] = [s, m];
  }
  if (!best) return null;
  return {
    id: best[0],
    name: best[1],
    lines: best[2],
    at: [best[3], best[4]],
    m: bm,
    walk: Math.max(1, Math.round((bm * DETOUR) / WALK_M_PER_MIN)),
  };
}
