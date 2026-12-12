// A restaurant's inspections in words (ADR 0024). Pure, so the page and the tests share it.
import type { FoodInspection } from "@bludhaven/schema/businesses";
import { m } from "../../paraglide/messages.js";
import { FLAG_CODES, REPEATS, tierOf } from "../../lib/foodRules";
import { getLocale, type Locale } from "../../lib/i18n";

/**
 * DOHMH's inspection types, part by part, in each language but English; a type with a part not listed
 * stays as published.
 */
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

const INSPECTION_ZH: Record<string, string> = {
  "cycle inspection": "周期检查",
  "initial inspection": "初次检查",
  "re-inspection": "复查",
  "reopening inspection": "重新开业检查",
  "compliance inspection": "合规检查",
  "second compliance inspection": "第二次合规检查",
  "pre-permit (operational)": "发证前检查（营业中）",
  "pre-permit (non-operational)": "发证前检查（未营业）",
  "administrative miscellaneous": "行政事务",
  "smoke-free air act": "无烟空气法",
  "trans fat": "反式脂肪",
  "calorie posting": "卡路里标示",
  "inter-agency task force": "跨部门联合检查",
};
const INSPECTION_ZH_HANT: Record<string, string> = {
  "cycle inspection": "週期檢查",
  "initial inspection": "初次檢查",
  "re-inspection": "複查",
  "reopening inspection": "重新開業檢查",
  "compliance inspection": "合規檢查",
  "second compliance inspection": "第二次合規檢查",
  "pre-permit (operational)": "發證前檢查（營業中）",
  "pre-permit (non-operational)": "發證前檢查（未營業）",
  "administrative miscellaneous": "行政事務",
  "smoke-free air act": "無煙空氣法",
  "trans fat": "反式脂肪",
  "calorie posting": "卡路里標示",
  "inter-agency task force": "跨部門聯合檢查",
};
const INSPECTION: Partial<Record<Locale, { words: Record<string, string>; join: string }>> = {
  es: { words: INSPECTION_ES, join: ", " },
  "zh-hans": { words: INSPECTION_ZH, join: "，" },
  "zh-hant": { words: INSPECTION_ZH_HANT, join: "，" },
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
  const t = INSPECTION[getLocale()];
  if (t && parts.every((p) => t.words[p.toLowerCase()])) {
    const w = parts.map((p) => t.words[p.toLowerCase()]!).join(t.join);
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  const s = parts
    .map((p, i) => (i === 0 ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase()))
    .join(", ");
  return s.replace(/\bdohmh\b/gi, "DOHMH");
}

/** One finding the page lists first. Dates are the inspection's. */
export type Flag =
  | { kind: "closed"; date: string; reopened: string | null }
  | { kind: "code"; code: string; date: string }
  | { kind: "repeat"; code: string; n: number; since: string }
  | { kind: "score"; score: number; date: string };

/**
 * The serious findings in a restaurant's window, newest first: a closure in the year before its latest
 * inspection; pests or unsafe food cited at its latest scored inspection; a hazard or critical code cited
 * at REPEATS or more inspections; and a latest score in the C range. Inspections come newest first.
 */
export function flagsOf(
  ins: readonly FoodInspection[],
  actions: Record<number, string>,
  critical: (code: string) => boolean,
): Flag[] {
  if (!ins.length) return [];
  const out: Flag[] = [];
  const newest = ins[0]![0];
  const yearBefore = `${Number(newest.slice(0, 4)) - 1}${newest.slice(4)}`;
  const ci = ins.findIndex((i) => isClosure(actions[i[4]]));
  if (ci >= 0 && ins[ci]![0] >= yearBefore) {
    const reopened = ins.slice(0, ci).reverse().find((i) => isReopening(actions[i[4]]))?.[0] ?? null;
    out.push({ kind: "closed", date: ins[ci]![0], reopened });
  }
  const last = ins.find((i) => i[2] != null);
  if (last) {
    for (const c of FLAG_CODES) if (last[5].includes(c)) out.push({ kind: "code", code: c, date: last[0] });
  }
  const seen = new Map<string, { n: number; since: string }>();
  for (const i of ins)
    for (const c of new Set(i[5])) {
      const tier = tierOf(c, critical(c));
      if (tier !== "hazard" && tier !== "critical") continue;
      const x = seen.get(c) ?? { n: 0, since: i[0] };
      seen.set(c, { n: x.n + 1, since: i[0] });
    }
  const listed = new Set(out.flatMap((f) => (f.kind === "code" ? [f.code] : [])));
  [...seen]
    .filter(([c, x]) => x.n >= REPEATS && !listed.has(c))
    .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .forEach(([code, x]) => out.push({ kind: "repeat", code, n: x.n, since: x.since }));
  if (last && last[2]! >= 28) out.push({ kind: "score", score: last[2]!, date: last[0] });
  return out;
}
