// A restaurant's inspections in words (ADR 0024). Pure, so the page and the tests share it.
import type { FoodInspection } from "@bludhaven/schema/businesses";
import { m } from "../../paraglide/messages.js";

/** DOHMH closed it: "Establishment Closed by DOHMH…" or "…re-closed…", not "re-opened". */
export const isClosure = (action: string | undefined) =>
  !!action && /closed/i.test(action) && !/re-?opened/i.test(action);
const isReopening = (action: string | undefined) => !!action && /re-?opened/i.test(action);

export interface GradeNow {
  /** The posted letter (A, B, C) and the inspection it came from. */
  letter: "A" | "B" | "C" | null;
  graded: string | null;
  /** Inspected but the grade is pending (Z), or pending reopening (P), or not yet graded (N). */
  pending: boolean;
  /** The latest closure in the window, and the reopening after it, if any. */
  closed: string | null;
  reopened: string | null;
}

/** What a restaurant's window says now. Inspections come newest first. */
export function gradeNow(ins: readonly FoodInspection[], actions: Record<number, string>): GradeNow {
  const g = ins.find((i) => i[3]);
  const letter = g && (g[3] === "A" || g[3] === "B" || g[3] === "C") ? g[3] : null;
  const ci = ins.findIndex((i) => isClosure(actions[i[4]]));
  const closed = ci >= 0 ? ins[ci]![0] : null;
  const reopened =
    ci > 0
      ? (ins
          .slice(0, ci)
          .reverse()
          .find((i) => isReopening(actions[i[4]]))?.[0] ?? null)
      : null;
  return { letter, graded: letter ? g![0] : null, pending: !!g && !letter, closed, reopened };
}

/** "an A score" for 0–13, "a B score" for 14–27, "a C score" for 28 and up. */
export const scoreBand = (n: number) => (n <= 13 ? m.biz_band_a() : n <= 27 ? m.biz_band_b() : m.biz_band_c());

/** "Cycle Inspection / Initial Inspection" -> "Cycle inspection, initial inspection". */
export function inspectionWords(type: string): string {
  if (!type) return "Inspection";
  const parts = type
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const s = parts
    .map((p, i) => (i === 0 ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase()))
    .join(", ");
  return s.replace(/\bdohmh\b/gi, "DOHMH");
}
