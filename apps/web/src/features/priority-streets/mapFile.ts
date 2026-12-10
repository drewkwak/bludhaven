// The priority streets' map file (public/priority-streets.json): each corridor's lines and each
// corner as whole-number steps of 1e-5 degrees from a corner of the city, which keeps the file small.
// Read into GeoJSON for the map's priority layer (RentMap.setPriority).

interface MapFile {
  origin: [number, number];
  scale: number;
  /** Board key, street, the stretch's from and to streets (blank at the district line), then each line as x0, y0, x1, y1, … */
  lines: [string, string, string, string, number[][]][];
  /** Board key, the corner's streets, 1 when matched surely, x, y. */
  corners: [string, string, 0 | 1, number, number][];
}

export const isFile = (x: unknown): x is MapFile =>
  typeof x === "object" && x !== null && "lines" in x && "corners" in x && "origin" in x && "scale" in x;

/** The file as GeoJSON: lines with their street (`s`), its ends (`f`, `t`) and board (`b`), points with their name (`n`) and surety (`k`). */
export function toGeoJSON(f: MapFile) {
  const [x0, y0] = f.origin;
  const at = (x: number, y: number) => [x0 + x / f.scale, y0 + y / f.scale];
  const pairs = (flat: number[]) =>
    Array.from({ length: flat.length / 2 }, (_, i) => at(flat[2 * i] ?? 0, flat[2 * i + 1] ?? 0));
  return {
    type: "FeatureCollection" as const,
    features: [
      ...f.lines.map(([b, s, from, to, lines]) => ({
        type: "Feature" as const,
        properties: { b, s, f: from, t: to },
        geometry: { type: "MultiLineString" as const, coordinates: lines.map(pairs) },
      })),
      ...f.corners.map(([b, n, k, x, y]) => ({
        type: "Feature" as const,
        properties: { b, n, k },
        geometry: { type: "Point" as const, coordinates: at(x, y) },
      })),
    ],
  };
}

/** Fetches and reads the file; null when it can't be had. */
export async function loadPriorityMap() {
  const r = await fetch("/priority-streets.json").catch(() => null);
  const x: unknown = r?.ok === true ? await r.json().catch(() => null) : null;
  return isFile(x) ? toGeoJSON(x) : null;
}
