// The profile query's small parts that the first view needs (the rest of lib/profile loads with
// the panel): making a profile query, reading which area one profiles, and whether a query lines up
// several measures in one place (ADR 0028).
import type { EntityRef, MeasureRef, Query } from "@bludhaven/schema";

export type ProfileLevel = "tract" | "nta" | "zip";

export const profileQuery = (e: EntityRef): Query => ({ op: "profile", entities: [e], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "raw" } });

/** The area a query profiles, when it is a profile of one tract, neighborhood or ZIP. */
export function profiled(q: Query | undefined): { level: ProfileLevel; id: string } | undefined {
  const e = q?.op === "profile" ? q.entities[0] : undefined;
  return e && (e.kind === "tract" || e.kind === "nta" || e.kind === "zip") ? { level: e.kind, id: e.id } : undefined;
}

/**
 * A rank over several measures, as the panel draws it: the measures, which end leads ("safest" is
 * the low end, read from the question), and the grain (neighborhoods unless the question names one).
 */
export function multiRanked(q: Query | undefined, text = ""): { measures: MeasureRef[]; dir: "low" | "high"; level: ProfileLevel; within?: string } | undefined {
  if (q?.op !== "rank" || q.measures.length < 2) return undefined;
  const measures = q.measures.filter((m): m is MeasureRef => "dataset" in m);
  const level = /\btracts?\b/i.test(text) ? "tract" : /\bzip/i.test(text) ? "zip" : "nta";
  // A borough named in the question ranks only its places.
  const within = q.entities[0]?.kind === "borough" ? q.entities[0].id : undefined;
  return { measures, dir: /\b(dangerous|least safe|unsafe|worst|most)\b/i.test(text) ? "high" : "low", level, ...(within ? { within } : {}) };
}

/** The measures a relate query lines up, when it is one this view draws (not the bike-lane study). */
export function measuresOf(q: Query | undefined): MeasureRef[] | undefined {
  if (q?.op !== "relate") return undefined;
  const ms = q.measures.filter((m): m is MeasureRef => "dataset" in m);
  if (
    ms.length < 2 ||
    ms.length !== q.measures.length ||
    ms.some((m) => m.dataset === "bikelanes" || m.dataset === "rent")
  )
    return undefined;
  return ms;
}
