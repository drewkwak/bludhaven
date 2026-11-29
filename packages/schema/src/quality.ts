// C13: data quality (ADR 0019). `bun pipeline quality` runs after the cubes on every refresh and
// checks every published dataset for what would make a rank, a map or an answer wrong: caps,
// sentinels, margins too wide to rank on, pileups on one place, coarse geography, reporting breaks,
// gaps and staleness. What it finds is written two ways, so nothing downstream needs a rule per
// dataset:
//   - per area, as cube flag bits (C3): `unreliable` and `held` areas stay on the map but are never
//     ranked (`rankable`, in cube.ts);
//   - per dataset, as the manifest's `quality` (C4), read through the helpers below.
// Free of Effect, so the browser can use it; the manifest's Effect schema mirrors these types.

export const QUALITY_VERSION = 1;

export const QUALITY_CHECKS = [
  /** A mass of areas at the measure's maximum (or minimum): the source caps it ("$3,500+"). */
  "cap",
  /** Values that mean "missing" in the source (-666666666, 9999, 1900-01-01) were dropped. */
  "sentinel",
  /** Survey estimates whose margin of error is too wide to rank on (CV over QUALITY_CV_MAX). */
  "unreliable",
  /** One place holds an implausible share of the city's records: a default point, a bad record. */
  "pileup",
  /** A one-off burst: one place in one year far above its own other years and the city. */
  "spike",
  /** Records sit on only a handful of places (county or office addresses), too coarse to rank. */
  "coarse_geo",
  /** The citywide series jumps or collapses from one full year to the next: a reporting change. */
  "break",
  /** Years missing inside the covered span. */
  "gap",
  /** The newest data is older than the cadence the source claims. */
  "stale",
  /** Values on boundaries other than the 2020 ones, or IDs the 2020 shapes don't have. */
  "vintage",
  /** Rows repeated under the same key, or two datasets drawn from the same source table. */
  "duplicate",
  /** Values of one measure span orders of magnitude no real distribution does (cents vs dollars, bulk sales). */
  "scale",
  /** Records pile on a few days of the month (undated reports filed on the 1st): day-level counts aren't real there. */
  "heaping",
  /** The share of records with no usable location shifts between years: counts by place move with the source's geocoding, not the events. */
  "placement",
] as const;
export type QualityCheck = (typeof QUALITY_CHECKS)[number];

/** info: worth a line in the notes. warn: answers should say so. hold: some areas or years are held out. */
export const QUALITY_SEVERITIES = ["info", "warn", "hold"] as const;
export type QualitySeverity = (typeof QUALITY_SEVERITIES)[number];

export const QUALITY_LEVELS = ["tract", "nta", "zip", "borough", "city"] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];

export interface QualityIssue {
  check: QualityCheck;
  severity: QualitySeverity;
  /** The measure as cube entries name it ("complaints", "complaints.felony"); absent for the dataset. */
  measure?: string;
  level?: QualityLevel;
  year?: number;
  /** Area IDs it concerns, at most 20. */
  areas?: readonly string[];
  /** One plain sentence a reader can act on. */
  summary: string;
}

export interface QualityBreak {
  /** The first year on the new level. */
  year: number;
  /** That year's citywide total ÷ the year before's. */
  ratio: number;
}

export interface MeasureQuality {
  /** The source caps the measure: values at `at` (source units, before inflation) mean "at least". */
  topcoded?: { at: number; share: number; years?: readonly number[]; /** A dataset with the same measure uncapped. */ uncapped?: string };
  bottomcoded?: { at: number; share: number; years?: readonly number[] };
  /** Source values that meant "missing" and were dropped. */
  sentinels?: readonly number[];
  /** A rate of this measure needs at least this many residents or homes under it to be ranked. */
  min_denominator?: { per: "residents" | "homes"; n: number };
  /** Survey margins: areas over cv_max are flagged unreliable; share is of areas with a value. */
  reliability?: { cv_max: number; share_unreliable: number };
  /** Reporting changes: a trend or change across one of these years compares two different things. */
  breaks?: readonly QualityBreak[];
  /** The levels fine enough to rank at. Absent means every level the cubes publish. */
  rank_levels?: readonly QualityLevel[];
  /** Areas flagged held or unreliable, by level, in the latest year. */
  held?: Partial<Record<QualityLevel, number>>;
}

