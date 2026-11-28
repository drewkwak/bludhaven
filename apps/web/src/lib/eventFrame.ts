// When a question is about a dataset and not rent ("crime in bushwick"), that dataset colors the
// map: its yearly count per area, in the count ramp, at the finest level it has.
import { CubeFlag, NO_VALUE, type DatasetManifest } from "@bludhaven/schema";
import { headlineCube, loadCube, loadIds } from "./data";
import type { Area, Frame } from "./view";

export interface EventFrame {
  dataset: string;
  level: "tract" | "nta" | "zip";
  year: number;
  period: string;
  frame: Frame;
  unit: string;
}

const classOf = (v: number, breaks: readonly number[]) => {
  let k = 0;
  while (k < breaks.length && v >= breaks[k]!) k++;
  return k;
};

export async function eventFrame(m: DatasetManifest, wantYear: number): Promise<EventFrame | undefined> {
  const c = headlineCube(m);
  if (!c) return undefined;
  const ys = Object.keys(c.slices).map(Number).sort((a, b) => a - b);
  if (!ys.length) return undefined;
  // The latest full year at or before the map's year (the current year is partial).
  const full = ys.filter((y) => !c.periods[y]?.includes("to date"));
  const pool = full.length ? full : ys;
  const year = pool.filter((y) => y <= wantYear).pop() ?? pool[pool.length - 1]!;
  const path = c.slices[year]!.nominal ?? Object.values(c.slices[year]!)[0]!;
  const [ids, cube] = await Promise.all([loadIds(c.ids), loadCube(path)]);
  const y = cube.years[0]!;
  const unitKey = c.unit;
  const bk = m.breaks[c.level]?.amount ?? {};
  const breaks = (bk[unitKey] ?? Object.values(bk)[0] ?? []) as readonly number[];
  const scale = c.scale ?? 1;
  const areas: Area[] = ids.map((_, i) => {
    const raw = y.value[i]!;
    const value = raw === NO_VALUE ? null : raw * scale;
    return {
      value, moe: null, top: false, xw: (y.flags[i]! & CubeFlag.crosswalked) !== 0, change: null, changeMoe: null, clear: false,
      k: value == null || value === 0 ? -1 : classOf(value, breaks),
    };
  });
  return { dataset: m.dataset, level: c.level as EventFrame["level"], year, period: c.periods[year] ?? String(year), frame: { ids, areas, breaks }, unit: c.measure };
}
