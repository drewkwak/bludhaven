// When is rent cheapest in a neighborhood (the cheapest-month study, PR #237): StreetEasy's median
// asking rent by calendar month against its own 12-month trend, 2010 to 2025 without 2020 and 2021.
// Only derived figures live here; the series belong to StreetEasy, which published use must cite.
// The study page (features/studies/season.server) and Ask's answer (features/place/RentSeason) share it.

import { m } from "../paraglide/messages.js";
import { longMonth } from "./calendar";

export type Month = "Jan" | "Feb" | "Mar" | "Apr" | "May" | "Jun" | "Jul" | "Aug" | "Sep" | "Oct" | "Nov" | "Dec";
export type SeasonPlace = {
  name: string;
  boro: string;
  /** The cheapest month on average. */
  lo: Month;
  /** January and February against July and August, % (negative: winter is cheaper). */
  gap: number;
  /** Years in which January and February came in under July and August, of `years`. */
  won: number;
  years: number;
};

/** The 44 neighborhoods with at least 150 rentals listed in a typical month since 2022. */
export const SEASON_PLACES: SeasonPlace[] = [
  { name: "Battery Park City", boro: "Manhattan", lo: "Mar", gap: -9.6, won: 13, years: 13 },
  { name: "East Village", boro: "Manhattan", lo: "Dec", gap: -7.0, won: 13, years: 13 },
  { name: "Greenpoint", boro: "Brooklyn", lo: "Feb", gap: -7.0, won: 13, years: 13 },
  { name: "Central Harlem", boro: "Manhattan", lo: "Jan", gap: -6.7, won: 11, years: 13 },
  { name: "Bushwick", boro: "Brooklyn", lo: "Jan", gap: -6.1, won: 13, years: 13 },
  { name: "Crown Heights", boro: "Brooklyn", lo: "Dec", gap: -6.0, won: 12, years: 13 },
  { name: "Fort Greene", boro: "Brooklyn", lo: "Jan", gap: -5.7, won: 12, years: 13 },
  { name: "Tribeca", boro: "Manhattan", lo: "Mar", gap: -5.6, won: 10, years: 13 },
  { name: "Bedford-Stuyvesant", boro: "Brooklyn", lo: "Mar", gap: -5.2, won: 12, years: 13 },
  { name: "Astoria", boro: "Queens", lo: "Feb", gap: -5.1, won: 12, years: 13 },
  { name: "Prospect Heights", boro: "Brooklyn", lo: "Jan", gap: -5.1, won: 12, years: 13 },
  { name: "Prospect Lefferts Gardens", boro: "Brooklyn", lo: "Nov", gap: -5.0, won: 10, years: 13 },
  { name: "Long Island City", boro: "Queens", lo: "Jan", gap: -4.9, won: 11, years: 13 },
  { name: "Williamsburg", boro: "Brooklyn", lo: "Dec", gap: -4.8, won: 11, years: 13 },
  { name: "Ridgewood", boro: "Queens", lo: "Jan", gap: -4.7, won: 11, years: 13 },
  { name: "Flatbush", boro: "Brooklyn", lo: "Dec", gap: -4.4, won: 11, years: 13 },
  { name: "Midwood", boro: "Brooklyn", lo: "Jan", gap: -4.2, won: 10, years: 13 },
  { name: "Hamilton Heights", boro: "Manhattan", lo: "Apr", gap: -4.1, won: 11, years: 13 },
  { name: "East Harlem", boro: "Manhattan", lo: "Dec", gap: -4.1, won: 11, years: 13 },
  { name: "Lower East Side", boro: "Manhattan", lo: "Dec", gap: -4.0, won: 11, years: 13 },
  { name: "Park Slope", boro: "Brooklyn", lo: "Mar", gap: -3.6, won: 12, years: 13 },
  { name: "Forest Hills", boro: "Queens", lo: "Mar", gap: -3.4, won: 13, years: 13 },
  { name: "East Flatbush", boro: "Brooklyn", lo: "Nov", gap: -3.2, won: 9, years: 13 },
  { name: "Downtown Brooklyn", boro: "Brooklyn", lo: "Jan", gap: -3.2, won: 11, years: 13 },
  { name: "Midtown South", boro: "Manhattan", lo: "Mar", gap: -3.2, won: 11, years: 13 },
  { name: "Bay Ridge", boro: "Brooklyn", lo: "Mar", gap: -3.1, won: 10, years: 13 },
  { name: "Flatiron", boro: "Manhattan", lo: "Dec", gap: -3.1, won: 10, years: 13 },
  { name: "Midtown East", boro: "Manhattan", lo: "Jan", gap: -3.0, won: 12, years: 13 },
  { name: "Flushing", boro: "Queens", lo: "Feb", gap: -2.9, won: 10, years: 13 },
  { name: "Brooklyn Heights", boro: "Brooklyn", lo: "May", gap: -2.8, won: 7, years: 13 },
  { name: "Washington Heights", boro: "Manhattan", lo: "Nov", gap: -2.6, won: 11, years: 13 },
  { name: "Midtown West", boro: "Manhattan", lo: "Dec", gap: -2.5, won: 11, years: 13 },
  { name: "Financial District", boro: "Manhattan", lo: "Jan", gap: -2.1, won: 11, years: 13 },
  { name: "Clinton Hill", boro: "Brooklyn", lo: "Jan", gap: -1.9, won: 10, years: 13 },
  { name: "Chelsea", boro: "Manhattan", lo: "Dec", gap: -1.8, won: 12, years: 13 },
  { name: "Upper West Side", boro: "Manhattan", lo: "Apr", gap: -1.8, won: 12, years: 13 },
  { name: "West Village", boro: "Manhattan", lo: "Mar", gap: -0.5, won: 9, years: 13 },
  { name: "Jamaica", boro: "Queens", lo: "Apr", gap: -0.3, won: 7, years: 12 },
  { name: "Midtown", boro: "Manhattan", lo: "Dec", gap: 0.1, won: 7, years: 13 },
  { name: "Upper East Side", boro: "Manhattan", lo: "Apr", gap: 0.2, won: 4, years: 13 },
  { name: "Gramercy Park", boro: "Manhattan", lo: "Apr", gap: 0.5, won: 3, years: 13 },
  { name: "Mott Haven", boro: "Bronx", lo: "Aug", gap: 1.1, won: 7, years: 13 },
  { name: "Greenwich Village", boro: "Manhattan", lo: "Jul", gap: 2.3, won: 3, years: 13 },
  { name: "Soho", boro: "Manhattan", lo: "Jul", gap: 9.2, won: 2, years: 13 },
];

