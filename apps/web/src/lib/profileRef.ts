// The profile query's small parts that the first view needs (the rest of lib/profile loads with
// the panel): making a profile query, and reading which area one profiles.
import type { EntityRef, Query } from "@bludhaven/schema";

export type ProfileLevel = "tract" | "nta" | "zip";

export const profileQuery = (e: EntityRef): Query => ({ op: "profile", entities: [e], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "raw" } });

/** The area a query profiles, when it is a profile of one tract, neighborhood or ZIP. */
export function profiled(q: Query | undefined): { level: ProfileLevel; id: string } | undefined {
  const e = q?.op === "profile" ? q.entities[0] : undefined;
  return e && (e.kind === "tract" || e.kind === "nta" || e.kind === "zip") ? { level: e.kind, id: e.id } : undefined;
}
