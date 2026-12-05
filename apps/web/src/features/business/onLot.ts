// The businesses on one tax lot, for a building page's "Businesses here" (ADR 0024): each with what
// its own page leads with, the posted grade and how many serious findings, worked out with the same
// rules the page uses (words.ts). Pure, so the server and the tests share it.
import type { LotBusiness } from "@bludhaven/schema/businesses";
import { flagsOf, gradeNow } from "./words";

export interface OnLot {
  id: string;
  name: string;
  /** Cuisine, or the DCWP license category. */
  what: string;
  /** A restaurant DOHMH inspects; false for a DCWP business. */
  food: boolean;
  /** The posted letter, "P" for pending, or null. */
  grade: "A" | "B" | "C" | "P" | null;
  /** The date of a DOHMH closure not yet followed by a reopening. */
  closed: string | null;
  /** Serious findings its page lists first. */
  serious: number;
  /** A restaurant with no inspection on file yet. */
  uninspected: boolean;
}

/**
 * A lot's rows from the lots file, in the file's order (restaurants first). Every critical code the
 * file keeps is DOHMH-critical, so the serious-finding rules read them as such.
 */
export function onLot(rows: readonly LotBusiness[], actions: readonly string[]): OnLot[] {
  return rows.map(([id, name, what, , ins]) => {
    if (!ins) return { id, name, what, food: false, grade: null, closed: null, serious: 0, uninspected: false };
    const g = gradeNow(ins, actions);
    const shut = g.closed && !g.reopened ? g.closed : null;
    return {
      id,
      name,
      what,
      food: true,
      grade: g.letter ?? (g.pending ? "P" : null),
      closed: shut,
      serious: flagsOf(ins, actions, () => true).length,
      uninspected: ins.length === 0,
    };
  });
}
