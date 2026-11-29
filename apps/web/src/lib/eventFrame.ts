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
  categories: Category[];
  cat?: string;
  catLabel?: string;
  /** Every year the cube has, oldest first, and which one is partial (to date). */
  years: number[];
  partial?: number;
}

const classOf = (v: number, breaks: readonly number[]) => {
  let k = 0;
  while (k < breaks.length && v >= breaks[k]!) k++;
  return k;
};

export interface Category { key: string; label: string; total: number }

/** `level` asks for a coarser cube (a joined view at ZIP codes); the finest cube is the default. */
export async function eventFrame(m: DatasetManifest, wantYear: number, cat?: string, level?: string): Promise<EventFrame | undefined> {
  const head = (level && m.cubes[`${m.dataset}.${level}.2020`]) || headlineCube(m);
  if (!head) return undefined;
  const headName = Object.entries(m.cubes).find(([, v]) => v === head)![0];
  const cats = ((m.headline as { categories?: Category[] } | undefined)?.categories ?? []);
  const catOk = cat && cats.some((x) => x.key === cat) ? cat : undefined;
  const catName = catOk ? `${headName}.${catOk}` : undefined;
  const c = (catName && m.cubes[catName]) || head;
  const ys = Object.keys(c.periods).map(Number).sort((a, b) => a - b);
  if (!ys.length) return undefined;
  // The latest full year at or before the map's year (the current year is partial).
  const full = ys.filter((y) => !c.periods[y]?.includes("to date"));
  const pool = full.length ? full : ys;
  const year = pool.filter((y) => y <= wantYear).pop() ?? pool[pool.length - 1]!;
  // Headline cubes have per-year slices; category cubes are series only.
  const slice = c.slices[year];
  const path = slice ? (slice.nominal ?? Object.values(slice)[0]!) : (c.series.nominal ?? Object.values(c.series)[0]!);
  const [ids, cube] = await Promise.all([loadIds(c.ids), loadCube(path)]);
  const y = cube.years.find((x) => x.year === year) ?? cube.years[0]!;
  const unitKey = c.unit;
  const bk = m.breaks[c.level]?.amount ?? {};
  const cubeBreaks = (m.headline as { cubeBreaks?: Record<string, number[]> } | undefined)?.cubeBreaks;
  const breaks = ((catName && cubeBreaks?.[catName]) || bk[unitKey] || Object.values(bk)[0] || []) as readonly number[];
  const scale = c.scale ?? 1;
  const areas: Area[] = ids.map((_, i) => {
    const raw = y.value[i]!;
    const value = raw === NO_VALUE ? null : raw * scale;
    return {
      value, moe: null, top: false, xw: (y.flags[i]! & CubeFlag.crosswalked) !== 0, change: null, changeMoe: null, clear: false,
      k: value == null || value === 0 ? -1 : classOf(value, breaks),
    };
  });
  return { dataset: m.dataset, level: c.level as EventFrame["level"], year, period: c.periods[year] ?? String(year), frame: { ids, areas, breaks }, unit: c.measure,
    categories: cats, cat: catOk, catLabel: cats.find((x) => x.key === catOk)?.label, years: ys, partial: ys.find((y) => c.periods[y]?.includes("to date")) };
}
