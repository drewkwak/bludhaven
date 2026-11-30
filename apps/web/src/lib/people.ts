// Who lives in a place, by Hispanic or Latino origin and race (ACS B03002), for "People here"
// (features/place/People). Hispanic is of any race; the race groups are people who are not
// Hispanic, so the groups sum to everyone.
import { acsValue, type AcsFieldName, type AcsSet } from "@bludhaven/schema";

export const GROUPS: { label: string; fields: AcsFieldName[] }[] = [
  { label: "Hispanic or Latino", fields: ["hispanic"] },
  { label: "White", fields: ["nh_white"] },
  { label: "Black", fields: ["nh_black"] },
  { label: "Asian", fields: ["nh_asian"] },
  { label: "Two or more, or another race", fields: ["nh_two_or_more", "nh_other", "nh_aian", "nh_nhpi"] },
];

export interface Share {
  label: string;
  n: number;
  /** Share of everyone, 0–100. */
  pct: number;
  /** The share's 90% margin of error in points (ACS), when the set has margins. */
  moe?: number;
  /** The city's share, 0–100. */
  city: number | null;
}

/** Each group's count and share of the place, and the city's share; undefined when the set has no race fields. */
export function sharesOf(
  acs: Pick<AcsSet, "fields" | "city">,
  row: (number | null)[] | undefined,
): { total: number; rows: Share[] } | undefined {
  if (!row || !acs.fields.includes("hispanic")) return undefined;
  const sum = (r: (number | null)[] | undefined, fs: AcsFieldName[]) =>
    fs.reduce((a, f) => a + (acsValue(acs, r, f).e ?? 0), 0);
  const all = (r: (number | null)[] | undefined) => GROUPS.reduce((a, g) => a + sum(r, g.fields), 0);
  const total = all(row);
  if (!(total > 0)) return undefined;
  const cityRow = acs.city.nyc;
  const cityTotal = all(cityRow);
  // Margins add in quadrature; a share's margin follows the Census Bureau's formula for a proportion.
  const moe2 = (fs: AcsFieldName[]) => fs.reduce((a, f) => a + (acsValue(acs, row, f).m ?? 0) ** 2, 0);
  const totalMoe2 = GROUPS.reduce((a, g) => a + moe2(g.fields), 0);
  const hasMoe = totalMoe2 > 0;
  return {
    total,
    rows: GROUPS.map((g) => {
      const n = sum(row, g.fields);
      const p = n / total;
      const under = moe2(g.fields) - p * p * totalMoe2;
      const moe = hasMoe
        ? (Math.sqrt(under > 0 ? under : moe2(g.fields) + p * p * totalMoe2) / total) * 100
        : undefined;
      return {
        label: g.label,
        n,
        pct: p * 100,
        ...(moe !== undefined ? { moe } : {}),
        city: cityTotal > 0 ? (sum(cityRow, g.fields) / cityTotal) * 100 : null,
      };
    }),
  };
}

/**
 * A place's mix in one line, largest groups first, each with its margin: "87% Hispanic or Latino
 * (±9), 5% Asian (±4), 5% Two or more, or another race (±4)". Descriptive only: shown beside a
 * measure, never used to rank or label a place.
 */
export function mixLine(
  acs: Pick<AcsSet, "fields" | "city">,
  row: (number | null)[] | undefined,
  top = 3,
): string | undefined {
  const got = sharesOf(acs, row);
  if (!got) return undefined;
  const pc = (x: number) => (x < 1 && x > 0 ? "<1%" : `${Math.round(x)}%`);
  return [...got.rows]
    .sort((a, b) => b.pct - a.pct)
    .slice(0, top)
    .map((r) => `${pc(r.pct)} ${r.label}${r.moe !== undefined ? ` (±${Math.max(1, Math.round(r.moe))})` : ""}`)
    .join(", ");
}

/** "Who lives here", "ethnic makeup": a question the People here block answers, with no map of its own. */
export const PEOPLE_RE = /\b(who lives|who live|ethnic\w*|ethnicity|race|races|racial|demographic\w*|diversity|hispanic|latino|latinx|people here|who are the people)\b/i;

/**
 * A question the census block answers: who lives there, or how many people, households, renters,
 * or their income ("median income in Washington Heights", "how many people live in Long Island City").
 */
export const CENSUS_RE = new RegExp(
  `${PEOPLE_RE.source}|\\b(population|populated|how many (?:people|residents|households|families)|(?:people|residents|families) live|(?:median|household|average|typical) (?:household )?incomes?|incomes? (?:in|of|for|here)|how much do (?:people|residents|households|families) (?:earn|make)|households|(?:share|percent|%|how many) (?:of )?(?:renters|owners|homeowners)|renters (?:vs|or|and) owners)\\b`,
  "i",
);
