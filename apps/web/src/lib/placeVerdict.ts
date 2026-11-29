// "Is Bushwick safe?", "is Astoria noisy?" (QA-48): a plain call on one neighborhood, the way a
// building gets one (lib/buildingVerdict). Each measure is the place's own rate per 1,000 residents
// against the city's, with where it falls among every residential neighborhood. A measure counts
// against the place when it is at least a quarter above the city's rate and in the city's upper
// third; for it, a quarter below and in the lower third. The call follows from how many lean each way.
import type { MeasureRef, Query } from "@bludhaven/schema";

export type PlaceCall = "yes" | "typical" | "mixed" | "no";
export type Side = "worse" | "better" | "same";

/** A neighborhood judgment the bar answers: its measures (higher is worse on each) and its words. */
export interface PlaceTopic {
  key: string;
  /** The answer's label, also its region name: "Is it safe". */
  label: string;
  measures: (MeasureRef & { words: string })[];
  calls: Record<PlaceCall, string>;
  /** The note's sources, in plain words. */
  sources: string;
  /** What the measure is not, said before anything else when it could be misread ("inspections, not rats"). */
  caveat?: string;
  /** Follow-up questions about the place: [label, question]. */
  more: (name: string) => [string, string][];
}

export const PLACE_TOPICS: Record<string, PlaceTopic> = {
  safety: {
    key: "safety",
    label: "Is it safe",
    measures: [
      { dataset: "nypd", cat: "felony", words: "serious crimes reported" },
      { dataset: "shootings", words: "shootings" },
      { dataset: "collisions", cat: "pedestrians_injured", words: "pedestrians hurt by cars" },
    ],
    calls: {
      yes: "Safer than most of the city",
      typical: "About as safe as the city overall",
      mixed: "Mixed",
      no: "Less safe than most of the city",
    },
    sources: "Sources: NYPD crime complaints and shootings, and police-reported crashes.",
    more: (n) => [
      [`Is crime going up in ${n}?`, `is crime going up in ${n}`],
      ["Safest neighborhoods", "safest neighborhoods"],
    ],
  },
  noise: {
    key: "noise",
    label: "Is it noisy",
    measures: [{ dataset: "311x", cat: "noise", words: "noise complaints" }],
    calls: {
      yes: "Quieter than most of the city",
      typical: "About as noisy as the city overall",
      mixed: "Mixed",
      no: "Noisier than most of the city",
    },
    sources: "Source: noise complaints to 311.",
    more: (n) => [
      [`Is ${n} loud at night?`, `is ${n} loud at night`],
      ["Where is noise worst?", "where are noise complaints highest"],
    ],
  },
  rent: {
    key: "rent",
    label: "Is it expensive",
    measures: [{ dataset: "rent", words: "median rent" }],
    calls: {
      yes: "Cheaper than most of the city",
      typical: "About typical for the city",
      mixed: "Mixed",
      no: "More expensive than most of the city",
    },
    sources: "Source: the Census Bureau's American Community Survey, five-year estimates, in today's dollars.",
    more: (n) => [
      [`Is rent going up in ${n}?`, `is rent going up in ${n}`],
      ["Most affordable neighborhoods", "most affordable neighborhoods"],
    ],
  },
  rats: {
    key: "rats",
    label: "Does it have rats",
    measures: [{ dataset: "rodents", cat: "failed-for-rat-activity", words: "inspections that found rats" }],
    calls: {
      yes: "Fewer rats than most of the city",
      typical: "About as many rats as the city overall",
      mixed: "Mixed",
      no: "More rats than most of the city",
    },
    sources:
      "Source: the city's rat inspections, which go where people complain, so a neighborhood that calls less can look cleaner.",
    caveat:
      "This counts inspections that found rats, not rats. Inspectors go where people complain, so a high rate means many confirmed complaints, not a count of the animals.",
    more: (n) => [[`Everything about ${n}`, `everything about ${n}`]],
  },
};

/** "Is Bushwick safe", "is Astoria noisy", "does Bed-Stuy have rats": one place's judgment, not a rank. */
export function placeTopicOf(q: string): PlaceTopic | undefined {
  const s = q.toLowerCase();
  // Ranks ("safest neighborhoods", "where is it loudest") are for lib/askLocal's rank routes.
  if (
    /\b(safest|most dangerous|least safe|loudest|noisiest|quietest|most rats|worst|cheapest|most (expensive|affordable)|least|which|where|rank\w*|top)\b/.test(
      s,
    )
  )
    return undefined;
  if (/\b(neighbou?rhoods|areas|places|tracts|zip codes|zips)\b/.test(s)) return undefined;
  // A building's or a block's question is lib/buildingVerdict's or the dossier's.
  if (/\b(building|apartment|apt|block|street|landlord|address)\b/.test(s)) return undefined;
  if (
    /\b(safe|safety|unsafe|dangerous|crime|crimes|criminal|sketchy|shady|violent)\b/.test(s) &&
    /^\s*(is|are|how|would|should|will|can|does|do)\b|\b(safe|dangerous|sketchy|shady) (to|for|at|enough)\b|\bsafe\??\s*$/.test(
      s,
    )
  )
    return PLACE_TOPICS.safety;
  // "Loud at night" is the night-noise answer's (lib/askLocal nightNoisePlace).
  if (
    /\b(noisy|noise|loud|quiet)\b/.test(s) &&
    !/\b(night|nights|late|evening|weekends?|sleep)\b/.test(s) &&
    /^\s*(is|are|how|would|will|does|do)\b/.test(s)
  )
    return PLACE_TOPICS.noise;
  if (
    /\b(expensive|pricey|pricy|affordable|cheap|costly|overpriced)\b/.test(s) &&
    !/\b(stabili[sz]ed|regulated)\b/.test(s) &&
    /^\s*(is|are|how|would|will|can)\b/.test(s)
  )
    return PLACE_TOPICS.rent;
  if (
    /\b(rats?|rodents?|mice|vermin|ratty)\b/.test(s) &&
    !/\b(restaurants?|eater(y|ies)|food)\b/.test(s) &&
    /^\s*(is|are|how|would|will|does|do|any)\b/.test(s)
  )
    return PLACE_TOPICS.rats;
  return undefined;
}

