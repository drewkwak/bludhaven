// "Better nearby" rental buildings within a 10-minute walk from the buildings nearby grid.
import { walkMinutes } from "../../lib/subway";

export const NEARBY_DLAT = 0.01, NEARBY_DLON = 0.013, WALK_M = 640;
export const nearbyCell = (lon: number, lat: number) => `${Math.floor(lat / NEARBY_DLAT)}_${Math.floor(-lon / NEARBY_DLON)}`;
export type NearbyRow = [string, string | null, number, number, number, number, number, number, number, number | null];

export function cellsAround(lon: number, lat: number): string[] {
  const y = Math.floor(lat / NEARBY_DLAT), x = Math.floor(-lon / NEARBY_DLON), out: string[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(`${y + dy}_${x + dx}`);
  return out;
}

export function metres(a: [number, number], b: [number, number]) {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 111_320 * k, (a[1] - b[1]) * 110_540);
}

export interface Better { bbl: string; address: string; walkMin: number; homes: number; per100: number; stabilized: boolean }
export interface Here { bbl: string; at: [number, number]; homes: number; hpd: number; openC: number; rats: number; stabilized: boolean }
export interface BetterVs { kind: "violations" | "hazards"; pct: number; peers: number }

const per100 = (n: number, homes: number) => (n * 100) / Math.max(homes, 1);

export function betterNearby(here: Here, rows: NearbyRow[], max = 5): { here: number; list: Better[]; vs?: BetterVs } {
  const mine = per100(here.hpd, here.homes), none = { here: Math.round(mine), list: [] as Better[] };
  if (here.homes < 6 || !(mine >= 50 || (here.openC >= 3 && here.openC * 20 >= here.homes) || here.rats >= 2)) return none;
  const lo = Math.max(6, here.homes / 3), hi = here.homes * 3;
  const peers = rows
    .filter((r) => r[0] !== here.bbl && r[4] >= lo && r[4] <= hi)
    .map((r) => ({ r, d: metres(here.at, [r[2], r[3]]), p: per100(r[6], r[4]) }))
    .filter(({ d }) => d <= WALK_M);
  if (peers.length < 8) return none;
  const worseV = peers.filter(({ p }) => p < mine).length / peers.length;
  const worseC = here.openC > 0 ? peers.filter(({ r }) => r[7] < here.openC).length / peers.length : 0;
  const vs: BetterVs | null =
    worseV >= 0.75 ? { kind: "violations", pct: Math.floor(worseV * 100), peers: peers.length }
      : worseC >= 0.9 ? { kind: "hazards", pct: Math.floor(worseC * 100), peers: peers.length } : null;
  if (!vs) return none;
  const list = peers
    .filter(({ r, p }) => r[7] === 0 && r[8] === 0 && p <= mine / 2 && mine - p >= 5)
    .sort((a, b) => Number(b.r[5] > 0 === here.stabilized) - Number(a.r[5] > 0 === here.stabilized) || a.d - b.d)
    .map(({ r, d, p }) => ({ bbl: r[0], address: r[1] ?? r[0], walkMin: walkMinutes(d), homes: r[4], per100: Math.round(p), stabilized: r[5] > 0 }));
  return list.length >= 3 ? { here: Math.round(mine), list: list.slice(0, max), vs } : none;
}
