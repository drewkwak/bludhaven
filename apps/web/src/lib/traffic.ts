// NYC DOT's live traffic cameras: the compact list the Worker serves at /live/trafficcams, the map
// points, and the nearest camera to a place. Pure, so tests and the server share it.
import { m as msg } from "../paraglide/messages.js";

/** One camera as DOT's list has it (only the fields read here). */
export interface UpstreamCam {
  id?: unknown;
  name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  area?: unknown;
  isOnline?: unknown;
}

/** [lon, lat, name, borough, id, online]. */
export type TrafficCam = [number, number, string, string, string, boolean];

export interface TrafficCamsFile {
  cams: TrafficCam[];
  /** When the list was read from DOT. */
  asOf: string;
}

export const LIVE_PATH = "/live/trafficcams";
/** The still a camera serves now, through this site. */
export const stillUrl = (id: string, tick: number) => `${LIVE_PATH}/${id}.jpg?t=${tick}`;

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

/** DOT's list, cut to what the map needs; cameras outside the city's box are dropped. */
export function compactCams(raw: readonly UpstreamCam[], asOf: string): TrafficCamsFile {
  const cams: TrafficCam[] = [];
  for (const c of raw) {
    const lat = Number(c.latitude),
      lon = Number(c.longitude);
    if (typeof c.id !== "string" || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < 40.45 || lat > 40.95 || lon < -74.3 || lon > -73.65) continue;
    const name = (typeof c.name === "string" ? c.name : "").replace(/\s+/g, " ").trim() || "Traffic camera";
    const online = c.isOnline === true || String(c.isOnline).toLowerCase() === "true";
    cams.push([r5(lon), r5(lat), name, (typeof c.area === "string" ? c.area : "").trim(), c.id, online]);
  }
  return { cams, asOf };
}

/** DOT's names use "@" between streets ("Atlantic Ave @ Flatbush Ave"): read it as "at". */
// DOT types some names in capitals ("MADISON @ 34 ST"): street words read in title case, while
// short names people say as letters (FDR, BQE) stay as they are.
const SUFFIX = new Set(["ST", "AVE", "AV", "RD", "PL", "DR", "PKWY", "BLVD", "EXPY", "HWY", "BR", "TPKE", "SQ", "LN", "TER", "BRG", "BRDG", "PLZ", "CT", "WAY"]);
const word = (w: string) =>
  /^[A-Z]+$/.test(w) && (w.length > 3 || SUFFIX.has(w)) ? w[0] + w.slice(1).toLowerCase() : w;

// Some names carry DOT's own codes and shorthand ("C4-WST-07-Med_at_W_23rd_St", "Lincoln Tun
// Approach(Bet 9Ave & 10Ave) at W31 ST"): drop the code, and space and spell out the shorthand.
export function camTitle(name: string) {
  return name
    .replace(/&amp;/g, "&")
    .replace(/_/g, " ")
    .replace(/^[A-Z]\d*-[A-Z]+-\d+(-[A-Za-z]+)?\s+(@\s*|at\s+)?/, "")
    .replace(/(\S)\(/g, "$1 (")
    .replace(/\bBet\b\.?/g, "between")
    .replace(/\bTun\b\.?/g, "Tunnel")
    .replace(/\b(\d+)(Ave?|AVE?|St|ST|Rd|RD|Pl|PL)\b/g, "$1 $2")
    .replace(/\b([NSEW])\.?(\d)/g, "$1 $2")
    .replace(/\s*@\s*/g, " at ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\/\s*/g, " / ")
    .replace(/[A-Za-z]+/g, word);
}

/** Metres between two points (equirectangular, fine within the city). */
export function metres(a: [number, number], b: [number, number]) {
  const kx = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * kx, a[1] - b[1]) * 111_320;
}

/** The nearest working cameras to a point, within `within` metres, nearest first. */
export function nearestCams(cams: readonly TrafficCam[], at: [number, number], n = 1, within = 1200) {
  return cams
    .filter((c) => c[5])
    .map((c) => ({ cam: c, m: metres(at, [c[0], c[1]]) }))
    .filter((x) => x.m <= within)
    .sort((a, b) => a.m - b.m)
    .slice(0, n);
}

/** The map's points: one feature per camera, id = its index in the list. */
export function camPoints(cams: readonly TrafficCam[]) {
  return {
    type: "FeatureCollection" as const,
    features: cams.map((c, i) => ({
      type: "Feature" as const,
      id: i,
      properties: { on: c[5] ? 1 : 0 },
      geometry: { type: "Point" as const, coordinates: [c[0], c[1]] },
    })),
  };
}

/** "120 m" or "1.1 km", and the walk at about 80 m a minute. */
export function awayText(m: number) {
  return msg.app_cam_away_walk({ d: distance(m), min: Math.max(1, Math.round(m / 80)) });
}

/** "120 m away", without the walk. */
export const awayShort = (m: number) => msg.app_cam_away({ d: distance(m) });

const distance = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
