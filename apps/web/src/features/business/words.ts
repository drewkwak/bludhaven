// A restaurant's inspections in words (ADR 0024). Pure, so the page and the tests share it.
import type { FoodInspection } from "@bludhaven/schema/businesses";
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../../lib/i18n";

/** DOHMH's inspection types, part by part, in Spanish; a type with a part not listed stays as published. */
const INSPECTION_ES: Record<string, string> = {
  "cycle inspection": "inspección de ciclo",
  "initial inspection": "inspección inicial",
  "re-inspection": "reinspección",
  "reopening inspection": "inspección de reapertura",
  "compliance inspection": "inspección de cumplimiento",
  "second compliance inspection": "segunda inspección de cumplimiento",
  "pre-permit (operational)": "previa al permiso (en operación)",
  "pre-permit (non-operational)": "previa al permiso (sin operar)",
  "administrative miscellaneous": "trámite administrativo",
  "smoke-free air act": "ley de aire libre de humo",
  "trans fat": "grasas trans",
  "calorie posting": "calorías en el menú",
  "inter-agency task force": "operativo interagencial",
};

/** DOHMH closed it: "Establishment Closed by DOHMH…" or "…re-closed…", not "re-opened". */
export const isClosure = (action: string | undefined) =>
  !!action && /closed/i.test(action) && !/re-?opened/i.test(action);
const isReopening = (action: string | undefined) => !!action && /re-?opened/i.test(action);

export interface GradeNow {
  /** The posted letter (A, B, C), and the date of the inspection the grade or pending card came from. */
  letter: "A" | "B" | "C" | null;
  graded: string | null;
  /**
   * A scored inspection newer than that grade that carries no grade of its own. DOHMH grades an
   * initial inspection only when it scores under 14; at 14 or more the restaurant keeps its posted
   * grade until a re-inspection, so the latest score and the posted letter can disagree.
   */
  ungraded: { date: string; score: number; initial: boolean } | null;
  /** Inspected but the grade is pending (Z), or pending reopening (P), or not yet graded (N). */
  pending: boolean;
  /** The latest closure in the window, and the reopening after it, if any. */
  closed: string | null;
  reopened: string | null;
}

/** What a restaurant's window says now. Inspections come newest first. */
export function gradeNow(ins: readonly FoodInspection[], actions: Record<number, string>): GradeNow {
  const gi = ins.findIndex((i) => i[3]);
  const g = gi >= 0 ? ins[gi] : undefined;
  const u = (gi >= 0 ? ins.slice(0, gi) : ins).find((i) => i[2] != null);
  const ungraded = u ? { date: u[0], score: u[2]!, initial: /initial/i.test(u[1]) } : null;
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
  return { letter, graded: g ? g[0] : null, ungraded, pending: !!g && !letter, closed, reopened };
}

/** "an A score" for 0–13, "a B score" for 14–27, "a C score" for 28 and up. */
export const scoreBand = (n: number) => (n <= 13 ? m.biz_band_a() : n <= 27 ? m.biz_band_b() : m.biz_band_c());

/** "Cycle Inspection / Initial Inspection" -> "Cycle inspection, initial inspection". */
export function inspectionWords(type: string): string {
  if (!type) return m.biz_h_inspection();
  const parts = type
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const es = getLocale() === "es";
  if (es && parts.every((p) => INSPECTION_ES[p.toLowerCase()])) {
    const w = parts.map((p) => INSPECTION_ES[p.toLowerCase()]!).join(", ");
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  const s = parts
    .map((p, i) => (i === 0 ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase()))
    .join(", ");
  return s.replace(/\bdohmh\b/gi, "DOHMH");
}
