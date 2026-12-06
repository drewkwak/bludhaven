// Pure helpers for the failing-restaurants list (no data loading, so tests can import them).
// The published row format belongs to the restaurants dataset: an array per restaurant in
// `index.fields` order, with `failed` a bitmask of the reasons it is failing.

import { RESTAURANT_FAIL, type RestaurantsIndex } from "@bludhaven/schema";

/** Why a restaurant is failing on its latest inspection (bits of a row's `failed`). */
export const FAIL = RESTAURANT_FAIL;
export type { RestaurantsIndex };

export interface Restaurant {
  camis: string;
  name: string;
  address: string;
  cuisine: string;
  inspected: string | null;
  score: number | null;
  grade: string | null;
  graded: string | null;
  last_closed: string | null;
  critical: number;
  codes: string[];
  failed: number;
}

export const failing = (rs: Restaurant[]) => rs.filter((r) => r.failed > 0);

/** Closed first, then a C, then the highest score (higher is worse), then the latest inspection. */
export const worstFirst = (a: Restaurant, b: Restaurant) =>
  (b.failed & FAIL.closed) - (a.failed & FAIL.closed) ||
  (b.failed & FAIL.grade_c) - (a.failed & FAIL.grade_c) ||
  (b.score ?? -1) - (a.score ?? -1) ||
  (b.inspected ?? "").localeCompare(a.inspected ?? "");

/** A manifest folder path joined to a file name, with or without its trailing slash. */
export const joinPath = (dir: string, file: string) => (dir.endsWith("/") ? dir + file : `${dir}/${file}`);

/** A string or number cell as text; anything else is empty. */
const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** One published row, in `fields` order, as a record. */
export function toRestaurant(r: readonly unknown[], fields: readonly string[]): Restaurant {
  const o: Record<string, unknown> = {};
  fields.forEach((f, i) => (o[f] = r[i]));
  // A letter grade from before the latest inspection is not that inspection's: shown beside its
  // score it read as "A · 49 pts", and a C from years back counted as failing (Ask audit, Nov 30).
  const graded = (o.graded as string | null) ?? null;
  const inspected = (o.inspected as string | null) ?? null;
  const stale = !!graded && !!inspected && graded < inspected;
  const failed = Number(o.failed ?? 0);
  return {
    camis: text(o.camis),
    name: text(o.name),
    address: (o.address as string) ?? "",
    cuisine: (o.cuisine as string) ?? "",
    inspected,
    score: (o.score as number | null) ?? null,
    grade: stale ? null : (o.grade as string | null) || null,
    graded,
    last_closed: (o.last_closed as string | null) ?? null,
    critical: Number(o.critical ?? 0),
    codes: Array.isArray(o.codes)
      ? (o.codes as string[])
      : typeof o.codes === "string" && o.codes
        ? o.codes.split(/[ ,;]+/)
        : [],
    failed: stale ? failed & ~FAIL.grade_c : failed,
  };
}

/**
 * A violation in a few plain words ("flies", "food temperature"), from the Health Department's own
 * wording, for a row that has room for a few words; the full wording stays on the row's title and in
 * its report. Pests first: a sentence about flies may also name sewage. Anything else: its first
 * clause, cut to a few words.
 */
const PLAIN_VIOLATION: [RegExp, string][] = [
  [/\brats?\b|rodent/i, "rats"],
  [/\bmice\b|\bmouse\b/i, "mice"],
  [/roach/i, "roaches"],
  [/\bflies\b/i, "flies"],
  [/harborage|conducive to (?:vermin|pests)|vermin/i, "conditions for pests"],
  [/bare hand/i, "bare-hand contact"],
  [/hand ?wash|washing hands/i, "handwashing"],
  [/thermometer/i, "no thermometer"],
  [/temperature|\bhot (?:food|holding)|\bcold (?:food|holding)|°f|degrees/i, "food temperature"],
  [/contaminat|adulterat|spoiled|unwholesome/i, "contaminated food"],
  [/food protection certificate|supervisor/i, "no certified supervisor"],
  [/plumbing|sewage|drain/i, "plumbing"],
  [/garbage|refuse/i, "garbage"],
  [/not (?:properly )?(?:washed|cleaned|sanitized)|soiled|wiping cloth|unclean/i, "dirty surfaces"],
  [/utensil|equipment/i, "equipment"],
  [/improperly (?:constructed|installed|maintained)|not maintained|disrepair/i, "upkeep"],
];
export function plainViolation(text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  const hit = PLAIN_VIOLATION.find(([re]) => re.test(text));
  if (hit) return hit[1];
  const first = text.split(/[,;(.:]/)[0]!.trim().split(/\s+/);
  return (first.slice(0, 5).join(" ") + (first.length > 5 ? "…" : "")).toLowerCase();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2025-03-14" → "Mar 14, 2025"; anything else as given. */
export const day = (d: string | null | undefined) => {
  const m = d ? /^(\d{4})-(\d{2})-(\d{2})/.exec(d) : null;
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : (d ?? "");
};
/** City records shout ("JOE'S PIZZA"): an all-caps name reads as title case ("Joe's Pizza"). */
/**
 * A building's name in a ranking (QA-91): its address when it has a house number; a street alone
 * ("LINCOLN AVENUE") says which lot on it, since a street can't lead a ranking of buildings.
 */
export const lotName = (address: string | null | undefined, bbl: string) => {
  const lot = `block ${Number(bbl.slice(1, 6))}, lot ${Number(bbl.slice(6))}`;
  if (!address) return `Tax lot ${bbl.slice(0, 1)}-${bbl.slice(1, 6)}-${bbl.slice(6)}`;
  return /^\d/.test(address.trim()) ? titleCase(address) : `A building on ${titleCase(address)} (${lot})`;
};

/** "240 1 AVENUE" → "240 1st Avenue": the city's records write numbered streets without the ordinal. */
export const titleCase = (x: string) =>
  x === x.toUpperCase()
    ? x
        .toLowerCase()
        .replace(/(^|[\s\-/(&])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
        .replace(/(?<=\S )(\d+)(?= (?:Street|Avenue|Road|Place|Drive|Lane|Court|Terrace|St|Ave|Rd|Pl)\b)/g, (n) =>
          ordinal(Number(n)),
        )
    : x;
const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
