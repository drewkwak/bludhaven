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
  return {
    total,
    rows: GROUPS.map((g) => {
      const n = sum(row, g.fields);
      return {
        label: g.label,
        n,
        pct: (n / total) * 100,
        city: cityTotal > 0 ? (sum(cityRow, g.fields) / cityTotal) * 100 : null,
      };
    }),
  };
}

/** "Who lives here", "ethnic makeup": a question the People here block answers, with no map of its own. */
export const PEOPLE_RE =
  /\b(who lives|who live|ethnic\w*|ethnicity|race|races|racial|demographic\w*|diversity|hispanic|latino|latinx|people here|who are the people)\b/i;
