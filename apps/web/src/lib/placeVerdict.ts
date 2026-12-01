// "Is Bushwick safe?", "is Astoria noisy?" (QA-48): a plain call on one neighborhood, the way a
// building gets one (lib/buildingVerdict). Each measure is the place's own rate per 1,000 residents
// against the typical (median) neighborhood's, with where it falls among every other residential
// neighborhood. A measure counts against the place when it is at least a quarter above the typical
// rate and in the upper third; for it, a quarter below and in the lower third. The call follows from
// how many lean each way. The typical neighborhood, not the pooled city rate: a few neighborhoods pull
// the pooled rate far above most, and "under half the city's rate … higher than 51% of
// neighborhoods" told one fact two ways (place audit, cause E).
import { acsValue, count, type AcsSet, type MeasureRef, type Query } from "@bludhaven/schema";
import { BUSY_RATIO, jobsPerResident, MIN_DENOMINATOR } from "./per";
import { isResidentialNta } from "./view";

export type PlaceCall = "yes" | "typical" | "mixed" | "no";
export type Side = "worse" | "better" | "same";

/** A neighborhood judgment the bar answers: its measures (higher is worse on each) and its words. */
export interface PlaceTopic {
  key: string;
  /** The answer's label, also its region name: "Is it safe". */
  label: string;
  measures: (MeasureRef & { words: string; also?: string[] })[];
  calls: Record<PlaceCall, string>;
  /** The note's sources, in plain words. */
  sources: string;
  /** What the measure is not, said before anything else when it could be misread ("inspections, not rats"). */
  caveat?: string;
  /** Follow-up questions about the place: [label, question]. */
  more: (name: string) => [string, string][];
}

/**
 * DOHMH records an inspection that found rats and something else (garbage, harborage) as its own
 * result; it is a quarter of the inspections that found rats, so a rats measure counts both.
 */
export const RATS_AND_OTHER = "failed-for-rat-activity-and-other-reason";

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
      typical: "Not clearly better or worse than most neighborhoods",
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
      typical: "Not clearly better or worse than most neighborhoods",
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
    sources: "Source: Census ACS 5-year estimates, today's dollars.",
    more: (n) => [
      [`Is rent going up in ${n}?`, `is rent going up in ${n}`],
      ["Most affordable neighborhoods", "most affordable neighborhoods"],
    ],
  },
  rats: {
    key: "rats",
    label: "Does it have rats",
    measures: [{ dataset: "rodents", cat: "failed-for-rat-activity", also: [RATS_AND_OTHER], words: "inspections that found rats" }],
    calls: {
      yes: "Fewer rats than most of the city",
      typical: "Not clearly better or worse than most neighborhoods",
      mixed: "Mixed",
      no: "More rats than most of the city",
    },
    sources:
      "Source: city rat inspections, which follow complaints.",
    caveat:
      "Counts inspections that found rats, not rats; inspections follow complaints.",
    more: (n) => [[`Everything about ${n}`, `everything about ${n}`]],
  },
};

/**
 * "Is this common?" about any measure the question names ("my heat doesn't work, is that normal in
 * Bushwick", "lots of bedbugs in Astoria?"): the same judgment as the topics above, for that measure
 * alone, so a renter's "is it just me" gets the place against the typical neighborhood (renter questions
 * audit, Nov 30). The topic key is "m:" and the measure ("m:311x.heat-hot-water").
 */
export const MEASURE_TOPIC = "m:";
/** Sets that count use (riders, trips), not problems: never called common or uncommon. */
const USE_COUNTS = new Set(["subway", "citibike"]);
export const commonAsked = (q: string) =>
  /\b(is (this|that|it) (common|normal|usual|typical|unusual|bad)|how (common|normal|bad|often)|(common|normal|usual|typical) (in|for|around|here|there)|a (big |real )?problem|a lot of|lots of|so many|everywhere)\b/i.test(q);
export function measureTopic(key: string, label?: string): PlaceTopic {
  const [dataset, cat] = key.slice(MEASURE_TOPIC.length).split(".") as [string, string | undefined];
  const what = (label ?? (cat ?? dataset).replace(/[-_]+/g, " ")).toLowerCase();
  const words = dataset.startsWith("311") ? `${what} complaints` : `${what} reports`;
  return {
    key,
    label: "Is this common here",
    measures: [cat ? { dataset, cat, words } : { dataset, words }],
    calls: {
      yes: "Less common here than in most neighborhoods",
      typical: "About as common as in most neighborhoods",
      mixed: "Mixed",
      no: "More common here than in most neighborhoods",
    },
    sources: dataset.startsWith("311") ? "Source: complaints to 311." : "Source: NYC Open Data.",
    more: (n) => [[`Everything about ${n}`, `everything about ${n}`]],
  };
}

