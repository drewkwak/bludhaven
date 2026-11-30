// The old /park links' point (routes/park redirects them to the street cleaning map).

/** A point inside New York City, or undefined. */
export function parseAt(raw: unknown): [number, number] | undefined {
  if (typeof raw !== "string") return undefined;
  const m = /^(-7[34]\.\d{1,6}),(40\.\d{1,6})$/.exec(raw);
  if (!m) return undefined;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return lon > -74.27 && lon < -73.68 && lat > 40.49 && lat < 40.92 ? [lon, lat] : undefined;
}
