// C4: manifests. One per dataset, plus a small root at pub/manifest.json that names the current
// version of each. Paths inside manifests are relative to the pub/ root.
import { Schema } from "effect";
import { QUALITY_CHECKS, QUALITY_SEVERITIES } from "./quality";

export const MANIFEST_SCHEMA_VERSION = 1;

const Breaks = Schema.Array(Schema.Number);

export const ChangeKind = Schema.Literals(["publish", "correction", "rollback"]);

export const Changes = Schema.Struct({
  kind: ChangeKind,
  summary: Schema.String,
  years_added: Schema.optional(Schema.Array(Schema.Number)),
  rows: Schema.optional(
    Schema.Struct({ added: Schema.Number, changed: Schema.Number, deleted: Schema.Number }),
  ),
});
export type Changes = typeof Changes.Type;

/** One cube family: a source at a level and boundary vintage, e.g. "acs5.tract.2020". */
export const CubeEntry = Schema.Struct({
  source: Schema.String,
  level: Schema.String,
  vintage: Schema.NullOr(Schema.Number),
  /** The ID list the cube's positions refer to (pub/geo/...). */
  ids: Schema.String,
  /** The tile layer this cube colors, a key of the geo manifest's tiles. */
  tiles: Schema.optional(Schema.String),
  measure: Schema.String,
  unit: Schema.String,
  /** Stored value × scale = real value. Defaults to 1. */
  scale: Schema.optional(Schema.Number),
  /** year -> basis -> path */
  slices: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String)),
  /** basis -> path */
  series: Schema.Record(Schema.String, Schema.String),
  /** Years whose values were moved onto this vintage's boundaries. */
  crosswalked_years: Schema.optional(Schema.Array(Schema.Number)),
  /** Label for each year as published, e.g. 2024 -> "2020–24". */
  periods: Schema.Record(Schema.String, Schema.String),
});
export type CubeEntry = typeof CubeEntry.Type;

/** What the dataset's measure means (C11, ADR 0015); optional until the pipeline writes it for all. */
export const MeasureMetaSchema = Schema.Struct({
  unit: Schema.Literals(["count", "usd", "pct", "rate", "years", "binary"]),
  agg: Schema.Literals(["sum", "median", "mean", "any"]),
  grains: Schema.Array(Schema.Literals(["lot", "tract", "nta", "zip", "borough", "city"])),
  polarity: Schema.Literals(["worse", "better", "neutral"]),
  denominator: Schema.Literals(["homes", "residents", "lots", "km2", "none"]),
  uncertainty: Schema.Literals(["moe", "poisson", "none"]),
  records: Schema.optional(Schema.Struct({ kind: Schema.Literals(["lanes", "file"]), key: Schema.String })),
  bias: Schema.optional(Schema.String),
});

const QualityLevel = Schema.Literals(["tract", "nta", "zip", "borough", "city"]);
const Coded = Schema.Struct({ at: Schema.Number, share: Schema.Number, years: Schema.optional(Schema.Array(Schema.Number)) });

/** C13 (packages/schema/src/quality.ts, ADR 0019): what the quality step found. Mirrors DatasetQuality. */
export const DatasetQualitySchema = Schema.Struct({
  version: Schema.Number,
  checked_at: Schema.String,
  latest: Schema.optional(Schema.String),
  stale: Schema.optional(Schema.Boolean),
  measures: Schema.Record(
    Schema.String,
    Schema.Struct({
      topcoded: Schema.optional(Schema.Struct({ ...Coded.fields, uncapped: Schema.optional(Schema.String) })),
      bottomcoded: Schema.optional(Coded),
      sentinels: Schema.optional(Schema.Array(Schema.Number)),
      min_denominator: Schema.optional(Schema.Struct({ per: Schema.Literals(["residents", "homes"]), n: Schema.Number })),
      reliability: Schema.optional(Schema.Struct({ cv_max: Schema.Number, share_unreliable: Schema.Number })),
      breaks: Schema.optional(Schema.Array(Schema.Struct({ year: Schema.Number, ratio: Schema.Number }))),
      rank_levels: Schema.optional(Schema.Array(QualityLevel)),
      held: Schema.optional(Schema.Record(Schema.String, Schema.Number)),
    }),
  ),
  issues: Schema.Array(
    Schema.Struct({
      check: Schema.Literals(QUALITY_CHECKS),
      severity: Schema.Literals(QUALITY_SEVERITIES),
      measure: Schema.optional(Schema.String),
      level: Schema.optional(QualityLevel),
      year: Schema.optional(Schema.Number),
      areas: Schema.optional(Schema.Array(Schema.String)),
      summary: Schema.String,
    }),
  ),
  dates: Schema.optional(Schema.Struct({ column: Schema.String, year: Schema.Number, heaped_days: Schema.Array(Schema.Number), excess_share: Schema.Number })),
  placement: Schema.optional(
    Schema.Struct({
      columns: Schema.Array(Schema.String),
      unplaced: Schema.Record(Schema.String, Schema.Number),
      shifts: Schema.Array(Schema.Struct({ year: Schema.Number, from: Schema.Number, to: Schema.Number })),
    }),
  ),
});

