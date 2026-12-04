// License-plate readers (the alpr set): community-mapped cameras from OpenStreetMap, each a pin with
// a wedge the way it faces, colored by who runs it. Pure, and loaded only when the layer or an
// answer about cameras is on screen, so none of it is in the map's first view.
import { ink } from "@bludhaven/ui/tokens/ink";
import type { Places } from "./data";

/** [lon, lat, direction in degrees or null, operator index, maker index, OpenStreetMap id ("n123"), last edit day]. */
export type CameraRow = [number, number, number | null, number, number, string, string | null];

export interface CameraSet {
  v: number;
  as_of: { openstreetmap: string };
  attribution: string;
  licence: string;
  note: string;
  operators: string[];
  makers: string[];
  cameras: CameraRow[];
  borough?: Record<string, number[]>;
  tract?: Record<string, number[]>;
  nta?: Record<string, number[]>;
  zip?: Record<string, number[]>;
  city?: { nyc: number[] };
}

// Light-dark pairs (tokens/ink): the key is a page element, and the map takes one side.
const P = ink;
/**
 * One color per operator, from the palette: the city's traffic department in ice, the police in
 * amber, the MTA in violet, other public agencies in the amount ramp's light end, private in white
 * and unknown in the plain dot gray. Two MTA entries share a color; they are one agency.
 */
const BY_NAME: Record<string, string> = {
  "NYC DOT": P.overlay,
  NYPD: P.change[6]!,
  MTA: P.change[0]!,
  "MTA Bridges and Tunnels": P.change[0]!,
  "Port Authority": P.amount[5]!,
  "Other public": P.amount[6]!,
  Private: P.hover,
  "Not recorded": P.mapDot,
};
export const operatorColors = (ops: readonly string[]) => ops.map((o) => BY_NAME[o] ?? P.mapDot);

/** Metres per degree of latitude, and of longitude at NYC's latitude. */
const M_LAT = 111_320;
const M_LON = M_LAT * Math.cos((40.7 * Math.PI) / 180);

/** A wedge from the camera out `len` metres, `half` degrees each side of `deg` (0 is north, clockwise). */
export function wedge(lon: number, lat: number, deg: number, len = 60, half = 28, steps = 6): [number, number][] {
  const ring: [number, number][] = [[lon, lat]];
  for (let i = 0; i <= steps; i++) {
    const a = ((deg - half + (2 * half * i) / steps) * Math.PI) / 180;
    ring.push([lon + (Math.sin(a) * len) / M_LON, lat + (Math.cos(a) * len) / M_LAT]);
  }
  ring.push([lon, lat]);
  return ring;
}

const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
/** "southwest", from degrees. */
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;

/** The camera's page on OpenStreetMap, where anyone can check or fix it. */
export function osmUrl(id: string) {
  const kind = id[0] === "w" ? "way" : id[0] === "r" ? "relation" : "node";
  return `https://www.openstreetmap.org/${kind}/${id.slice(1)}`;
}

export interface CameraView {
  set: CameraSet;
  colors: string[];
  points: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      id: number;
      properties: { op: number; mk: number };
      geometry: { type: "Point"; coordinates: [number, number] };
    }[];
  };
  wedges: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      properties: { op: number; mk: number };
      geometry: { type: "Polygon"; coordinates: [number, number][][] };
    }[];
  };
  /** Cameras per operator, citywide, in the set's operator order. */
  byOperator: number[];
}

export function cameraView(set: CameraSet): CameraView {
  const points: CameraView["points"]["features"] = [];
  const wedges: CameraView["wedges"]["features"] = [];
  set.cameras.forEach((c, i) => {
    points.push({
      type: "Feature",
      id: i,
      properties: { op: c[3], mk: c[4] },
      geometry: { type: "Point", coordinates: [c[0], c[1]] },
    });
    if (c[2] != null)
      wedges.push({
        type: "Feature",
        properties: { op: c[3], mk: c[4] },
        geometry: { type: "Polygon", coordinates: [wedge(c[0], c[1], c[2])] },
      });
  });
  const byOperator = set.operators.map((_, i) => set.cameras.filter((c) => c[3] === i).length);
  return {
    set,
    colors: operatorColors(set.operators),
    points: { type: "FeatureCollection", features: points },
    wedges: { type: "FeatureCollection", features: wedges },
    byOperator,
  };
}

/** Metres between two points, on the flat map (good to a few metres across the city). */
export const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * M_LON, (a[1] - b[1]) * M_LAT);

/** Cameras within `radius` metres of a point, nearest first, with their distance. */
export function camerasNear(set: CameraSet, at: [number, number], radius: number): { row: CameraRow; m: number }[] {
  return set.cameras
    .map((row) => ({ row, m: metres(at, [row[0], row[1]]) }))
    .filter((x) => x.m <= radius)
    .sort((a, b) => a.m - b.m);
}

/** Cameras per operator inside places at one level (several ids are summed), or undefined when the set has no such level. */
export function countsIn(
  set: CameraSet,
  level: "borough" | "tract" | "nta" | "zip",
  ids: readonly string[],
): number[] | undefined {
  const by = set[level];
  if (!by) return undefined;
  const out = set.operators.map(() => 0);
  for (const id of ids) (by[id] ?? []).forEach((n, i) => (out[i] = (out[i] ?? 0) + n));
  return out;
}

/** Per operator, tallied over rows. */
export const tally = (set: CameraSet, rows: readonly CameraRow[]) =>
  set.operators.map((_, i) => rows.filter((r) => r[3] === i).length);

/** The neighborhoods with the most mapped readers. */
export function topNtas(by: Record<string, number[]>, places: Pick<Places, "nta">, k = 6) {
  return Object.entries(by)
    .map(([id, ops]) => ({ id, name: places.nta[id]?.[0] ?? id, n: ops.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, k);
}

/** Cameras per maker over rows, most first; "Not recorded" and "unknown" fold into one line, last. */
export function makersOf(set: CameraSet, rows: readonly CameraRow[]): { name: string; n: number }[] {
  const by = new Map<string, number>();
  for (const r of rows) {
    const raw = set.makers[r[4]];
    const name = !raw || /^(not recorded|unknown)$/i.test(raw) ? "Not recorded" : raw;
    by.set(name, (by.get(name) ?? 0) + 1);
  }
  return [...by].map(([name, n]) => ({ name, n })).sort((a, b) => (a.name === "Not recorded" ? 1 : b.name === "Not recorded" ? -1 : b.n - a.n));
}

/** The makers a question names, as indexes into the set's makers: Flock's for "flock cameras". */
export const makersAsked = (set: Pick<CameraSet, "makers">, q: string) =>
  asksFlock(q) ? set.makers.flatMap((m, i) => (/flock/i.test(m) ? [i] : [])) : [];

/** "Flock cameras", "deflock": the question names Flock Safety's readers. */
export const asksFlock = (q: string) => /\b(de)?flock\b/i.test(q);
/** "Surveillance cameras", "security cameras", "CCTV": wider than what the set maps. */
export const asksAllCameras = (q: string) => /\b(surveillance|security|cctv)\b/i.test(q);
