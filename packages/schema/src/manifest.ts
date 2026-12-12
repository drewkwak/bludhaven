// C4: manifests. One per dataset, plus a small root at pub/manifest.json that names the current
// version of each. Paths inside manifests are relative to the pub/ root.
import {
  QUALITY_CHECKS,
  QUALITY_LEVELS,
  QUALITY_SEVERITIES,
  type DatasetQuality,
  type DateHeaping,
  type MeasureQuality,
  type Placement,
  type QualityBreak,
  type QualityIssue,
  type QualityLevel,
} from "./quality";
import { DENOMINATORS, GRAINS, UNITS, type MeasureMeta } from "./query";

export const MANIFEST_SCHEMA_VERSION = 1;

export interface Changes {
  readonly kind: "publish" | "correction" | "rollback";
  readonly summary: string;
  readonly years_added?: readonly number[];
  readonly rows?: { readonly added: number; readonly changed: number; readonly deleted: number };
}

/** One cube family: a source at a level and boundary vintage, e.g. "acs5.tract.2020". */
export interface CubeEntry {
  readonly source: string;
  readonly level: string;
  readonly vintage: number | null;
  /** The ID list the cube's positions refer to (pub/geo/...). */
  readonly ids: string;
  /** The tile layer this cube colors, a key of the geo manifest's tiles. */
  readonly tiles?: string;
  readonly measure: string;
  readonly unit: string;
  /** Stored value × scale = real value. Defaults to 1. */
  readonly scale?: number;
  /** year -> basis -> path */
  readonly slices: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** basis -> path */
  readonly series: Readonly<Record<string, string>>;
  /** Years whose values were moved onto this vintage's boundaries. */
  readonly crosswalked_years?: readonly number[];
  /** Label for each year as published, e.g. 2024 -> "2020–24". */
  readonly periods: Readonly<Record<string, string>>;
}

export interface TileSpec {
  readonly url: string;
  readonly minzoom: number;
  readonly maxzoom: number;
  readonly bounds?: readonly number[];
}

export interface DatasetManifest {
  readonly schema_version: typeof MANIFEST_SCHEMA_VERSION;
  readonly dataset: string;
  readonly version: string;
  readonly refreshed_at: string;
  readonly source_updated_at: Readonly<Record<string, string>>;
  /** Newest :updated_at seen, for Socrata sources. */
  readonly watermark: string | null;
  readonly inputs: Readonly<Record<string, string>>;
  /** The base year real dollars are in, when the dataset has dollars. */
  readonly base_year?: number;
  readonly years: Readonly<Record<string, readonly number[]>>;
  /** level -> lens -> basis or unit -> breaks */
  readonly breaks: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>>>;
  readonly cubes: Readonly<Record<string, CubeEntry>>;
  readonly profiles?: string;
  /** C11: unit, grains, polarity, denominator, uncertainty and records for the dataset's measure. */
  readonly measure?: MeasureMeta;
  /** C13: what the quality step found (caps, unreliable and held areas, breaks, staleness). */
  readonly quality?: DatasetQuality;
  /** Small, inlinable facts for the landing brief. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly headline?: Readonly<Record<string, any>>;
  readonly changes: Changes;
  /** Geo dataset only. */
  readonly tiles?: Readonly<Record<string, TileSpec>>;
  readonly ids?: Readonly<Record<string, string>>;
  /** Other hashed files the dataset ships (labels, place index), by name. */
  readonly files?: Readonly<Record<string, string>>;
}

export interface RootDatasetEntry {
  readonly version: string;
  readonly manifest: string;
  readonly refreshed_at: string;
  readonly paused?: boolean;
}

export interface RootManifest {
  readonly schema_version: typeof MANIFEST_SCHEMA_VERSION;
  readonly generated_at: string;
  readonly datasets: Readonly<Record<string, RootDatasetEntry>>;
}

export interface ChangelogEntry {
  readonly at: string;
  readonly kind: "data" | "app";
  readonly dataset?: string;
  readonly version?: string;
  readonly title: string;
  readonly summary: string;
  readonly rows?: { readonly added: number; readonly changed: number; readonly deleted: number };
  readonly url?: string;
}

// Strict runtime validation helpers — zero dependencies.
type Check<T> = (v: unknown, path: string) => T;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (path: string, expected: string): never => {
  throw new TypeError(`manifest: expected ${expected} at ${path}`);
};
const str: Check<string> = (v, p) => (typeof v === "string" ? v : fail(p, "string"));
const num: Check<number> = (v, p) => (typeof v === "number" && !Number.isNaN(v) ? v : fail(p, "number"));
const bool: Check<boolean> = (v, p) => (typeof v === "boolean" ? v : fail(p, "boolean"));
const anyVal: Check<unknown> = (v) => v;
const lit =
  <const T extends string | number>(val: T): Check<T> =>
  (v, p) =>
    v === val ? val : fail(p, JSON.stringify(val));
const oneOf = <const T extends readonly string[]>(vals: T): Check<T[number]> => {
  const set = new Set<unknown>(vals);
  return (v, p) => (set.has(v) ? (v as T[number]) : fail(p, vals.join(" | ")));
};
const nullable =
  <T>(c: Check<T>): Check<T | null> =>
  (v, p) =>
    v === null ? null : c(v, p);
const opt =
  <T>(c: Check<T>): Check<T | undefined> =>
  (v, p) =>
    v === undefined ? undefined : c(v, p);
const arr =
  <T>(c: Check<T>): Check<T[]> =>
  (v, p) =>
    Array.isArray(v) ? v.map((x, i) => c(x, `${p}[${i}]`)) : fail(p, "array");
