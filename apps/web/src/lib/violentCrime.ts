// Violent crime citywide, as NYPD counts it each week in CompStat: murder and non-negligent
// manslaughter, rape, robbery and felony assault. The complaint datasets on the open data portal
// count by the date a crime happened and leave rape out of their located rows, so their yearly sums
// differ from NYPD's published totals; this answer uses NYPD's own figures so its numbers match the
// ones the department and the press quote.
//
// Full years: NYPD "Seven Major Felony Offenses, 2000-2025" (historical crime data; 2000-2005 from
// the OCCB Comfinal tapes, 2006 on from the CDW Omniform and complaint follow-up systems).
// This year to date: the citywide CompStat report (cs-en-us-city.pdf), week ending YTD.through.
// Both are preliminary for recent weeks; update YTD from each week's report.
import type { Query } from "@bludhaven/schema";

export const CRIMES = ["murder", "rape", "robbery", "assault"] as const;
export type Crime = (typeof CRIMES)[number];
export type Counts = Record<Crime, number>;

/** [year, murder, rape, robbery, felony assault]. */
const ROWS: [number, number, number, number, number][] = [
  [2000, 673, 2068, 32562, 25924],
  [2001, 649, 1981, 28202, 23453],
  [2002, 587, 2144, 27229, 21147],
  [2003, 597, 2070, 25989, 19139],
  [2004, 570, 1905, 24373, 18622],
  [2005, 539, 1858, 24722, 17750],
  [2006, 596, 1525, 23739, 17309],
  [2007, 496, 1351, 21809, 17493],
  [2008, 523, 1299, 22401, 16284],
  [2009, 471, 1205, 18601, 16773],
  [2010, 536, 1373, 19486, 16956],
  [2011, 515, 1420, 19717, 18482],
  [2012, 419, 1445, 20144, 19381],
  [2013, 335, 1378, 19128, 20297],
  [2014, 333, 1352, 16539, 20207],
  [2015, 352, 1438, 16931, 20270],
  [2016, 335, 1438, 15500, 20847],
  [2017, 292, 1449, 13956, 20052],
  [2018, 295, 1794, 12913, 20208],
  [2019, 319, 1755, 13371, 20698],
  [2020, 468, 1427, 13106, 20572],
  [2021, 488, 1491, 13831, 22835],
  [2022, 438, 1617, 17411, 26063],
  [2023, 391, 1455, 16910, 27876],
  [2024, 382, 1748, 16580, 29461],
  [2025, 309, 2048, 15075, 29838],
];

export const YEARS: { year: number; c: Counts }[] = ROWS.map(([year, murder, rape, robbery, assault]) => ({
  year,
  c: { murder, rape, robbery, assault },
}));

/** This year through the CompStat week ending `through`, and the same weeks of last year. */
export const YTD: { year: number; through: string; now: Counts; last: Counts } = {
  year: 2026,
  through: "2026-11-29",
  now: { murder: 253, rape: 1915, robbery: 12311, assault: 27881 },
  last: { murder: 293, rape: 1895, robbery: 14005, assault: 27534 },
};

export const SOURCE_YEARS =
  "https://www.nyc.gov/assets/nypd/downloads/pdf/analysis_and_planning/historical-crime-data/seven-major-felony-offenses-2000-2025.pdf";
export const SOURCE_WEEK = "https://www.nyc.gov/assets/nypd/downloads/pdf/crime_statistics/cs-en-us-city.pdf";

/** One year on file by position; the table above is never empty. */
function yearAt(i: number) {
  const y = YEARS[i];
  if (!y) throw new Error("violentCrime: no year at " + i);
  return y;
}
/** The first and the latest full year on file. */
export const FIRST = yearAt(0);
export const LAST = yearAt(YEARS.length - 1);

export const total = (c: Counts) => c.murder + c.rape + c.robbery + c.assault;

/**
 * This year's total if the rest of it runs as the same weeks did last year: the year to date times
 * last year's full total over its year to date. Undefined once the full year is on file.
 */
export function projected(ytd = YTD, years = YEARS): number | undefined {
  const lastFull = years.find((y) => y.year === ytd.year - 1);
  if (!lastFull || years.some((y) => y.year === ytd.year)) return undefined;
  return Math.round((total(ytd.now) * total(lastFull.c)) / total(ytd.last));
}

/** The latest year before `year` with a total at least `n`, or undefined when none on file is. */
export function mostSince(n: number, year: number, years = YEARS): number | undefined {
  return [...years].reverse().find((y) => y.year < year && total(y.c) >= n)?.year;
}

/** The year on file with the fewest (or most) of one crime. */
export function extreme(crime: Crime, dir: "min" | "max", years = YEARS): { year: number; n: number } {
  const pick = years.reduce((a, b) => ((dir === "min" ? b.c[crime] < a.c[crime] : b.c[crime] > a.c[crime]) ? b : a));
  return { year: pick.year, n: pick.c[crime] };
}

const PLACE_ELSEWHERE =
  /\b(?:in|near|around|at|for|by|en|cerca de)\s+(?!(?:nyc|new york(?: city)?|the city|the five boroughs|ny|la ciudad|nueva york|(?:19|20)\d\d|year|years|a[ñn]os?|each|every|the (?:last|past)|an?|all|its|record|historic\w*|(?:the )?(?:lowest|highest)|un|su|m[ií]nimos?|m[aá]ximos?|nivel\w*|this|that|times?)\b)[a-z0-9]/i;
const BOROUGH = /\b(manhattan|brooklyn|queens|bronx|staten island)\b/i;
/** Violent crime by name, in English or Spanish. */
const VIOLENT =
  /\bviolent (?:crimes?|felon(?:y|ies)|offen[cs]es)\b|\bviolent crime rate\b|\b(?:cr[ií]men(?:es)?|delitos?) violentos?\b|\bdelincuencia violenta\b/i;
/** "Is crime at an all-time low?": the claim this answer settles, with or without "violent". */
const RECORD =
  /\bcrimes?\b.*\b(?:all[- ]time (?:low|high)|record (?:low|high)|lowest ever|highest ever|m[ií]nimo hist[oó]rico|m[aá]ximo hist[oó]rico)\b/i;

/**
 * Violent crime across the whole city ("violent crime in NYC by year", "is violent crime at an
 * all-time low"). A neighborhood, borough or address named is a place question, answered elsewhere.
 */
export const violentAsked = (q: string) =>
  (VIOLENT.test(q) || RECORD.test(q)) && !BOROUGH.test(q) && !PLACE_ELSEWHERE.test(q.replace(VIOLENT, " "));

/**
 * The answer's own measure id: not a published set, so the map draws no layer for it (a precinct
 * layer would read as the answer and has no violent-crime category).
 */
export const VIOLENT_SET = "violentcrime";

/** The query the answer reads from (features/place/ViolentCrime): NYPD's counts, year by year. */
export const violentQuery = (): Query => ({
  op: "trend",
  entities: [{ kind: "city", id: "nyc" }],
  time: { kind: "series" },
  norm: { kind: "raw" },
  measures: [{ dataset: VIOLENT_SET }],
});

export const isViolentQuery = (x: Query) => {
  const m = x.measures[0];
  return x.op === "trend" && !!m && "dataset" in m && m.dataset === VIOLENT_SET;
};
