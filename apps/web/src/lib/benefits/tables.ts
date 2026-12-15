// Income limits and other numbers the rules compare against, copied from the city's own screening
// rules so ours agree with ACCESS NYC. Each table names its source and the date it was last
// changed there; the guide is refreshed by NYC Opportunity about quarterly.
//
// Source: NYC Benefits Screening Guide 1.47.0 (Sept 2026), NYC Mayor's Office for Economic
// Opportunity, https://screeningapidocs.cityofnewyork.us/eligibility-guidelines

export interface Source {
  /** Rule id in the city's guide (S2_R007 is SNAP). */
  rule: string;
  /** When the numbers last changed, as the source states it. */
  updated: string;
  /**
   * Where the numbers come from: the city's guide, or, where the agency has published newer
   * numbers than the guide carries, the agency itself (named in a comment by the table).
   */
  guide: "1.47.0" | "agency";
}

/** Limits for household sizes 1 to 8, index 0 = 1 person. Monthly unless `per` says year. */
export interface Limits {
  per: "month" | "year";
  sizes: readonly number[];
  src: Source;
}

const G = "1.47.0" as const;
const lim = (per: Limits["per"], rule: string, updated: string, sizes: number[]): Limits => ({
  per,
  sizes,
  src: { rule, updated, guide: G },
});

/** Look up a household size; sizes past 8 grow by the last step, as the federal tables do. */
export function limitFor(t: Limits, size: number): number {
  const s = t.sizes;
  if (size <= s.length) return s[Math.max(0, size - 1)]!;
  const step = s[s.length - 1]! - s[s.length - 2]!;
  return s[s.length - 1]! + step * (size - s.length);
}

export const SNAP_200 = lim("month", "S2_R007", "2026-09", [2660, 3607, 4553, 5500, 6447, 7393, 8340, 9287]);
export const SNAP_150 = lim("month", "S2_R007", "2026-09", [1995, 2705, 3415, 4125, 4835, 5545, 6255, 6965]);
export const SNAP_130 = lim("month", "S2_R007", "2026-09", [1729, 2345, 2960, 3575, 4191, 4806, 5421, 6037]);
/** HEAP 2026-27 (OTDA, opened Nov 2 2026): 60% of state median income. The guide still has 2025-26. */
export const HEAP: Limits = {
  per: "month",
  sizes: [3563, 4659, 5756, 6852, 7948, 9045, 9250, 9456],
  src: { rule: "S2_R019", updated: "2026-11-02", guide: "agency" },
};
export const WIC = lim("year", "S2_R022", "2025-07-03", [29526, 40034, 50542, 61050, 71558, 82066, 92574, 103082]);
/**
 * Fair Fares: 200% of the federal poverty line since Nov 30 2026 (HRA rule amendment, FY2027
 * budget); the guide still has the 150% table.
 */
export const FAIR_FARES: Limits = {
  per: "year",
  sizes: [31920, 43280, 54640, 66000, 77360, 88720, 100080, 111440],
  src: { rule: "S2_R034", updated: "2026-11-30", guide: "agency" },
};
export const MEDICAID_PREGNANT_INFANT = lim(
  "year",
  "S2_R038",
  "2026-04-23",
  [35591, 48258, 60924, 73590, 86257, 98923, 111590, 124256],
);
export const MEDICAID_19_20 = lim(
  "year",
  "S2_R038",
  "2026-04-23",
  [24738, 33542, 42346, 51150, 59954, 68758, 77562, 86366],
);
export const MEDICAID_CHILD = lim(
  "year",
  "S2_R038",
  "2026-04-23",
  [24579, 33326, 42073, 50820, 59568, 68315, 77062, 85809],
);
export const MEDICAID_ADULT = lim(
  "year",
  "S2_R038",
  "2026-04-23",
  [22025, 29864, 37702, 45540, 53379, 61217, 69056, 76894],
);
export const ESSENTIAL_PLAN = lim(
  "year",
  "S2_R058",
  "2026-06-18",
  [31920, 43280, 54640, 66000, 77360, 88720, 100080, 111440],
);
/**
 * Lifeline: 135% of the federal poverty line. The guide has 2025's line; the FCC moves to each new
 * year's line, so this is 135% of the 2026 guidelines.
 */
export const LIFELINE: Limits = {
  per: "year",
  sizes: [21546, 29214, 36882, 44550, 52218, 59886, 67554, 75222],
  src: { rule: "S2_R043", updated: "2026-01", guide: "agency" },
};
/**
 * Summer EBT 2027: the school-meal line (185% of the 2026 poverty line, July 2026 to June 2027), the
 * same yearly figures as WIC's, a month each rounded up. The guide has summer 2026's line.
 */
export const SUMMER_EBT: Limits = {
  per: "month",
  sizes: [2461, 3337, 4212, 5088, 5964, 6839, 7715, 8591],
  src: { rule: "S2_R062", updated: "2026-07", guide: "agency" },
};
/** Child care voucher: the city's table starts at 2 people; size 1 reuses the 2-person limit. */
export const CHILD_CARE_VOUCHER = lim(
  "month",
  "S2_R040",
  "2026-06",
  [6435, 6435, 7949.74, 9463.97, 10978.2, 12492.44, 12776.36, 13060.28],
);