const rec =
  <T>(c: Check<T>): Check<Record<string, T>> =>
  (v, p) => {
    if (!isObj(v)) return fail(p, "record");
    const out: Record<string, T> = {};
    for (const [k, x] of Object.entries(v)) out[k] = c(x, `${p}.${k}`);
    return out;
  };
const struct =
  <S extends Record<string, Check<unknown>>>(shape: S): Check<{ [K in keyof S]: ReturnType<S[K]> }> =>
  (v, p) => {
    if (!isObj(v)) return fail(p, "object");
    const out: Record<string, unknown> = {};
    for (const [k, c] of Object.entries(shape)) {
      const val = c(v[k], `${p}.${k}`);
      if (val !== undefined) out[k] = val;
    }
    return out as { [K in keyof S]: ReturnType<S[K]> };
  };

const numArr = arr(num);
const strRec = rec(str);
const qualityLevel = oneOf(QUALITY_LEVELS);
const coded = struct({ at: num, share: num, years: opt(numArr) });

const checkChanges: Check<Changes> = struct({
  kind: oneOf(["publish", "correction", "rollback"] as const),
  summary: str,
  years_added: opt(numArr),
  rows: opt(struct({ added: num, changed: num, deleted: num })),
});

const checkCubeEntry: Check<CubeEntry> = struct({
  source: str,
  level: str,
  vintage: nullable(num),
  ids: str,
  tiles: opt(str),
  measure: str,
  unit: str,
  scale: opt(num),
  slices: rec(strRec),
  series: strRec,
  crosswalked_years: opt(numArr),
  periods: strRec,
});

const checkMeasureMeta: Check<MeasureMeta> = struct({
  unit: oneOf(UNITS),
  agg: oneOf(["sum", "median", "mean", "any"] as const),
  grains: arr(oneOf(GRAINS)),
  polarity: oneOf(["worse", "better", "neutral"] as const),
  denominator: oneOf(DENOMINATORS),
  uncertainty: oneOf(["moe", "poisson", "none"] as const),
  records: opt(struct({ kind: oneOf(["lanes", "file"] as const), key: str })),
  bias: opt(str),
});

const checkMeasureQuality: Check<MeasureQuality> = struct({
  topcoded: opt(struct({ at: num, share: num, years: opt(numArr), uncapped: opt(str) })),
  bottomcoded: opt(coded),
  sentinels: opt(numArr),
  min_denominator: opt(struct({ per: oneOf(["residents", "homes"] as const), n: num })),
  reliability: opt(struct({ cv_max: num, share_unreliable: num })),
  breaks: opt(arr(struct({ year: num, ratio: num }) as Check<QualityBreak>)),
  rank_levels: opt(arr(qualityLevel)),
  held: opt(rec(num) as Check<Partial<Record<QualityLevel, number>>>),
});

const checkQualityIssue: Check<QualityIssue> = struct({
  check: oneOf(QUALITY_CHECKS),
  severity: oneOf(QUALITY_SEVERITIES),
  measure: opt(str),
  level: opt(qualityLevel),
  year: opt(num),
  areas: opt(arr(str)),
  summary: str,
});

const checkQuality: Check<DatasetQuality> = struct({
  version: num,
  checked_at: str,
  latest: opt(str),
  stale: opt(bool),
  measures: rec(checkMeasureQuality),
  issues: arr(checkQualityIssue),
  dates: opt(struct({ column: str, year: num, heaped_days: numArr, excess_share: num }) as Check<DateHeaping>),
  placement: opt(
    struct({
      columns: arr(str),
      unplaced: rec(num),
      shifts: arr(struct({ year: num, from: num, to: num })),
    }) as Check<Placement>,
  ),
});

const checkDataset: Check<DatasetManifest> = struct({
  schema_version: lit(MANIFEST_SCHEMA_VERSION),
  dataset: str,
  version: str,
  refreshed_at: str,
  source_updated_at: strRec,
  watermark: nullable(str),
  inputs: strRec,
  base_year: opt(num),
  years: rec(numArr),
  breaks: rec(rec(rec(numArr))),
  cubes: rec(checkCubeEntry),
  profiles: opt(str),
  measure: opt(checkMeasureMeta),
  quality: opt(checkQuality),
  headline: opt(rec(anyVal)),
  changes: checkChanges,
  tiles: opt(rec(struct({ url: str, minzoom: num, maxzoom: num, bounds: opt(numArr) }))),
  ids: opt(strRec),
  files: opt(strRec),
});

const checkRoot: Check<RootManifest> = struct({
  schema_version: lit(MANIFEST_SCHEMA_VERSION),
  generated_at: str,
  datasets: rec(struct({ version: str, manifest: str, refreshed_at: str, paused: opt(bool) })),
});

export function decodeRoot(u: unknown): RootManifest {
  return checkRoot(u, "$");
}

const CHECKS = new Set<unknown>(QUALITY_CHECKS);
const SEVERITIES = new Set<unknown>(QUALITY_SEVERITIES);

/**
 * Decodes a dataset manifest. Production reads the same bucket as staging, so it can meet a
 * manifest written by newer pipeline code. Quality issues are advisory notes: one whose check or
 * severity this code doesn't know yet is left out instead of failing the whole dataset (and every
 * page that reads it). Everything else stays strict; a new value elsewhere, such as a measure's
 * unit, changes what the data means and needs a schema_version bump.
 */
export function decodeDataset(u: unknown): DatasetManifest {
  return checkDataset(withKnownIssues(u), "$");
}

function withKnownIssues(u: unknown): unknown {
  if (!isObj(u) || !isObj(u.quality) || !Array.isArray(u.quality.issues)) return u;
  const issues = u.quality.issues.filter((i) => isObj(i) && CHECKS.has(i.check) && SEVERITIES.has(i.severity));
  return issues.length === u.quality.issues.length ? u : { ...u, quality: { ...u.quality, issues } };
}