/** Each judgment's words in a compare ("Astoria vs Harlem for rent and safety"). */
const TOPIC_WORDS: [string, RegExp][] = [
  ["rent", /\b(rents?|cheap\w*|expensive|pricier|afford\w*|prices?)\b/i],
  ["safety", /\b(safe|safer|safety|unsafe|dangerous|crimes?|criminal|violent|shootings?)\b/i],
  ["noise", /\b(noise|noisy|noisier|loud\w*|quiet\w*)\b/i],
  ["rats", /\b(rats?|rodents?|mice)\b/i],
];
/** The judgments a question names, in the order typed: keys of PLACE_TOPICS. */
export function topicsNamed(q: string): string[] {
  return TOPIC_WORDS.map(([k, re]) => ({ k, at: q.search(re) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.k);
}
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
  // "Is the water safe", "safe to drink", "is the air safe": the thing named is the question, not crime.
  const notCrime = /\b(water|air|food|tap|drink\w*|eat\w*|lead|soil|gas|paint|mold|asbestos|swim\w*)\b/.test(s);
  if (
    !notCrime &&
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
    // "Noisy neighbors in Williamsburg?": the word that judges is enough; "noise complaints in X" is the map.
    (/^\s*(is|are|how|would|will|does|do)\b/.test(s) || /\b(noisy|loud|quiet)\b/.test(s))
  )
    return PLACE_TOPICS.noise;
  if (
    /\b(expensive|pricey|pricy|affordable|cheap|costly|overpriced)\b/.test(s) &&
    !/\b(stabili[sz]ed|regulated)\b/.test(s) &&
    /^\s*(is|are|how|would|will|can)\b/.test(s)
  )
    return PLACE_TOPICS.rent;
  // "Rats in Harlem" is the same question as "does Harlem have rats": the inspections that found rats,
  // not every inspection (most find none). Asking for inspections by name keeps the inspections map.
  if (
    /\b(rats?|rodents?|mice|vermin|ratty)\b/.test(s) &&
    !/\b(restaurants?|eater(y|ies)|food|inspections?|inspected)\b/.test(s) &&
    (/^\s*(is|are|how|would|will|does|do|any)\b/.test(s) || /^\s*(rats?|rodents?|mice)\s+(in|near|around|at)\b/.test(s))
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
  /** The typical (median) neighborhood's rate per 1,000. */
  city: number;
  /** Rate over the typical rate; Infinity when the typical neighborhood had none and this one had some. */
  ratio: number;
  /** Where the place sits among the other neighborhoods, 0..100, ties counted half (its mid-rank). */
  pct: number;
  /** Shares of the other neighborhoods strictly lower and strictly higher, 0..100. */
  below: number;
  above: number;
  /** Other neighborhoods with exactly this rate. */
  ties: number;
  /** How many other neighborhoods it is compared with. */
  among: number;
  side: Side;
}

const UP = 1.25;
const DOWN = 0.8;

const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
};

/** One measure for the place `ids` (several when a name covers several neighborhoods), against every row. */
export function readMeasure(
  key: string,
  words: string,
  rows: readonly RateIn[],
  ids: readonly string[],
): MeasureRead | undefined {
  const mine = rows.filter((r) => ids.includes(r.id));
  const others = rows.filter((r) => !ids.includes(r.id));
  if (!mine.length || others.length < 10) return undefined;
  const n = mine.reduce((a, r) => a + r.n, 0);
  const den = mine.reduce((a, r) => a + r.den, 0);
  if (!den) return undefined;
  const rate = (n / den) * 1000;
  const rates = others.map((r) => (r.den ? (r.n / r.den) * 1000 : 0));
  const city = median(rows.map((r) => (r.den ? (r.n / r.den) * 1000 : 0)));
  const ratio = city ? rate / city : rate ? Infinity : 1;
  // A place is never lower than itself, and a tie is not "lower" (59 neighborhoods had no shootings).
  const eps = 1e-9;
  const lo = rates.filter((x) => x < rate - eps).length;
  const hi = rates.filter((x) => x > rate + eps).length;
  const ties = rates.length - lo - hi;
  const among = rates.length;
  const pct = Math.round(((lo + ties / 2) / among) * 100);
  const below = Math.round((lo / among) * 100);
  const above = Math.round((hi / among) * 100);
  const side: Side = ratio >= UP && pct >= 67 ? "worse" : ratio <= DOWN && pct <= 33 ? "better" : "same";
  return { key, words, n, den, rate, city, ratio, pct, below, above, ties, among, side };
}

/**
 * The call from the measures. One measure decides alone. With several, a measure clearly worse is
 * worth saying (more worse than better is "no"); praise needs two better and none worse, so one quiet
 * year of shootings doesn't make a place "safer than most". "Mixed" only when both sides have one.
 */
export function placeCall(ms: readonly MeasureRead[]): PlaceCall | undefined {
  if (!ms.length) return undefined;
  const w = ms.filter((m) => m.side === "worse").length;
  const b = ms.filter((m) => m.side === "better").length;
  if (ms.length === 1) return w ? "no" : b ? "yes" : "typical";
  if (w > b) return "no";
  if (w && b) return "mixed";
  return b >= 2 ? "yes" : "typical";
}

const r1 = (x: number) => (Math.round(x * 10) / 10).toString();

/** "about 1.6 times the typical neighborhood's rate of shootings", "about 40% fewer shootings than most". */
export function versusCity(m: Pick<MeasureRead, "ratio" | "words" | "side" | "n">): string {
  if (m.ratio === Infinity) return `${m.words}, where the typical neighborhood had none`;
  if (m.n === 0) return `no ${m.words}`;
  if (m.side === "worse" || m.ratio >= UP) return `about ${r1(m.ratio)} times the typical neighborhood's rate of ${m.words}`;
  if (m.side === "better" || m.ratio <= DOWN)
    return m.ratio < 0.5
      ? `under half the typical neighborhood's rate of ${m.words}`
      : `about ${Math.round((1 - m.ratio) * 100)}% fewer ${m.words} than the typical neighborhood`;
  return `about the typical neighborhood's rate of ${m.words}`;
}

const list = (xs: string[]) =>
  xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The headline's reasons: what leans, or, when nothing does, that it sits near the city on each. */
export function placeReasons(ms: readonly MeasureRead[]): string {
  const lean = ms.filter((m) => m.side !== "same");
  const shown = lean.length ? lean : ms;
  if (!shown.some(byStanding)) return `${list(shown.map(versusCity))} per resident`;
  return list(shown.map((m) => (byStanding(m) ? standingReason(m) : `${versusCity(m)} per resident`)));
}

/**
 * One measure in the headline. A measure judged "same" whose ratio still reads far from typical
 * (when rates spread widely above the middle neighborhood, 2.6 times the middle can be only the 60th
 * percentile) is said by where it stands, so the headline doesn't say "not clearly worse"
 * beside "2.6 times the typical rate" (QA-284).
 */
const byStanding = (m: MeasureRead) => m.side === "same" && (m.ratio >= UP || m.ratio <= DOWN) && m.ratio !== Infinity && m.n > 0;
const standingReason = (m: MeasureRead) =>
  m.pct >= 50
    ? `more ${m.words} per resident than ${m.below}% of ${m.among} other neighborhoods, though not among the highest`
    : `fewer ${m.words} per resident than ${m.above}% of ${m.among} other neighborhoods, though not among the lowest`;

/**
 * Where the rate falls among the other neighborhoods: "higher than 82% of 196 other neighborhoods",
 * "none, like 58 of 196 other neighborhoods", "the highest of 197 neighborhoods". Ties are neither
 * higher nor lower, and the place is not among its own comparison.
 */
export function standing(m: Pick<MeasureRead, "pct" | "below" | "above" | "ties" | "among" | "n">): string {
  const of = `${m.among} other neighborhoods`;
  if (m.n === 0 && m.ties) return `none, like ${m.ties} of ${of}`;
  if (m.below === 100) return `the highest of ${m.among + 1} neighborhoods`;
  if (m.above === 100) return `the lowest of ${m.among + 1} neighborhoods`;
  return m.pct >= 50 ? `higher than ${m.below}% of ${of}` : `lower than ${m.above}% of ${of}`;
}

/**
 * The topic of a place-verdict query (its first measure), for features/place/QueryPanel: its
 * neighborhoods, or a borough ("is the Bronx dangerous" ended in a loop with no answer, Ask audit
 * Q12), whose neighborhoods the panel sums.
 */
export function placeVerdictOf(query: Query): { topic: string; ids: string[]; borough?: string } | undefined {
  if (query.op !== "compare" || query.entities.at(-1)?.kind !== "city") return undefined;
  const ids = query.entities.filter((e) => e.kind === "nta").map((e) => e.id);
  const boro = query.entities.length === 2 && query.entities[0]!.kind === "borough" ? query.entities[0]!.id : undefined;
  const m = query.measures[0];
  const t =
    m && "dataset" in m
      ? Object.values(PLACE_TOPICS).find((x) => x.measures[0]!.dataset === m.dataset && x.measures[0]!.cat === m.cat)
      : undefined;
  if (t && boro) return { topic: t.key, ids: [], borough: boro };
  // Any other one measure, per resident against the city: "is this common" about it. Counts of use
  // (riders, trips) aren't problems, and a place with no station inside reads as zero (QA-263).
  if (!t && m && "dataset" in m && !USE_COUNTS.has(m.dataset) && query.measures.length === 1 && query.norm.kind === "per" && query.norm.denominator === "residents" && ids.length && ids.length === query.entities.length - 1)
    return { topic: `${MEASURE_TOPIC}${m.dataset}${m.cat ? `.${m.cat}` : ""}`, ids };
  return t && ids.length && ids.length === query.entities.length - 1 ? { topic: t.key, ids } : undefined;
}

/** NTA code prefixes by county FIPS. */
const NTA_PREFIX: Record<string, string> = { "36005": "BX", "36047": "BK", "36061": "MN", "36081": "QN", "36085": "SI" };
/** A borough's residential neighborhoods, from the places file's NTA ids. */
export const boroughNtas = (fips: string, nta: Record<string, unknown>) =>
  Object.keys(nta).filter((id) => id.startsWith(NTA_PREFIX[fips] ?? "--") && isResidentialNta(id));

/** The rent topic's call: the place's median rent against the typical neighborhood's, and its standing. */
export function rentSide(ratio: number, pct: number): Side {
  return ratio >= 1.15 && pct >= 67 ? "worse" : ratio <= 0.87 && pct <= 33 ? "better" : "same";
}

/**
 * Why a place has no rate per resident, in its own terms: no one lives in a park or an airport, too
 * few live there to carry a rate, or jobs outnumber residents (ADR 0032). "There aren't records" was
 * wrong for Central Park, which had 659 crime complaints (place audit, cause J).
 */
export function noRate(name: string, ids: readonly string[], acs: AcsSet): string {
  if (ids.every((id) => !isResidentialNta(id)))
    return `Few or no people live in ${name}; no per-resident rate.`;
  const pop = ids.reduce((a, id) => a + (acsValue(acs, acs.nta[id], "population").e ?? 0), 0);
  if (pop < MIN_DENOMINATOR.residents)
    return `Only about ${count(pop)} people live in ${name}; too few for a rate.`;
  const jobs = ids.map((id) => jobsPerResident(acs, "nta", id) ?? 0);
  if (jobs.some((j) => j >= BUSY_RATIO))
    return `${name} ${/ and /.test(name) ? "have" : "has"} about ${Math.round(Math.max(...jobs))} jobs per resident; a per-resident rate would count workers and visitors.`;
  return `No records for ${name} to compare.`;
}

/** A place's count for a measure where a rate per resident would mislead, against every neighborhood's count. */
export interface CountRead {
  key: string;
  words: string;
  /** The place's count; with several neighborhoods, their average. */
  n: number;
  /** The typical (middle) neighborhood's count. */
  typical: number;
  /** Share of other neighborhoods with fewer, as a whole percent (ties count half). */
  pct: number;
}

/**
 * The count in the place against the counts of the neighborhoods where people live (QA-219, Grand
 * Central): with about three jobs per resident a rate per resident would mislead, but "how many,
 * and is that a lot for a neighborhood" still answers "does it have rats".
 */
export function readCount(key: string, words: string, by: ReadonlyMap<string, number>, ids: readonly string[]): CountRead | undefined {
  const mine = ids.filter((id) => by.has(id));
  if (!mine.length) return undefined;
  // Several neighborhoods are set against one typical neighborhood by their average, not their sum,
  // which would read two places as twice as bad as either (QA-330).
  const n = Math.round(mine.reduce((a, id) => a + by.get(id)!, 0) / mine.length);
  const others = [...by].filter(([id]) => !ids.includes(id) && isResidentialNta(id)).map(([, v]) => v);
  if (others.length < 10) return undefined;
  const lo = others.filter((v) => v < n).length;
  const ties = others.filter((v) => v === n).length;
  const sorted = [...others].sort((a, b) => a - b);
  return { key, words, n, typical: sorted[Math.floor(sorted.length / 2)]!, pct: Math.round(((lo + ties / 2) / others.length) * 100) };
}

/** "more than 82% of neighborhoods", "fewer than 60% of neighborhoods"; never "more than 100%". */
export const countStanding = (c: CountRead) =>
  c.pct >= 100 ? "more than any other neighborhood" : c.pct <= 0 ? "fewer than any other neighborhood"
    : c.pct >= 50 ? `more than ${c.pct}% of neighborhoods` : `fewer than ${100 - c.pct}% of neighborhoods`;