export interface DatasetQuality {
  version: number;
  checked_at: string;
  /** The newest period with data, as published ("2026-10", "2025"). */
  latest?: string;
  /** The newest data is older than the source's cadence allows. */
  stale?: boolean;
  /** Keyed by measure as cube entries name it. */
  measures: Readonly<Record<string, MeasureQuality>>;
  issues: readonly QualityIssue[];
  /**
   * Day-of-month heaping in the record date (ADR 0022): in `year`, these days hold far more records
   * than the calendar gives them, mostly reports with no real date defaulted to that day. Monthly and
   * yearly counts are fine; anything by day, or "on the 1st", is not.
   */
  dates?: DateHeaping;
  /**
   * How many records the source left without a usable location, by year (ADR 0025). Those records
   * are on no map and in no area's count, so when the share moves, every area's count moves with
   * it. A comparison across a shift year compares two different coverages.
   */
  placement?: Placement;
}

export interface Placement {
  /** The location columns checked, as the source names them. */
  columns: readonly string[];
  /** Full year -> share of that year's records with no usable location (0 to 1). */
  unplaced: Readonly<Record<string, number>>;
  /** Years whose share differs from the year before by more than PLACEMENT_SHIFT. */
  shifts: readonly { year: number; from: number; to: number }[];
}

/** A change in the unplaced share this large (5 points) makes area counts across the year incomparable. */
export const PLACEMENT_SHIFT = 0.05;

/** The placement shift a comparison between two years crosses, the largest one; undefined when none. */
export function placementShift(q: DatasetQuality | undefined, from: number, to: number) {
  const [a, b] = from < to ? [from, to] : [to, from];
  return q?.placement?.shifts
    .filter((s) => s.year > a && s.year <= b)
    .sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from))[0];
}

export interface DateHeaping {
  /** The date column checked, as the source names it. */
  column: string;
  year: number;
  /** Days of the month (1 to 31) with the heap. */
  heaped_days: readonly number[];
  /** Records on those days beyond what the calendar gives them, as a share of the year's records. */
  excess_share: number;
}

/** Days of the month whose records are a default, not a real date (empty when none). */
export const heapedDays = (q: DatasetQuality | undefined): readonly number[] => q?.dates?.heaped_days ?? [];

/** pub/quality.json: every dataset's issues in one file, for the report and the ops page. */
export interface QualityReport {
  version: number;
  generated_at: string;
  datasets: Record<string, { issues: readonly QualityIssue[]; held: number; stale?: boolean }>;
  totals: Partial<Record<QualityCheck, number>>;
}

/** ACS guidance: a coefficient of variation over 30% is low reliability; such areas are not ranked. */
export const QUALITY_CV_MAX = 0.3;
/** ACS margins are at 90%. */
export const ACS_Z = 1.645;
/** The coefficient of variation of an estimate from its 90% margin of error. */
export const cvOf = (value: number | null | undefined, moe: number | null | undefined) =>
  value == null || moe == null || value <= 0 ? null : moe / ACS_Z / value;

/** A measure's quality, falling back to its headline (the part before the first dot). */
export function measureQuality(q: DatasetQuality | undefined, measure: string): MeasureQuality | undefined {
  if (!q) return undefined;
  return q.measures[measure] ?? q.measures[measure.split(".")[0]!];
}

/** Breaks a trend or change from `from` to `to` crosses (a break in year y sits between y-1 and y). */
export function breaksBetween(q: DatasetQuality | undefined, measure: string, from: number, to: number): QualityBreak[] {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  return (measureQuality(q, measure)?.breaks ?? []).filter((b) => b.year > lo && b.year <= hi);
}

/** Whether a measure may be ranked at a level (coarse sources rank only at coarse levels). */
export function rankableAt(q: DatasetQuality | undefined, measure: string, level: string): boolean {
  const lv = measureQuality(q, measure)?.rank_levels;
  return !lv || (lv as readonly string[]).includes(level);
}

/** Issues an answer about this measure should mention (warn and hold), most severe first. */
export function caveats(q: DatasetQuality | undefined, measure?: string): QualityIssue[] {
  if (!q) return [];
  const head = measure?.split(".")[0];
  const rank = { hold: 0, warn: 1, info: 2 } as const;
  return q.issues
    .filter((i) => i.severity !== "info" && (!i.measure || !measure || i.measure === measure || i.measure === head))
    .sort((a, b) => rank[a.severity] - rank[b.severity]);
}
