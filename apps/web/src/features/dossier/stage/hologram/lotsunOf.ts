// One lot's sun worked out ahead (the lotsun set), the way the 3D view's worker works it out: the
// pipeline runs this; the page only reads the stored form (lotsun.ts).
import type { FootCell } from "@bludhaven/schema/footprints";
import { toLotSun, type LotSun, type LotSunDays } from "./lotsun";
import { buildScene, cellsAround, ring } from "./scene";
import { sunWork } from "./sunwork";

/** The footprint cells a lot's sun needs: the 3 × 3 its scene is built from, and the ring around them for far shadows. */
export const lotSunCells = (lon: number, lat: number) => ({
  inner: cellsAround(lon, lat),
  outer: ring(lon, lat, 2, 2),
});

/** One lot's sun, the way the 3D view's worker works it out; null when no building stands on the lot. */
export function lotSunOf(
  inner: readonly FootCell[],
  outer: readonly FootCell[],
  lot: { bbl: string; lon: number; lat: number; floors: number | null },
  days: LotSunDays,
): LotSun | null {
  const scene = buildScene(inner, { ...lot, open: [] });
  if (!scene) return null;
  const work = sunWork(scene, inner, { lat: lot.lat, lon: lot.lon });
  work.more(outer);
  const b = work.brief(days.winter, days.summer);
  return b && b.hours.length ? toLotSun(b) : null;
}
