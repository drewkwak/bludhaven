// Income limits and other numbers the rules compare against, copied from the city's own screening
// rules so ours agree with ACCESS NYC. Each table names its source and the date it was last
// changed there; the guide is refreshed by NYC Opportunity about quarterly.
//
// Source: NYC Benefits Screening Guide 1.47.0 (Sept 2026), NYC Mayor's Office for Economic
// Opportunity, https://screeningapidocs.cityofnewyork.us/eligibility-guidelines

export interface Source {
  /** Rule id in the city's guide (S2_R007 is SNAP). */
  rule: string;
  /** When the city last changed this rule's numbers, as the guide states it. */
  updated: string;
  guide: "1.47.0";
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
export const HEAP = lim("month", "S2_R019", "2026-02-20", [3473, 4542, 5611, 6680, 7749, 8818, 9018, 9218]);
export const WIC = lim("year", "S2_R022", "2025-07-03", [29526, 40034, 50542, 61050, 71558, 82066, 92574, 103082]);
export const FAIR_FARES = lim(
  "year",
  "S2_R034",
  "2026-09-30",
  [23940, 32460, 40980, 49500, 58020, 66540, 75060, 83580],
);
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
export const LIFELINE = lim("year", "S2_R043", "2025-05-05", [21128, 28553, 35978, 43403, 50828, 58253, 65678, 73103]);
export const SUMMER_EBT = lim("month", "S2_R062", "2026-07", [2413, 3261, 4109, 4957, 5805, 6653, 7501, 8349]);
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

/** EITC: annual earned income limits by qualifying children (0, 1, 2, 3+), married and not. */
export const EITC = {
  married: [26214, 57554, 64430, 68675],
  single: [19104, 50434, 57310, 61555],
  investment: 11950,
  src: { rule: "S2_R006", updated: "2026-03", guide: G } as Source,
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
export const RENT_FREEZE = {
  limit: 50000,
  seniorAge: 62,
  src: { rule: "S2_R015", updated: "2022-02", guide: G } as Source,
};