/** Each borough's cheapest and priciest month and the gap between them, %. Staten Island has too few listings. */
export const BORO_SEASONS: Record<string, { lo: Month; hi: Month; gap: number }> = {
  Brooklyn: { lo: "Feb", hi: "Aug", gap: 6.4 },
  Queens: { lo: "Feb", hi: "Aug", gap: 6.4 },
  Bronx: { lo: "Jan", hi: "Jun", gap: 4.6 },
  Manhattan: { lo: "Jan", hi: "Sep", gap: 3.4 },
};
/** Citywide: winter against August, % (StreetEasy), and the years winter came in cheaper. */
export const CITY_SEASON = { lo: "Feb" as Month, hi: "Aug" as Month, gap: 5.1, won: 14, years: 15 };

const MONTH_INDEX: Record<Month, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** The month's full name in the page's language: "February", "febrero". */
export const monthName = (mo: Month) => longMonth(MONTH_INDEX[mo]);

/** "When's the cheapest time to rent in Astoria?", "best month to sign a lease", "is rent cheaper in winter?" */
export function seasonQuestion(q: string): boolean {
  const s = q.toLowerCase();
  if (/\b(neighbou?rhoods?|areas|places|boroughs|where)\b/.test(s)) return false;
  return (
    /\b(cheapest|best|cheaper|right|good|ideal|smartest|lowest)\b[^?]*\b(time|month|months|season|time of (the )?year)\b[^?]*\b(rent|lease|move|sign|look|apartment|hunt)/.test(
      s,
    ) ||
    /\bwhen\b[^?]*\b(rent|rents|lease|move|apartment)\b[^?]*\b(cheap\w*|lowest|less|lower|deal|drop|fall|go down)\b/.test(
      s,
    ) ||
    /\b(month|months|time of (the )?year|season)\b[^?]*\b(cheapest|best|cheaper|lowest)\b[^?]*\b(rent|lease|move)/.test(
      s,
    ) ||
    /\b(are|is) (rents?|rent prices) (cheaper|lower)\b[^?]*\b(winter|summer|spring|fall|autumn|month)/.test(s) ||
    /\b(rent|rents)\b[^?]*\b(seasonal\w*|by month|by season|each month|cheapest month)\b/.test(s)
  );
}

