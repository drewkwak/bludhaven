// Monthly counts (the `monthly` set): every point dataset pulled by month, for the city and each
// borough, zero-filled and aligned with `months`. Two answers read it: a year to date against the
// same months of past years (usefulness Q28, "shootings in the Bronx this year vs last"), and each
// dataset's latest full month against the same month in earlier years (Q47, "what changed in NYC
// this month"). Pure: the panels load the files.
import { NO_VALUE, type Cube } from "@bludhaven/schema";


export type Boro = "BX" | "BK" | "MN" | "QN" | "SI";
export interface MonthlyIndex { v: number; built_at: string; boroughs: Boro[]; datasets: { dataset: string; name: string; primary: string; from: string; to: string; last_full: string; measures: string[] }[] }
export interface MonthlyMeasure { label: string; city: number[]; borough?: Partial<Record<Boro, number[]>> }
export interface MonthlyFile { v: number; dataset: string; name: string; primary: string; watermark?: string; last_full: string; months: string[]; measures: Record<string, MonthlyMeasure> }

/** County FIPS (the places file's borough ids) to the set's borough codes. */
export const BORO_OF_FIPS: Record<string, Boro> = { "36005": "BX", "36047": "BK", "36061": "MN", "36081": "QN", "36085": "SI" };

/** The pipeline's category slug ("Felony Assault" → "felony-assault"); keys are "<measure>.<slug>". */
const slug = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The measure key for a dataset and an optional category ("felony" meets "complaints.felony"), else the primary. */
export function measureKey(f: MonthlyFile, cat?: string, strict = false): string | undefined {
  const keys = Object.keys(f.measures);
  if (cat) {
    const c = slug(cat);
    const hit = keys.find((k) => k.includes(".") && slug(k.slice(k.indexOf(".") + 1)) === c) ?? keys.find((k) => slug(f.measures[k]!.label) === c);
    if (hit) return hit;
    // Strict: a category the file doesn't hold is never answered with the whole set's count.
    if (strict) return undefined;
  }
  return f.measures[f.primary] ? f.primary : keys[0];
}

/** Two counts differ beyond chance when the gap is more than twice the Poisson spread of their sum. */
export const clear = (a: number, b: number) => a + b > 0 && Math.abs(a - b) > 2 * Math.sqrt(a + b);

export interface YearToDate {
  /** The last full month (1–12) the year to date runs through, and its year. */
  through: number; year: number;
  /** Each year's count over January..through, oldest first. */
  years: { year: number; n: number }[];
  /** This year's months against last year's, January..through. */
  months: { m: number; now: number; last: number }[];
  now: number; last: number; pct: number; clear: boolean;
}

/** January through the last full month of its year, this year against each earlier year on the file. */
export function yearToDate(months: readonly string[], series: readonly number[], lastFull: string): YearToDate | undefined {
  const [y, m] = lastFull.split("-").map(Number) as [number, number];
  const at = new Map(months.map((k, i) => [k, series[i] ?? 0]));
  const sum = (year: number) => { let n = 0; for (let k = 1; k <= m; k++) { const v = at.get(`${year}-${String(k).padStart(2, "0")}`); if (v == null) return undefined; n += v; } return n; };
  const years: YearToDate["years"] = [];
  for (let yr = Number(months[0]!.slice(0, 4)); yr <= y; yr++) { const n = sum(yr); if (n != null) years.push({ year: yr, n }); }
  const now = years.find((x) => x.year === y)?.n, last = years.find((x) => x.year === y - 1)?.n;
  if (now == null || last == null) return undefined;
  const mm = Array.from({ length: m }, (_, i) => { const k = String(i + 1).padStart(2, "0"); return { m: i + 1, now: at.get(`${y}-${k}`) ?? 0, last: at.get(`${y - 1}-${k}`) ?? 0 }; });
  return { through: m, year: y, years, months: mm, now, last, pct: last ? (now / last - 1) * 100 : 0, clear: clear(now, last) };
}

/**
 * Every full calendar year on file (all twelve months published, December no later than the last
 * full month), oldest first. The year in progress is left out, so a part year never "wins".
 */
export function fullYears(months: readonly string[], series: readonly number[], lastFull: string): { year: number; n: number }[] {
  const at = new Map(months.map((k, i) => [k, series[i] ?? 0]));
  const out: { year: number; n: number }[] = [];
  if (!months.length) return out;
  for (let yr = Number(months[0]!.slice(0, 4)); `${yr}-12` <= lastFull; yr++) {
    let n = 0;
    let all = true;
    for (let k = 1; k <= 12 && all; k++) {
      const v = at.get(`${yr}-${String(k).padStart(2, "0")}`);
      if (v == null) all = false;
      else n += v;
    }
    if (all) out.push({ year: yr, n });
  }
  return out;
}

export interface MonthShift { key: string; month: string; n: number; typical: number; ratio: number; z: number; recent: number[] }

/**
 * The latest full month against the same month in up to `back` earlier years (their mean), with a
 * Poisson z-score: (n − typical) / √typical. Undefined when the earlier years are missing or tiny.
 */
export function monthShift(key: string, months: readonly string[], series: readonly number[], lastFull: string, back = 3, min = 20): MonthShift | undefined {
  const i = months.indexOf(lastFull);
  if (i < 0) return undefined;
  const prior: number[] = [];
  for (let k = 1; k <= back; k++) if (i - 12 * k >= 0) prior.push(series[i - 12 * k] ?? 0);
  if (!prior.length) return undefined;
  const typical = prior.reduce((a, b) => a + b, 0) / prior.length;
  const n = series[i] ?? 0;
  if (Math.max(typical, n) < min || typical <= 0) return undefined;
  return { key, month: lastFull, n, typical, ratio: n / typical, z: (n - typical) / Math.sqrt(typical), recent: series.slice(Math.max(0, i - 23), i + 1) as number[] };
}

/**
 * The last month that is really over: the file's `last_full`, but never the month the data runs into
 * (its watermark, the newest record) or the month we are in now. A month still under way would read
 * as a collapse against full ones ("DOB violations −94%").
 */
export function fullMonth(lastFull: string, watermark: string | undefined, now = new Date()): string {
  const today = now.toISOString().slice(0, 10);
  const edge = watermark && watermark.slice(0, 10) < today ? watermark.slice(0, 10) : today;
  const ends = new Date(Date.UTC(Number(edge.slice(0, 4)), Number(edge.slice(5, 7)), 0)).toISOString().slice(0, 10);
  // The edge's month counts only when the data reaches its last day and that day is past.
  const open = edge === ends && edge < today ? null : edge.slice(0, 7);
  if (!open || lastFull < open) return lastFull;
  const d = new Date(Date.UTC(Number(open.slice(0, 4)), Number(open.slice(5, 7)) - 2, 1));
  return d.toISOString().slice(0, 7);
}

/** Yearly totals from a neighborhood count cube, over the city or one borough's neighborhoods, through `last`. */
export function cubeYears(c: Pick<Cube, "years">, ids: readonly string[], last: number, scale = 1, boro?: Boro): { year: number; n: number }[] {
  const keep = ids.map((id) => !boro || id.startsWith(boro));
  return c.years
    .filter((y) => y.year <= last)
    .map((y) => {
      let n = 0;
      y.value.forEach((v, i) => {
        if (keep[i] && v !== NO_VALUE) n += v;
      });
      return { year: y.year, n: Math.round(n * scale) };
    });
}
