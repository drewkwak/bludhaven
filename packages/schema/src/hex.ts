// C13: hex bins for event datasets (ADR 0019). Pointy-top hexagons laid out in Web Mercator metres, so every cell
// is the same size on screen at any zoom and needs no projection library. A cell is its axial
// (q, r) pair; the pipeline and the browser share these functions, so a cell id means the same
// polygon in both. No H3: it would add a dependency for a grid only this app reads.

const R_EARTH = 6378137;
/** Ground metres per Mercator metre at NYC's latitude (cos 40.7°). Cell sizes are named in ground metres. */
export const NYC_SCALE = Math.cos((40.7 * Math.PI) / 180);
const SQRT3 = Math.sqrt(3);

export const mercX = (lon: number) => (R_EARTH * lon * Math.PI) / 180;
export const mercY = (lat: number) => R_EARTH * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const lonOf = (x: number) => (x / R_EARTH) * (180 / Math.PI);
const latOf = (y: number) => (2 * Math.atan(Math.exp(y / R_EARTH)) - Math.PI / 2) * (180 / Math.PI);

/** Circumradius in Mercator metres for a cell `width` ground metres across its flat sides. */
export const radiusFor = (width: number) => width / SQRT3 / NYC_SCALE;

/** The cell holding a point, by cube rounding of fractional axial coordinates. */
export function cellOf(lon: number, lat: number, R: number): [number, number] {
  const x = mercX(lon), y = mercY(lat);
  const fq = ((SQRT3 / 3) * x - y / 3) / R;
  const fr = ((2 / 3) * y) / R;
  const fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q, r];
}

/** The cell's centre as [lon, lat]. */
export function centerOf(q: number, r: number, R: number): [number, number] {
  const x = R * SQRT3 * (q + r / 2);
  const y = R * 1.5 * r;
  return [lonOf(x), latOf(y)];
}

/** The closed ring of a cell, shrunk by `inset` (0..1) so neighbours read as separate tiles. */
export function ringOf(q: number, r: number, R: number, inset = 0): [number, number][] {
  const x = R * SQRT3 * (q + r / 2);
  const y = R * 1.5 * r;
  const k = R * (1 - inset);
  const ring: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    ring.push([lonOf(x + k * Math.cos(a)), latOf(y + k * Math.sin(a))]);
  }
  ring.push(ring[0]!);
  return ring;
}

/**
 * A published hex file: cells relative to an origin cell, so the numbers stay small. `n` holds one
 * count per cell per period (row-major: cell 0's periods, then cell 1's).
 */
export interface HexFile {
  /** Ground width of a cell in metres. */
  width: number;
  q0: number;
  r0: number;
  periods: string[];
  /** [dq, dr] per cell, flattened. */
  cells: number[];
  n: number[];
}

/** Bin [lon, lat, count, period index] rows into a hex file. */
export function binHex(rows: Iterable<[number, number, number, number]>, width: number, periods: string[]): HexFile {
  const R = radiusFor(width);
  const P = periods.length;
  const acc = new Map<string, { q: number; r: number; n: number[] }>();
  for (const [lon, lat, n, p] of rows) {
    if (!(n > 0) || p < 0 || p >= P) continue;
    const [q, r] = cellOf(lon, lat, R);
    const key = `${q},${r}`;
    let c = acc.get(key);
    if (!c) acc.set(key, (c = { q, r, n: Array.from({ length: P }, () => 0) }));
    c.n[p]! += n;
  }
  const list = [...acc.values()].sort((a, b) => a.r - b.r || a.q - b.q);
  const q0 = Math.min(...list.map((c) => c.q)), r0 = Math.min(...list.map((c) => c.r));
  return {
    width, q0: list.length ? q0 : 0, r0: list.length ? r0 : 0, periods,
    cells: list.flatMap((c) => [c.q - q0, c.r - r0]),
    n: list.flatMap((c) => c.n.map((v) => Math.round(v))),
  };
}

/** Cells as GeoJSON, with the count of the chosen periods summed into `v` and the cell index as id. */
export function hexFeatures(f: HexFile, periods: number[] | "all", inset = 0.08) {
  const R = radiusFor(f.width);
  const P = f.periods.length;
  const pick = periods === "all" ? f.periods.map((_, i) => i) : periods;
  const features = [];
  for (let i = 0; i < f.cells.length / 2; i++) {
    let v = 0;
    for (const p of pick) v += f.n[i * P + p] ?? 0;
    const q = f.cells[2 * i]! + f.q0, r = f.cells[2 * i + 1]! + f.r0;
    features.push({ type: "Feature" as const, id: i, properties: { v }, geometry: { type: "Polygon" as const, coordinates: [ringOf(q, r, R, inset)] } });
  }
  return { type: "FeatureCollection" as const, features };
}
