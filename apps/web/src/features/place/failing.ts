// Pure helpers for the failing-restaurants list (imported by tests and restaurant panels).
import { RESTAURANT_FAIL, type RestaurantsIndex } from "@bludhaven/schema";

export const FAIL = RESTAURANT_FAIL;
export type { RestaurantsIndex };

export interface Restaurant {
  camis: string; name: string; address: string; cuisine: string;
  inspected: string | null; score: number | null; grade: string | null; graded: string | null;
  last_closed: string | null; critical: number; codes: string[]; failed: number;
}

export const failing = (rs: Restaurant[]) => rs.filter((r) => r.failed > 0);
export const worstFirst = (a: Restaurant, b: Restaurant) =>
  (b.failed & FAIL.closed) - (a.failed & FAIL.closed) ||
  (b.failed & FAIL.grade_c) - (a.failed & FAIL.grade_c) ||
  (b.score ?? -1) - (a.score ?? -1) ||
  (b.inspected ?? "").localeCompare(a.inspected ?? "");
export const joinPath = (dir: string, file: string) => (dir.endsWith("/") ? dir + file : `${dir}/${file}`);
const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

const codesOf = (v: unknown): string[] =>
  Array.isArray(v) ? (v as string[]) : typeof v === "string" && v ? v.split(/[ ,;]+/) : [];

export function toRestaurant(r: readonly unknown[], fields: readonly string[]): Restaurant {
  const o: Record<string, unknown> = {};
  fields.forEach((f, i) => (o[f] = r[i]));
  const graded = (o.graded as string | null) ?? null, inspected = (o.inspected as string | null) ?? null;
  const stale = !!graded && !!inspected && graded < inspected, failed = Number(o.failed ?? 0);
  return {
    camis: text(o.camis), name: text(o.name), address: (o.address as string) ?? "", cuisine: (o.cuisine as string) ?? "",
    inspected, score: (o.score as number | null) ?? null, grade: stale ? null : (o.grade as string | null) || null,
    graded, last_closed: (o.last_closed as string | null) ?? null, critical: Number(o.critical ?? 0),
    codes: codesOf(o.codes),
    failed: stale ? failed & ~FAIL.grade_c : failed,
  };
}

const PLAIN_VIOLATION: [RegExp, string][] = [
  [/\brats?\b|rodent/i, "rats"], [/\bmice\b|\bmouse\b/i, "mice"], [/roach/i, "roaches"], [/\bflies\b/i, "flies"],
  [/harborage|conducive to (?:vermin|pests)|vermin/i, "conditions for pests"],
  [/bare hand/i, "bare-hand contact"], [/hand ?wash|washing hands/i, "handwashing"], [/thermometer/i, "no thermometer"],
  [/temperature|\bhot (?:food|holding)|\bcold (?:food|holding)|°f|degrees/i, "food temperature"],
  [/contaminat|adulterat|spoiled|unwholesome/i, "contaminated food"],
  [/food protection certificate|supervisor/i, "no certified supervisor"],
  [/plumbing|sewage|drain/i, "plumbing"], [/garbage|refuse/i, "garbage"],
  [/not (?:properly )?(?:washed|cleaned|sanitized)|soiled|wiping cloth|unclean/i, "dirty surfaces"],
  [/utensil|equipment/i, "equipment"], [/improperly (?:constructed|installed|maintained)|not maintained|disrepair/i, "upkeep"],
];

export function plainViolation(s: string | null | undefined): string | undefined {
  if (!s) return undefined;
  const hit = PLAIN_VIOLATION.find(([re]) => re.test(s));
  if (hit) return hit[1];
  const first = s.split(/[,;(.:]/)[0]!.trim().split(/\s+/);
  return (first.slice(0, 5).join(" ") + (first.length > 5 ? "…" : "")).toLowerCase();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const day = (d: string | null | undefined) => {
  const m = d ? /^(\d{4})-(\d{2})-(\d{2})/.exec(d) : null;
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : (d ?? "");
};
export const lotName = (address: string | null | undefined, bbl: string) => {
  const lot = `block ${Number(bbl.slice(1, 6))}, lot ${Number(bbl.slice(6))}`;
  if (!address) return `Tax lot ${bbl.slice(0, 1)}-${bbl.slice(1, 6)}-${bbl.slice(6)}`;
  return /^\d/.test(address.trim()) ? titleCase(address) : `A building on ${titleCase(address)} (${lot})`;
};
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
export const titleCase = (x: string) =>
  x === x.toUpperCase()
    ? x.toLowerCase().replace(/(^|[\s\-/(&])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
      .replace(/(?<=\S )(\d+)(?= (?:Street|Avenue|Road|Place|Drive|Lane|Court|Terrace|St|Ave|Rd|Pl)\b)/g, (n) => ordinal(Number(n)))
    : x;