const norm = (x: string) =>
  x
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const BY_NORM = new Map(SEASON_PLACES.map((p) => [norm(p.name), p]));
const ALIAS: Record<string, string> = {
  "bed stuy": "bedford stuyvesant",
  lic: "long island city",
  fidi: "financial district",
  les: "lower east side",
  ues: "upper east side",
  uws: "upper west side",
};

/** The study's neighborhood for a name the city uses ("Bedford-Stuyvesant (West)", "Long Island City-Hunters Point"), or the question's own words. */
export function seasonPlace(names: readonly string[], q = ""): SeasonPlace | undefined {
  const qs = ` ${norm(q)} `;
  for (const [a, b] of Object.entries(ALIAS)) if (qs.includes(` ${a} `)) return BY_NORM.get(b);
  const inQ = [...BY_NORM].filter(([k]) => qs.includes(` ${k} `)).sort((a, b) => b[0].length - a[0].length)[0];
  if (inQ) return inQ[1];
  for (const n of names) {
    const base = norm(n.replace(/\s*\(.*\)$/, ""));
    const hit = [...BY_NORM]
      .filter(([k]) => base === k || base.startsWith(`${k} `))
      .sort((a, b) => b[0].length - a[0].length)[0];
    if (hit) return hit[1];
  }
  return undefined;
}

export interface SeasonRead {
  where: string;
  lo: Month;
  /** Winter against summer for a place (January and February against July and August), or for a
   * borough or the city its cheapest month against its priciest, `hi`; %, negative is cheaper. */
  gap: number;
  hi?: Month;
  won?: number;
  years?: number;
  /** Where the figure comes from when the place has too few listings of its own. */
  from: "place" | "borough" | "city";
}

/** The call in words: "February is the cheapest month to rent in Astoria: … about 5% under July and August." */
export function seasonHeadline(r: SeasonRead): string {
  const v = { where: r.where, pct: Math.max(1, Math.round(Math.abs(r.gap))), lo: monthName(r.lo) };
  // A sentence that opens with a month is capitalized here: Spanish month names are lower case.
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  if (r.hi) {
    const w = { ...v, hi: monthName(r.hi) };
    return cap(r.from === "borough" ? m.tpl_season_cheapest_across(w) : m.tpl_season_cheapest_in(w));
  }
  if (r.gap > -1) return r.gap >= 1 ? m.tpl_season_winter_above(v) : m.tpl_season_winter_level(v);
  return cap(m.tpl_season_cheapest_winter(v));
}

/** The figure for a place: its own when it has enough listings, else its borough's, else the city's. */
export function seasonRead(names: readonly string[], boro: string | undefined, q = ""): SeasonRead {
  const p = seasonPlace(names, q);
  if (p) return { where: p.name, lo: p.lo, gap: p.gap, won: p.won, years: p.years, from: "place" };
  const b = boro ? BORO_SEASONS[boro] : undefined;
  if (b) return { where: boro!, lo: b.lo, hi: b.hi, gap: -b.gap, from: "borough" };
  return {
    where: "New York City",
    lo: CITY_SEASON.lo,
    hi: CITY_SEASON.hi,
    gap: -CITY_SEASON.gap,
    won: CITY_SEASON.won,
    years: CITY_SEASON.years,
    from: "city",
  };
}
