// The nearby grid (files.nearby): every rental building (6+ homes) in cells about a kilometre across,
// with the few numbers the home report compares, so a building page can name similar buildings within
// a ten-minute walk that do better, by reading the nine cells around it instead of every block file.
// The web side (apps/web/src/features/dossier/betterNearby.ts) uses the same cell rule.

/** Cell size in degrees: 0.01 of latitude and 0.013 of longitude are each about 1.1 km in New York. */
export const NEARBY_DLAT = 0.01;
export const NEARBY_DLON = 0.013;
export const NEARBY_MIN_HOMES = 6;

export const nearbyCell = (lon: number, lat: number) =>
  `${Math.floor(lat / NEARBY_DLAT)}_${Math.floor(-lon / NEARBY_DLON)}`;

/** One building: [bbl, address, lon, lat, homes, stabilized units on the latest bill, HPD violations in 36 months, open class C, rat inspections failed in 36 months, year built]. */
export type NearbyRow = [string, string | null, number, number, number, number, number, number, number, number | null];

export interface NearbyLot {
  bbl: string;
  a: string | null;
  lon: number;
  lat: number;
  u: number;
  rs: number | null;
  hpd: number | null;
  c: number | null;
  rats: number | null;
  y: number | null;
}

/** Lots grouped by cell, rounded to about a metre. */
export function nearbyCells(lots: NearbyLot[]): Map<string, NearbyRow[]> {
  const out = new Map<string, NearbyRow[]>();
  for (const l of lots) {
    if (l.u < NEARBY_MIN_HOMES || !Number.isFinite(l.lon) || !Number.isFinite(l.lat)) continue;
    const k = nearbyCell(l.lon, l.lat);
    const row: NearbyRow = [
      l.bbl,
      l.a,
      Math.round(l.lon * 1e5) / 1e5,
      Math.round(l.lat * 1e5) / 1e5,
      l.u,
      l.rs ?? 0,
      l.hpd ?? 0,
      l.c ?? 0,
      l.rats ?? 0,
      l.y || null,
    ];
    const list = out.get(k);
    if (list) list.push(row);
    else out.set(k, [row]);
  }
  return out;
}
