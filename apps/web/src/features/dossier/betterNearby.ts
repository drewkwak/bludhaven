// "Better nearby" (home report): similar rental buildings within about a ten-minute walk that clearly
// do better on the things the headlines rank, read from the buildings set's nearby grid (one file per
// cell about a kilometre across; packages/pipeline/src/buildings/nearby.ts writes it with the same cell
// rule). Server only. Shown only when the difference is real: this building has a poor record, worse than
// most similar buildings within the walk, and at least three of them have half its violations per home, no
// open hazards and no rats.
import { walkMinutes } from "../../lib/subway";

export const NEARBY_DLAT = 0.01;
export const NEARBY_DLON = 0.013;
export const nearbyCell = (lon: number, lat: number) =>
  `${Math.floor(lat / NEARBY_DLAT)}_${Math.floor(-lon / NEARBY_DLON)}`;

/** [bbl, address, lon, lat, homes, stabilized units, HPD violations in 36 months, open class C, failed rat inspections in 36 months, year built] */
export type NearbyRow = [string, string | null, number, number, number, number, number, number, number, number | null];

/** The nine cells around a point: the walk radius (about 640 m) never reaches past them. */
export function cellsAround(lon: number, lat: number): string[] {
  const y = Math.floor(lat / NEARBY_DLAT),
    x = Math.floor(-lon / NEARBY_DLON);
  const out: string[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(`${y + dy}_${x + dx}`);
  return out;
}

/** Metres between two points, flat-earth (fine at this scale). */
export function metres(a: [number, number], b: [number, number]) {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 111_320 * k, (a[1] - b[1]) * 110_540);
}

/** Straight-line metres reachable in ten minutes at 80 m a minute, streets a quarter longer. */
export const WALK_M = 640;

export interface Better {
  bbl: string;
  address: string;
  walkMin: number;
  homes: number;
  /** HPD violations per 100 homes over three years, here and there. */
  per100: number;
  stabilized: boolean;
}

export interface Here {
  bbl: string;
  at: [number, number];
  homes: number;
  /** HPD violations in the last 36 months. */
  hpd: number;
  openC: number;
  rats: number;
  stabilized: boolean;
}

/** What this building is worse at than most similar ones nearby, and against how many. */
export interface BetterVs {
  kind: "violations" | "hazards";
  pct: number;
  peers: number;
}

const per100 = (n: number, homes: number) => (n * 100) / Math.max(homes, 1);

/** Similar buildings nearby it must outrank before the list shows: fewer can't say "worse than most". */
const MIN_PEERS = 8;

/**
 * Up to `max` better buildings, nearest first; empty when this one's record is fine, no worse than most
 * similar buildings around it, or too few do better. `vs` says what it's worse at, against how many.
 */
export function betterNearby(
  here: Here,
  rows: NearbyRow[],
  max = 5,
): { here: number; list: Better[]; vs?: BetterVs } {
  const mine = per100(here.hpd, here.homes);
  const none = { here: Math.round(mine), list: [] as Better[] };
  // Poor on its own terms: a lot of violations per home, several open hazards, or rats more than once.
  const poor = mine >= 50 || (here.openC >= 3 && here.openC * 20 >= here.homes) || here.rats >= 2;
  if (here.homes < 6 || !poor) return none;
  const lo = Math.max(6, here.homes / 3),
    hi = here.homes * 3;
  const peers = rows
    .filter((r) => r[0] !== here.bbl && r[4] >= lo && r[4] <= hi)
    .map((r) => ({ r, d: metres(here.at, [r[2], r[3]]), p: per100(r[6], r[4]) }))
    .filter(({ d }) => d <= WALK_M);
  if (peers.length < MIN_PEERS) return none;
  // And poor for its area: in a neighbourhood where most buildings look like this one, "better nearby" isn't news.
  const worseV = peers.filter(({ p }) => p < mine).length / peers.length;
  const worseC = here.openC > 0 ? peers.filter(({ r }) => r[7] < here.openC).length / peers.length : 0;
  const vs: BetterVs | null =
    worseV >= 0.75
      ? { kind: "violations", pct: Math.floor(worseV * 100), peers: peers.length }
      : worseC >= 0.9
        ? { kind: "hazards", pct: Math.floor(worseC * 100), peers: peers.length }
        : null;
  if (!vs) return none;
  const list = peers
    .filter(({ r, p }) => r[7] === 0 && r[8] === 0 && p <= mine / 2 && mine - p >= 5)
    // Stabilized like this one first, then nearest.
    .sort((a, b) => Number(b.r[5] > 0 === here.stabilized) - Number(a.r[5] > 0 === here.stabilized) || a.d - b.d)
    .map(({ r, d, p }) => ({
      bbl: r[0],
      address: r[1] ?? r[0],
      walkMin: walkMinutes(d),
      homes: r[4],
      per100: Math.round(p),
      stabilized: r[5] > 0,
    }));
  return list.length >= 3 ? { here: Math.round(mine), list: list.slice(0, max), vs } : none;
}
