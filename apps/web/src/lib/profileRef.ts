// The profile query's small parts that the first view needs (the rest of lib/profile loads with
// the panel): making a profile query, and reading which area one profiles.
import type { EntityRef, MeasureRef, Query } from "@bludhaven/schema";

export type ProfileLevel = "tract" | "nta" | "zip";

export const profileQuery = (e: EntityRef): Query => ({
  op: "profile",
  entities: [e],
  measures: [{ preset: "all" }],
  time: { kind: "latest" },
  norm: { kind: "raw" },
});

/** The area a query profiles, when it is a profile of one tract, neighborhood or ZIP. */
export function profiled(
  q: Query | undefined,
): { level: ProfileLevel; id: string } | undefined {
  const e = q?.op === "profile" ? q.entities[0] : undefined;
  return e && (e.kind === "tract" || e.kind === "nta" || e.kind === "zip")
    ? { level: e.kind, id: e.id }
    : undefined;
}

/**
 * A rank over several measures, as the panel draws it: the measures, which end leads ("safest" is
 * the low end, read from the question), and the grain (neighborhoods unless the question names one).
 */
export function multiRanked(
  q: Query | undefined,
  text = "",
):
  | { measures: MeasureRef[]; dir: "low" | "high"; level: ProfileLevel }
  | undefined {
  if (q?.op !== "rank" || q.measures.length < 2) return undefined;
  const measures = q.measures.filter((m): m is MeasureRef => "dataset" in m);
  const level = /\btracts?\b/i.test(text)
    ? "tract"
    : /\bzip/i.test(text)
      ? "zip"
      : "nta";
  return {
    measures,
    dir: /\b(dangerous|least safe|unsafe|worst|most)\b/i.test(text)
      ? "high"
      : "low",
    level,
  };
}
