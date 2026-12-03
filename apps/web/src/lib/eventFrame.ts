// When a question is about a dataset and not rent ("crime in bushwick"), that dataset colors the
// map: its yearly count per area, in the count ramp, at the finest level it has.
import { m as msg } from "../paraglide/messages.js";
import { caveats, CubeFlag, NO_VALUE, rankable, rankableAt, type DatasetManifest, type QualityIssue } from "@bludhaven/schema";
import { headlineCube, loadCube, loadIds } from "./data";
import { catName as catNameOf } from "./catNames";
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
  /** Set when the map shows change since a baseline year instead of counts. */
  change?: { from: number; fromPeriod: string; breaks: readonly number[] };
  /** Set when the asked year is before the dataset's first: nothing is drawn, and this is its first year. */
  before?: number;
  /** Full years a baseline can be. */
  fullYears: number[];
  /** False when the source is too coarse to rank at this level (C13 rank_levels). */
  rankable: boolean;
  /** What the quality step says an answer about this measure should mention (C13), most severe first. */
  caveats: QualityIssue[];
  /** Where every year of the drawn cube lives, for a trend over the years. */
  src: { ids: string; series: string; scale: number };
}

/** Percent-change classes for counts: counts swing more than rent, so the bands are wider. */
export const COUNT_CHANGE_BREAKS = [-50, -20, -5, 5, 20, 50] as const;

/**
 * A change in a count is clear when it is larger than chance alone would give at 90%: for two
 * Poisson counts a and b, |b − a| > 1.645 √(a + b). Small counts need a large swing to count.
 */
export function countChange(a: number, b: number) {
  const noise = 1.645 * Math.sqrt(a + b);
  return { pct: a > 0 ? (b / a - 1) * 100 : b > 0 ? Infinity : 0, clear: Math.abs(b - a) > noise, noise: a > 0 ? (noise / a) * 100 : null };
}

const classOf = (v: number, breaks: readonly number[]) => {
  let k = 0;
  while (k < breaks.length && v >= breaks[k]!) k++;
  return k;
};

export interface Category { key: string; label: string; total: number }

/** `from` is the Change baseline; `level` asks for a coarser cube (a joined view at ZIP codes). */
/** Names for measures a dataset publishes as their own cubes, so a map never shows one under the dataset's generic name. */
const MEASURE_LABELS: Record<string, string> = {
  get "bedbugs.infested_units"() { return msg.tpl_measure_bedbug_units(); },
  get "bedbugs.units"() { return msg.tpl_measure_bedbug_filed(); },
};

