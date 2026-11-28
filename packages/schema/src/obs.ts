// C2: one long observation table for every statistic from every source.
import { Schema } from "effect";
import { GeoType } from "./geo";

export const Flag = Schema.Literals([
  "top_coded",
  "no_estimate",
  "multi_year",
  "asking",
  "derived",
  "crosswalked",
]);
export type Flag = typeof Flag.Type;

export const Obs = Schema.Struct({
  dataset: Schema.String,
  source: Schema.String,
  measure: Schema.String,
  geo_type: GeoType,
  geo_vintage: Schema.NullOr(Schema.Number),
  geo_id: Schema.String,
  period: Schema.String,
  year: Schema.Number,
  month: Schema.NullOr(Schema.Number),
  value: Schema.NullOr(Schema.Number),
  moe: Schema.NullOr(Schema.Number),
  unit: Schema.String,
  /** Whose dollars the value is in. The pipeline adjusts each value to the base year exactly once. */
  dollar_year: Schema.NullOr(Schema.Number),
  flags: Schema.Array(Flag),
  source_version: Schema.String,
});
export type Obs = typeof Obs.Type;

export const OBS_SCHEMA_VERSION = 1;

/** The primary key, in order. */
export const OBS_KEY = ["source", "measure", "geo_type", "geo_vintage", "geo_id", "period"] as const;
