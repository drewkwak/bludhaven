// Area files: a citywide point set split over a fixed grid, so a server answering for one address
// reads one small file instead of the whole set. A cell's file holds every row within the set's
// reach of any point in the cell, so a lookup that looks no farther than the reach needs only the
// file of the cell the address falls in. Shared by the pipeline (writer) and the web app (reader).
//
// Published layout: manifest `files.areas` is a directory; `${areas}${areaKey(lon, lat)}.json` is one
// AreaFile. A cell with nothing in reach has no file (a 404 reads as "none nearby").

/** Cell size in degrees, [lon, lat]: about 2.5 km by 2.5 km in New York. */
export const AREA_DEG = [0.03, 0.0225] as const;
/** Metres per degree of latitude, and of longitude at New York's latitude (40.7°). */
const M_LAT = 111_320;
const M_LON = 111_320 * Math.cos((40.7 * Math.PI) / 180);

export interface AreaFile<T> {
  v: 1;
  /** How far the rows reach past the cell, metres: lookups farther than this need the whole set. */
  reach: number;
  rows: T[];
}

const ix = (lon: number) => Math.floor(lon / AREA_DEG[0]);
const iy = (lat: number) => Math.floor(lat / AREA_DEG[1]);
const key = (x: number, y: number) => `${x}_${y}`;

/** The cell a point falls in. */
export const areaKey = (lon: number, lat: number) => key(ix(lon), iy(lat));

/** Every cell with some point within `reach` metres of [lon, lat] (a box test, so a few extra at corners). */
export function areasNear(lon: number, lat: number, reach: number): string[] {
  // 2% slack covers the small differences between distance formulas.
  const dx = (reach * 1.02) / M_LON,
    dy = (reach * 1.02) / M_LAT;
  const out: string[] = [];
  for (let x = ix(lon - dx); x <= ix(lon + dx); x++)
    for (let y = iy(lat - dy); y <= iy(lat + dy); y++) out.push(key(x, y));
  return out;
}

/** Rows grouped into area files: each row goes to every cell within `reach` of it. Order within a file follows `rows`. */
export function splitAreas<T>(
  rows: readonly T[],
  at: (row: T) => readonly [number, number] | null,
  reach: number,
): Map<string, AreaFile<T>> {
  const out = new Map<string, AreaFile<T>>();
  for (const r of rows) {
    const p = at(r);
    if (!p) continue;
    for (const k of areasNear(p[0], p[1], reach)) {
      let f = out.get(k);
      if (!f) out.set(k, (f = { v: 1, reach, rows: [] }));
      f.rows.push(r);
    }
  }
  return out;
}

/** How far each split set's area files reach, metres: the farthest any server lookup looks. */
export const AREA_REACH = {
  /** The nearest open restroom a building names. */
  restrooms: 2000,
  /** The nearest schools of a level a lot isn't zoned for. */
  schools: 2000,
  /** Above-ground track within earshot of a building. */
  track: 150,
} as const;

/**
 * The schools set by community school district (manifest `files.districts`): a DBN's first two
 * characters. A zoned school outside the address's area file is read from its district's file.
 */
export const schoolDistrict = (dbn: string) => dbn.slice(0, 2);

/**
 * The subway index without its track cells (manifest `files.core`); the cells are in the
 * `files.track` area files, and a reader puts the two back together for one address.
 */
export const SUBWAY_CORE = "core";