export async function eventFrame(m: DatasetManifest, wantYear: number, cat?: string, from?: number, level?: string): Promise<EventFrame | undefined> {
  const head = (level && m.cubes[`${m.dataset}.${level}.2020`]) || headlineCube(m);
  if (!head) return undefined;
  const headName = Object.entries(m.cubes).find(([, v]) => v === head)![0];
  // Category names in the page's language (lib/catNames); a name it doesn't know stays as published.
  const cats = ((m.headline as { categories?: Category[] } | undefined)?.categories ?? []).map((x) => ({ ...x, label: catNameOf(x.label) }));
  // A category, or a measure the dataset publishes as its own cube (collisions' pedestrians_injured).
  const catOk = cat && (cats.some((x) => x.key === cat) || m.cubes[`${headName}.${cat}`]) ? cat : undefined;
  const catName = catOk ? `${headName}.${catOk}` : undefined;
  const c = (catName && m.cubes[catName]) || head;
  const ys = Object.keys(c.periods).map(Number).sort((a, b) => a - b);
  if (!ys.length) return undefined;
  // The latest full year at or before the map's year (the current year is partial).
  const full = ys.filter((y) => !c.periods[y]?.includes("to date"));
  const pool = full.length ? full : ys;
  // A year before the dataset's first: nothing is drawn for it, never a later year carried back.
  const early = pool.filter((y) => y <= wantYear).pop() === undefined;
  const year = pool.filter((y) => y <= wantYear).pop() ?? pool[0]!;
  // Headline cubes have per-year slices; category cubes are series only.
  const slice = early ? undefined : c.slices[year];
  const path = slice ? (slice.nominal ?? Object.values(slice)[0]!) : (c.series.nominal ?? Object.values(c.series)[0]!);
  // Change: from a full year before the shown one; a baseline the dataset lacks gives counts.
  const base = from != null && from < year && pool.includes(from) ? from : undefined;
  const bslice = base != null ? c.slices[base] : undefined;
  const bpath = base == null ? undefined : bslice ? (bslice.nominal ?? Object.values(bslice)[0]!) : path;
  const [ids, cube, bcube] = await Promise.all([loadIds(c.ids), loadCube(path), bpath ? loadCube(bpath) : Promise.resolve(undefined)]);
  const y = cube.years.find((x) => x.year === year) ?? cube.years[0]!;
  const yb = base != null ? bcube?.years.find((x) => x.year === base) : undefined;
  const unitKey = c.unit;
  const bk = m.breaks[c.level]?.amount ?? {};
  const cubeBreaks = (m.headline as { cubeBreaks?: Record<string, number[]> } | undefined)?.cubeBreaks;
  const countBreaks = ((catName && cubeBreaks?.[catName]) || bk[unitKey] || Object.values(bk)[0] || []) as readonly number[];
  const breaks = yb ? COUNT_CHANGE_BREAKS : countBreaks;
  const scale = c.scale ?? 1;
  const areas: Area[] = ids.map((_, i) => {
    const raw = y.value[i]!;
    const value = raw === NO_VALUE ? null : raw * scale;
    let change: number | null = null, changeMoe: number | null = null, clear = false, k = value == null || value === 0 ? -1 : classOf(value, countBreaks);
    if (yb) {
      const r0 = yb.value[i]!;
      const v0 = r0 === NO_VALUE ? null : r0 * scale;
      k = -1;
      if (value != null && v0 != null) {
        const cc = countChange(v0, value);
        clear = cc.clear;
        change = Number.isFinite(cc.pct) ? cc.pct : null;
        changeMoe = cc.noise;
        // Nothing then and nothing now is no change; something from nothing is the top class.
        k = v0 === 0 && value === 0 ? -1 : !Number.isFinite(cc.pct) ? breaks.length : classOf(cc.pct, breaks);
      }
    }
    return { value, moe: null, top: false, xw: (y.flags[i]! & CubeFlag.crosswalked) !== 0, change, changeMoe, clear, k, rank: rankable(y.flags[i]!) && (!yb || rankable(yb.flags[i]!)) };
  });
  if (early) for (const a of areas) Object.assign(a, { value: null, change: null, changeMoe: null, clear: false, k: -1 });
  return { dataset: m.dataset, level: c.level as EventFrame["level"], year: early ? wantYear : year, period: early ? String(wantYear) : (c.periods[year] ?? String(year)), ...(early ? { before: pool[0]! } : {}), frame: { ids, areas, breaks }, unit: c.measure,
    categories: cats, cat: catOk, catLabel: cats.find((x) => x.key === catOk)?.label ?? (catOk ? MEASURE_LABELS[`${m.dataset}.${catOk}`] : undefined), years: ys, partial: ys.find((y) => c.periods[y]?.includes("to date")),
    fullYears: pool, rankable: rankableAt(m.quality, c.measure, c.level), caveats: caveats(m.quality, c.measure), src: { ids: c.ids, series: c.series.nominal ?? Object.values(c.series)[0]!, scale }, ...(yb && base != null ? { change: { from: base, fromPeriod: c.periods[base] ?? String(base), breaks } } : {}) };
}

/**
 * Whether a loaded frame is the one the view asks for (not a stale one from before the cat changed).
 * The cat may be a category or a measure published as its own cube (bedbugs' infested_units); a cat
 * the dataset has neither of is dropped by the loader, so the frame without it fits (QA-285).
 */
export function frameFits(f: Pick<EventFrame, "cat" | "categories">, cat: string | undefined): boolean {
  if ((f.cat ?? undefined) === (cat ?? undefined)) return true;
  return !f.cat && !!cat && !f.categories.some((c) => c.key === cat);
}
