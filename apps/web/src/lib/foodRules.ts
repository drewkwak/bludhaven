// How NYC grades restaurants, in plain words: the score bands, the three kinds of violation DOHMH
// scores, a plain group and a short meaning for each common violation code, and how often each code is
// cited across the city. Pure and small, so the restaurant page, the grades guide and the search box
// share it.
//
// Sources (DOHMH): "How We Score and Grade", the inspection cycle overview, the restaurant grading FAQ,
// and "Food Service Establishment Inspection Scoring Parameters: A Guide to Conditions", which marks
// the public health hazards. Shares are computed from DOHMH's restaurant inspection results (Socrata
// 43nn-pn8j) over the three years to SHARE_AS_OF: the share of inspected restaurants cited for a code
// at least once.

import type { Locale } from "./i18n";
import { PLAIN } from "./foodPlain";

/** Score bands: points found at an inspection; lower is better. */
export const BAND_A = 13;
export const BAND_B = 27;
export const bandOf = (score: number): "A" | "B" | "C" => (score <= BAND_A ? "A" : score <= BAND_B ? "B" : "C");

/** Minimum points DOHMH gives a violation of each kind; more of it found means more points. */
export const MIN_POINTS = { hazard: 7, critical: 5, general: 2 } as const;

export const SHARE_AS_OF = "2026-11-25";
/** Restaurants inspected in the three years the shares cover. */
export const SHARE_RESTAURANTS = 27158;
/** First (initial) cycle inspections in those three years, and how they scored. */
export const FIRST_INSPECTIONS = { n: 41148, median: 13, a: 0.6, b: 0.22, c: 0.18 } as const;

/**
 * Public health hazards: marked "*" in DOHMH's Guide to Conditions. They must be fixed before the
 * inspector leaves, or DOHMH can close the restaurant.
 */
const HAZARD = new Set([
  "02A",
  "02B",
  "02G",
  "02H",
  "02J",
  "03A",
  "03B",
  "03C",
  "03D",
  "03E",
  "03F",
  "04B",
  "04C",
  "04D",
  "04E",
  "04F",
  "04G",
  "04H",
  "05A",
  "05B",
  "06G",
]);

/** DOHMH's critical flag by code family, as the open data sets it: items 02–07, and operating without a permit. */
export const criticalOf = (code: string) => /^0[2-7][A-Z]$/.test(code) || code === "18-01";

export type Tier = "hazard" | "critical" | "general" | "unscored";

/**
 * A code's kind. `critical` is DOHMH's own flag (the open data marks hazards critical too). Codes from
 * other laws (smoking, menu labeling, plastics, posted signs: "15-27", "20-06") are not sanitary
 * violations and do not count toward the grade.
 */
export function tierOf(code: string, critical: boolean): Tier {
  if (HAZARD.has(code)) return "hazard";
  if (/^(15|16|18|19|20)-\d\d$|^(15|16|18|20)[A-Z]\d?$/.test(code)) return "unscored";
  return critical ? "critical" : "general";
}

export type Group = "temp" | "source" | "pests" | "contam" | "hygiene" | "cleaning" | "upkeep" | "training" | "signs";

/** The plain group a code belongs to, from its family and a few named exceptions. */
export function groupOf(code: string): Group {
  const named: Record<string, Group> = {
    "04A": "training",
    "04C": "hygiene",
    "04D": "hygiene",
    "04J": "temp",
    "04K": "pests",
    "04L": "pests",
    "04M": "pests",
    "04N": "pests",
    "04O": "pests",
    "05D": "hygiene",
    "05F": "temp",
    "06A": "hygiene",
    "06B": "hygiene",
    "06D": "cleaning",
    "06G": "training",
    "06H": "training",
    "06I": "training",
    "07A": "training",
    "08A": "pests",
    "08B": "pests",
    "08C": "pests",
    "09C": "upkeep",
    "09D": "upkeep",
    "09E": "signs",
    "10E": "temp",
    "10G": "cleaning",
    "10H": "cleaning",
    "10I": "cleaning",
    "10J": "signs",
    "10M": "signs",
    "18-11": "training",
    "28-06": "pests",
    "28-05": "contam",
  };
  if (named[code]) return named[code];
  const f = code.slice(0, 2);
  if (f === "02") return "temp";
  if (f === "03") return "source";
  if (f === "04" || f === "06" || f === "09") return "contam";
  if (f === "05" || f === "10" || f === "28" || f === "22") return "upkeep";
  return "signs";
}

/** Share of NYC restaurants cited for each code at least once in three years (0.5% and up). */
export const SHARE: Record<string, number> = {
  "10F": 76,
  "08A": 48,
  "10B": 46,
  "06C": 46,
  "06D": 43,
  "02G": 42,
  "02B": 33,
  "04L": 27,
  "04N": 27,
  "10G": 21,
  "04A": 18,
  "04H": 17,
  "06F": 16,
  "05D": 16,
  "06E": 15,
  "08C": 14,
  "06A": 14,
  "09C": 12,
  "04M": 12,
  "10H": 11,
  "09B": 9,
  "02H": 8,
  "09E": 8,
  "04K": 7,
  "20-04": 7,
  "10E": 7,
  "28-06": 7,
  "20-06": 6,
  "20-08": 6,
  "04J": 6,
  "08B": 6,
  "10D": 5,
  "03A": 4,
  "06B": 4,
  "19-06": 3,
  "04C": 3,
  "09A": 3,
  "05F": 3,
  "10A": 3,
  "05H": 3,
  "20-01": 2,
  "28-01": 2,
  "19-10": 2,
  "28-05": 2,
  "05C": 2,
  "19-07": 1,
  "03I": 1,
  "16-02": 1,
  "16-03": 1,
  "02C": 1,
  "28-03": 1,
  "03B": 1,
  "02A": 1,
  "02F": 1,
  "10C": 1,
  "05E": 1,
  "04O": 1,
  "05A": 1,
  "06G": 1,
  "18-11": 1,
  "28-04": 1,
  "04F": 1,
  "04E": 1,
};

/**
 * A serious citation (public health hazard or critical) that few restaurants get: cited at this share
 * of NYC restaurants or fewer in three years. The page says so, since it sets one apart.
 */
export const UNCOMMON = 10;
export const uncommonSerious = (code: string, tier: Tier) =>
  (tier === "hazard" || tier === "critical") && (SHARE[code] ?? 0) <= UNCOMMON;

/**
 * Findings a restaurant page lists first when its latest inspection has them: pests seen (rats, mice,
 * live roaches, flies), and food or water made unsafe (contaminated or spoiled food, bare hands on
 * ready-to-eat food, sewage, toxic chemicals, a sick worker, food from an unknown source, unsafe water).
 * Codes and words as DOHMH publishes them.
 */
export const FLAG_CODES = ["04K", "04L", "04M", "04N", "04H", "04C", "04F", "04E", "04B", "03A", "03E"] as const;
/** A serious code cited at this many inspections in the window is listed as repeated. */
export const REPEATS = 3;

export { PLAIN };

/** A code's plain meaning in a language, English where that language has none. */
export const plainOf = (code: string, l: Locale): string | undefined => {
  const w = PLAIN[code];
  return w ? (w[l] || w.en) : undefined;
};
export { codeIn, gradesAsked } from "./gradesAsked";