export interface RateIn {
  id: string;
  n: number;
  den: number;
}
export interface MeasureRead {
  key: string;
  words: string;
  /** The place's count and residents (its neighborhoods summed), and its rate per 1,000. */
  n: number;
  den: number;
  rate: number;
  /** The city's rate per 1,000 over the same neighborhoods. */
  city: number;
  ratio: number;
  /** Share of neighborhoods with a lower rate, 0..100. */
  pct: number;
  /** How many neighborhoods the share is among. */
  among: number;
  side: Side;
}

const UP = 1.25;
const DOWN = 0.8;

/** One measure for the place `ids` (several when a name covers several neighborhoods), against every row. */
export function readMeasure(
  key: string,
  words: string,
  rows: readonly RateIn[],
  ids: readonly string[],
): MeasureRead | undefined {
  const mine = rows.filter((r) => ids.includes(r.id));
  if (!mine.length || rows.length < 10) return undefined;
  const n = mine.reduce((a, r) => a + r.n, 0);
  const den = mine.reduce((a, r) => a + r.den, 0);
  const allN = rows.reduce((a, r) => a + r.n, 0);
  const allDen = rows.reduce((a, r) => a + r.den, 0);
  if (!den || !allDen) return undefined;
  const rate = (n / den) * 1000;
  const city = (allN / allDen) * 1000;
  const ratio = city ? rate / city : 1;
  const pct = Math.round((rows.filter((r) => (r.n / r.den) * 1000 < rate).length / rows.length) * 100);
  const side: Side = ratio >= UP && pct >= 67 ? "worse" : ratio <= DOWN && pct <= 33 ? "better" : "same";
  return { key, words, n, den, rate, city, ratio, pct, among: rows.length, side };
}

/** The call from the measures: one measure decides alone; with several, two leaning one way do. */
export function placeCall(ms: readonly MeasureRead[]): PlaceCall | undefined {
  if (!ms.length) return undefined;
  const w = ms.filter((m) => m.side === "worse").length;
  const b = ms.filter((m) => m.side === "better").length;
  if (ms.length === 1) return w ? "no" : b ? "yes" : "typical";
  if (w >= 2 && w > b) return "no";
  if (w >= 1) return "mixed";
  return b >= 2 ? "yes" : "typical";
}

const r1 = (x: number) => (Math.round(x * 10) / 10).toString();

/** "about 1.6 times the city's rate of shootings", "about 40% fewer shootings than the city". */
export function versusCity(m: Pick<MeasureRead, "ratio" | "words" | "side">): string {
  if (m.side === "worse" || m.ratio >= UP) return `about ${r1(m.ratio)} times the city's rate of ${m.words}`;
  if (m.side === "better" || m.ratio <= DOWN)
    return m.ratio < 0.5
      ? `under half the city's rate of ${m.words}`
      : `about ${Math.round((1 - m.ratio) * 100)}% fewer ${m.words} than the city`;
  return `about the city's rate of ${m.words}`;
}

const list = (xs: string[]) =>
  xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The headline's reasons: what leans, or, when nothing does, that it sits near the city on each. */
export function placeReasons(ms: readonly MeasureRead[]): string {
  const lean = ms.filter((m) => m.side !== "same");
  const shown = lean.length ? lean : ms;
  return `${list(shown.map(versusCity))} per resident`;
}

/** Where the rate falls: "higher than 82% of 190 neighborhoods", "lower than 70% of 190 neighborhoods". */
export function standing(m: Pick<MeasureRead, "pct" | "among">): string {
  return m.pct >= 50
    ? `higher than ${m.pct}% of ${m.among} neighborhoods`
    : `lower than ${100 - m.pct}% of ${m.among} neighborhoods`;
}

/** The topic of a place-verdict query (its first measure), for features/place/QueryPanel. */
export function placeVerdictOf(query: Query): { topic: string; ids: string[] } | undefined {
  if (query.op !== "compare" || query.entities.at(-1)?.kind !== "city") return undefined;
  const ids = query.entities.filter((e) => e.kind === "nta").map((e) => e.id);
  const m = query.measures[0];
  const t =
    m && "dataset" in m
      ? Object.values(PLACE_TOPICS).find((x) => x.measures[0]!.dataset === m.dataset && x.measures[0]!.cat === m.cat)
      : undefined;
  return t && ids.length && ids.length === query.entities.length - 1 ? { topic: t.key, ids } : undefined;
}

/** The rent topic's call: the place's median rent against the typical neighborhood's, and its standing. */
export function rentSide(ratio: number, pct: number): Side {
  return ratio >= 1.15 && pct >= 67 ? "worse" : ratio <= 0.87 && pct <= 33 ? "better" : "same";
}
