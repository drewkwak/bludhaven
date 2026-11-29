// C2: geography types and the short codes the URL uses for them.
import { Schema } from "effect";
import { LEVELS } from "./geo-codes";

export * from "./geo-codes";

export const GeoType = Schema.Literals([
  "block_group",
  "tract",
  "puma",
  "sub_borough",
  "zip",
  "nta",
  "neighborhood",
  "borough",
  "city",
]);
export type GeoType = typeof GeoType.Type;

export type Level = keyof typeof LEVELS;
export const Level = Schema.Literals(Object.keys(LEVELS) as [Level, ...Level[]]);