/** Cash Assistance standard of need (monthly), with and without children or a pregnancy. Ref W-203K. */
export const CASH_NEED_FAMILY = lim(
  "month",
  "S2_R010",
  "2023-08",
  [460.1, 574.5, 789, 951.7, 1119.7, 1238.2, 1357.7, 1455.2],
);
export const CASH_NEED_ADULTS = lim(
  "month",
  "S2_R010",
  "2023-08",
  [398.1, 541.5, 675, 813.7, 955.7, 1063.2, 1214.7, 1330.2],
);
/** Earned income disregarded per working person before the Cash Assistance test, monthly. */
export const CASH_WORK_DISREGARD = 150;

/**
 * EITC: annual earned income limits by qualifying children (0, 1, 2, 3+), married and not. Tax year
 * 2026, the returns people file in early 2027 (IRS Rev. Proc. 2025-32); the guide has tax year 2025.
 */
export const EITC = {
  married: [26820, 58863, 65899, 70244],
  single: [19540, 51593, 58629, 62974],
  investment: 12200,
  src: { rule: "S2_R006", updated: "2025-10", guide: "agency" } as Source,
};

export const CTC = {
  minIncome: 2500,
  maxSingle: 200000,
  maxMarried: 400000,
  src: { rule: "S2_R004", updated: "2023-03", guide: G } as Source,
};
export const FREE_TAX_PREP = {
  limit: 68000,
  withDependents: 97000,
  src: { rule: "S2_R039", updated: "2026-03", guide: G } as Source,
};
/**
 * SCRIE and DRIE: $75,000 since July 1 2026 (state budget, adopted by the City Council Oct 2026;
 * nyc.gov/rentfreeze); the guide still has $50,000.
 */
export const RENT_FREEZE = {
  limit: 75000,
  seniorAge: 62,
  src: { rule: "S2_R015", updated: "2026-07-01", guide: "agency" } as Source,
};

// ---- the wider catalog (more.ts) --------------------------------------------------------------
// Rules from the same guide where it has one; otherwise the numbers the agency publishes in the
// city's Benefits and Programs dataset (NYC Open Data kvhd-5fmu, read Dec 15 2026) or on its own site.

const agency = (rule: string, updated: string): Source => ({ rule, updated, guide: "agency" });

/** 200% of the 2026 federal poverty line, a year: Fair Fares, Right to Counsel's full representation. */
export const FPL_200 = FAIR_FARES;
/** Head Start: 100% of the 2026 poverty line (guide S2_R008). */
export const HEAD_START = lim("year", "S2_R008", "2026-01", [15960, 21640, 27320, 33000, 38680, 44360, 50040, 55720]);
/** CSFP senior food box: 130% of the 2026 poverty line (kvhd-5fmu, Apr 2026; the guide has 2024's). */
export const CSFP: Limits = {
  per: "year",
  sizes: [23940, 32460, 40980, 49500, 58020, 66540, 75060, 83580],
  src: agency("S2_R027", "2026-04"),
};
/** Section 8 (kvhd-5fmu, May 2026; the guide has 2024's). */
export const SECTION_8: Limits = {
  per: "year",
  sizes: [59400, 67850, 76350, 84800, 91600, 98400, 105200, 111950],
  src: agency("S2_R013", "2026-05"),
};
export const PUBLIC_HOUSING = lim(
  "year",
  "S2_R035",
  "2026-09-30",
  [90750, 103700, 116650, 129600, 140000, 150350, 160750, 171100],
);
/** Infant and toddler programs, monthly; the table starts at 2 people (kvhd-5fmu, June 2026). */
export const INFANT_TODDLER: Limits = {
  per: "month",
  sizes: [6436, 6436, 7950, 9464, 10978, 12492, 12776, 13060],
  src: agency("S2_R003", "2026-06"),
};
/** Older Adult Employment: 125% of the poverty line. */
export const OLDER_WORKERS = lim("year", "S2_R025", "2025", [19563, 26438, 33313, 40188, 47063, 53938, 60813, 67688]);
export const NURSE_FAMILY = lim(
  "year",
  "S2_R029",
  "2026-02",
  [34900, 47165, 59430, 71695, 83960, 96225, 108490, 120755],
);
export const FAMILY_PLANNING = lim("month", "S2_R031", "2025-05-06", [2909, 3931, 4953, 5975, 6997, 8019, 9041, 10063]);
export const HOUSING_CONNECT = lim(
  "year",
  "S2_R055",
  "2024-08-30",
  [179355, 205095, 230670, 256245, 276705, 297165, 317790, 338250],
);
/** Cooling Assistance reads HEAP's table for its season: the 2026 season used 2025-26's. */
export const COOLING = lim("month", "S2_R033", "2026-02-20", [3473, 4542, 5611, 6680, 7749, 8818, 9018, 9218]);
/** SCHE and DHE: owners' combined income (DOF; $75,000 from July 1 2027). */
export const HOMEOWNER_EXEMPTION = { limit: 58399, src: { rule: "S2_R014", updated: "2017-12", guide: G } as Source };
export const STAR = { limit: 500000, src: { rule: "S2_R012", updated: "2023-03", guide: G } as Source };
/** EPIC (NYS Department of Health, 2026): yearly income, single and married. */
export const EPIC = { single: 75000, married: 100000, src: agency("", "2026") };
/**
 * Medicare Savings Program, New York 2026: the QI line a month, one person and a couple, after a $20
 * disregard; no asset test.
 */
export const MEDICARE_SAVINGS = { single: 2494, couple: 3375, disregard: 20, src: agency("", "2026") };
