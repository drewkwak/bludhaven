// Who lives in a place, by Hispanic or Latino origin and race (ACS B03002), for "People here"
// (features/place/People). Hispanic is of any race; the race groups are people who are not
// Hispanic, so the groups sum to everyone.
import { acsValue, type AcsFieldName, type AcsSet, type AskAnswer } from "@bludhaven/schema";
import { m as msg } from "../paraglide/messages.js";
import { clauseSep } from "./andList";

export const GROUPS: { readonly label: string; fields: AcsFieldName[] }[] = [
  { get label() { return msg.tpl_people_hispanic(); }, fields: ["hispanic"] },
  { get label() { return msg.tpl_people_white(); }, fields: ["nh_white"] },
  { get label() { return msg.tpl_people_black(); }, fields: ["nh_black"] },
  { get label() { return msg.tpl_people_asian(); }, fields: ["nh_asian"] },
  { get label() { return msg.tpl_people_other(); }, fields: ["nh_two_or_more", "nh_other", "nh_aian", "nh_nhpi"] },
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
    .join(clauseSep());
}

/** "Who lives here", "ethnic makeup": a question the People here block answers, with no map of its own. */
export const PEOPLE_RE = /\b(who (?:\w+ ){0,2}lives?|ethnic\w*|ethnicity|race|races|racial|demographic\w*|diversity|hispanic|latino|latinx|people here|who are the people|(?:black|white|asian|african american) (?:people|residents|population|americans|families|households)|(?:percent|percentage|share|proportion) of (?:black|white|asian|african american)\b)\b/i;

/**
 * A question the census block answers: who lives there, or how many people, households, renters,
 * or their income ("median income in Washington Heights", "how many people live in Long Island City").
 */
export const CENSUS_RE = new RegExp(
  `${PEOPLE_RE.source}|\\b(population|populated|how many (?:people|residents|households|families)(?! (?:got|get|were|was|have been|are being|died|evicted|killed|injured|shot))|(?:people|residents|families) live|(?:median|household|average|typical) (?:household )?incomes?|incomes? (?:in|of|for|here)|how much do (?:people|residents|households|families) (?:earn|make)|households|(?:share|percent|%|how many) (?:of )?(?:renters|owners|homeowners)|renters (?:vs|or|and) owners)\\b`,
  "i",
);

// A ranking of places by who lives there ("which neighborhood has the fewest Black people",
// "whitest part of Brooklyn", "most diverse neighborhood"). The app never ranks, sorts or labels
// places by race: it says so, and offers a named place's census mix instead. A measure asked "by
// race" ("noise complaints by race") ranks the measure, not people, so it is not one of these.
const GROUP = "(?:black|white|asian|hispanic|latin[oax]s?|latine|african[- ]americans?|caucasian|(?:racial |ethnic )?minorit\\w*|people of colou?r|poc)";
/** What may follow the group word: people, places or the end. "White noise" and "black mold" never match. */
const AFTER = "(?=\\s*(?:$|[?.!,;:]|(?:people|persons?|residents?|population|folks|families|households?|kids|children|new yorkers|americans|neighbou?rhoods?|areas?|parts?|communit\\w*|zip ?codes?|tracts?|blocks?|boroughs?|in|of|on|live|living|lives)\\b))";
const RANK_RACE = [
  new RegExp(`\\b(?:most|least|fewest|highest|lowest|biggest|largest|smallest|greatest|more|fewer|less|top|bottom)\\b(?:\\s+(?:amount|number|share|percent\\w*|%|proportion|concentration|density|population|count)\\s+of)?(?:\\s+(?:the|a))?\\s+${GROUP}${AFTER}`, "i"),
  /\b(?:whitest|blackest|(?:most|least) (?:racially |ethnically )?(?:diverse|segregated|integrated))\b/i,
  new RegExp(`\\bwhere (?:do|does|are|is) (?:most |the most |all )?(?:the )?${GROUP}${AFTER}`, "i"),
  new RegExp(`\\b(?:which|what|list|top|rank)\\b.{0,40}?\\b${GROUP} (?:neighbou?rhoods?|areas?|parts|zip ?codes?|blocks?)\\b`, "i"),
  /\b(?:rank|sort|order)(?:ed|ing|s)?\s+(?:(?!by\b)\w+\s+){0,3}by\s+(?:race|ethnicity|racial|demographic\w*)\b/i,
];

export const ranksByRace = (q: string): boolean => RANK_RACE.some((re) => re.test(q));

/** The built-in answer to a ranking by race: no list, a plain reason, and a named place's mix to open. */
export function raceRankAnswer(place?: string): AskAnswer {
  const example = place ?? "Astoria";
  return {
    search: {}, headline: "", assumptions: [],
    message: msg.tpl_people_no_rank({ example }),
    followups: [`who lives in ${example}`, ...(place ? [] : ["who lives in Harlem"])],
    how: { route: "local", models: [], cost: 0, ms: 0 },
  };
}