export const DatasetManifest = Schema.Struct({
  schema_version: Schema.Literal(MANIFEST_SCHEMA_VERSION),
  dataset: Schema.String,
  version: Schema.String,
  refreshed_at: Schema.String,
  source_updated_at: Schema.Record(Schema.String, Schema.String),
  /** Newest :updated_at seen, for Socrata sources. */
  watermark: Schema.NullOr(Schema.String),
  inputs: Schema.Record(Schema.String, Schema.String),
  /** The base year real dollars are in, when the dataset has dollars. */
  base_year: Schema.optional(Schema.Number),
  years: Schema.Record(Schema.String, Schema.Array(Schema.Number)),
  /** level -> lens -> basis or unit -> breaks */
  breaks: Schema.Record(
    Schema.String,
    Schema.Record(Schema.String, Schema.Record(Schema.String, Breaks)),
  ),
  cubes: Schema.Record(Schema.String, CubeEntry),
  profiles: Schema.optional(Schema.String),
  /** C11: unit, grains, polarity, denominator, uncertainty and records for the dataset's measure. */
  measure: Schema.optional(MeasureMetaSchema),
  /** C13: what the quality step found (caps, unreliable and held areas, breaks, staleness). */
  quality: Schema.optional(DatasetQualitySchema),
  /** Small, inlinable facts for the landing brief. */
  headline: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  changes: Changes,
  /** Geo dataset only. */
  tiles: Schema.optional(
    Schema.Record(
      Schema.String,
      Schema.Struct({
        url: Schema.String,
        minzoom: Schema.Number,
        maxzoom: Schema.Number,
        bounds: Schema.optional(Schema.Array(Schema.Number)),
      }),
    ),
  ),
  ids: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  /** Other hashed files the dataset ships (labels, place index), by name. */
  files: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export type DatasetManifest = typeof DatasetManifest.Type;

export const RootManifest = Schema.Struct({
  schema_version: Schema.Literal(MANIFEST_SCHEMA_VERSION),
  generated_at: Schema.String,
  datasets: Schema.Record(
    Schema.String,
    Schema.Struct({
      version: Schema.String,
      manifest: Schema.String,
      refreshed_at: Schema.String,
      paused: Schema.optional(Schema.Boolean),
    }),
  ),
});
export type RootManifest = typeof RootManifest.Type;

export const ChangelogEntry = Schema.Struct({
  at: Schema.String,
  kind: Schema.Literals(["data", "app"]),
  dataset: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  title: Schema.String,
  summary: Schema.String,
  rows: Schema.optional(
    Schema.Struct({ added: Schema.Number, changed: Schema.Number, deleted: Schema.Number }),
  ),
  url: Schema.optional(Schema.String),
});
export type ChangelogEntry = typeof ChangelogEntry.Type;
export const Changelog = Schema.Array(ChangelogEntry);

export const decodeRoot = Schema.decodeUnknownSync(RootManifest);
const decodeDatasetStrict = Schema.decodeUnknownSync(DatasetManifest);
const CHECKS = new Set<unknown>(QUALITY_CHECKS);
const SEVERITIES = new Set<unknown>(QUALITY_SEVERITIES);
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Decodes a dataset manifest. Production reads the same bucket as staging, so it can meet a
 * manifest written by newer pipeline code. Quality issues are advisory notes: one whose check or
 * severity this code doesn't know yet is left out instead of failing the whole dataset (and every
 * page that reads it). Everything else stays strict; a new value elsewhere, such as a measure's
 * unit, changes what the data means and needs a schema_version bump.
 */
export function decodeDataset(u: unknown): DatasetManifest {
  return decodeDatasetStrict(withKnownIssues(u));
}

function withKnownIssues(u: unknown): unknown {
  if (!isObject(u) || !isObject(u.quality) || !Array.isArray(u.quality.issues)) return u;
  const issues = u.quality.issues.filter((i) => isObject(i) && CHECKS.has(i.check) && SEVERITIES.has(i.severity));
  return issues.length === u.quality.issues.length ? u : { ...u, quality: { ...u.quality, issues } };
}
export const decodeChangelog = Schema.decodeUnknownSync(Changelog);
