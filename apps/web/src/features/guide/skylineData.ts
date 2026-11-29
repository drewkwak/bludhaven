// The Skyline's numbers (ADR 0027): 311 requests this year, by ZIP code, from the published cube,
// placed at each ZIP's center and named after the nearest neighborhood. One small cube (a few
// hundred bytes) and the places file the home page already loads.
import type { DatasetManifest, RootManifest } from "@bludhaven/schema";
import { NO_VALUE } from "@bludhaven/schema";
import { loadCube, loadIds, loadManifest, type Places } from "../../lib/data";

export interface Column {
  zip: string;
  count: number;
  lon: number;
  lat: number;
  /** The nearest neighborhood's name, so a ZIP reads as a place. */
  near: string;
}

export interface SkylineData {
  year: number;
  /** The last day the data covers, e.g. "Nov 28". */
  through?: string;
  total: number;
  /** Busiest first. */
  columns: Column[];
}

/** The nearest neighborhood center to a point (plain distance; the city is small enough). */
export function nearest(nta: Places["nta"], lon: number, lat: number): string {
  let best = "";
  let d = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const [name, , x, y] of Object.values(nta)) {
    const e = ((x - lon) * k) ** 2 + (y - lat) ** 2;
    if (e < d) {
      d = e;
      best = name;
    }
  }
  return best;
}

/** Turns one year's cube values into columns: real counts (value × scale), busiest first. */
export function columnsOf(ids: string[], values: ArrayLike<number>, scale: number, places: Places): Column[] {
  const out: Column[] = [];
  ids.forEach((zip, i) => {
    const v = values[i];
    const at = places.zip?.[zip];
    if (v === undefined || v === NO_VALUE || v <= 0 || !at) return;
    out.push({ zip, count: v * scale, lon: at[0], lat: at[1], near: nearest(places.nta, at[0], at[1]) });
  });
  return out.sort((a, b) => b.count - a.count);
}

export async function loadSkyline(
  root: RootManifest,
  inline: Record<string, DatasetManifest>,
  places: Places,
): Promise<SkylineData | undefined> {
  const m = await loadManifest(root, inline, "311");
  const c = m?.cubes["311.zip.2020"];
  if (!m || !c?.slices) return undefined;
  const year = Math.max(...Object.keys(c.slices).map(Number));
  const path = c.slices[year]?.nominal;
  if (!path || !c.ids) return undefined;
  const [ids, cube] = await Promise.all([loadIds(c.ids), loadCube(path)]);
  const values = cube.years.find((y) => y.year === year)?.value;
  if (!values) return undefined;
  const columns = columnsOf(ids, values, c.scale ?? 1, places);
  const w = m.watermark ? new Date(m.watermark) : undefined;
  const through =
    w && w.getUTCFullYear() === year
      ? w.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
      : undefined;
  return { year, through, total: columns.reduce((a, x) => a + x.count, 0), columns };
}
