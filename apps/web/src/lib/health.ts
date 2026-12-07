// Health questions Ask answers from the Health Department's Environment and Health Data Portal (the
// ehdp set, usefulness Q41): any of its indicators, picked by the words of the question, ranked by
// community district (or UHF42 neighborhood) for the latest period, against the city.

export interface EhdpMeasure { id: number; name: string; type: string; display?: string | null; geos: string[] }
export interface EhdpIndicator { id: number; name: string; about?: string; measures: EhdpMeasure[] }
export interface EhdpIndex {
  v: 1;
  as_of: string;
  source: string;
  indicators: EhdpIndicator[];
  names: Record<string, Record<string, string>>;
  nta2020: Record<string, string>;
  nta_cd: Record<string, string>;
  zip_uhf: Record<string, string>;
}
/** measure -> geo type -> place -> [[period, value]] */
export type EhdpData = Record<string, Record<string, Record<string, [string, number | null][]>>>;

/** Words that say nothing about which indicator, or that another answer owns. */
const STOP = new Set(("the a an of in on by for to and or with what where which who how is are was were do does my our this that " +
  "rates rate highest lowest most least worst best neighborhood neighborhoods neighbourhood area areas nyc city new york place places " +
  "number percent people show me map rank ranked top bottom per visits visit emergency department hospital adults adult " +
  "have has had get got need needed needs there any many much more less than under over with without from into about " +
  "high higher low lower lots lot level levels bad worse manhattan bronx brooklyn queens staten island").split(" "));
/** Asked about elsewhere: rent, crime, 311, trees, air (the environment answer), evictions. */
const OWNED = /\b(rent|rents|crime|felon\w*|shoot\w*|311|noise|trees?|air quality|pollution|pm2\.?5|evict\w*|landlords?|violations?)\b/i;
const CHILD = /\b(child\w*|kids?|youth|teen\w*|students?|age 5|5 to 17)\b/i;

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w) && !CHILD.test(w));
/** A crude stem, enough for "hospitalized" to meet "hospitalizations" and "smoke" to meet "smoking". */
const stem = (w: string) => w.replace(/(izations?|ization|ized|izes?|ings?|ies|ed|es|s|e|y)$/, "");

/** a beats b, comparing in order. */
const later = (a: number[], b: number[]) => { const k = a.findIndex((v, j) => v !== b[j]); return k >= 0 && a[k]! > b[k]!; };

/**
 * The indicator a question asks about, or undefined when none clearly does: most of the question's
 * distinctive words must be in its name. Ties go to the indicator that matches children to
 * children, then to one we can place on the map, then to the shorter name. A best match that exists
 * only citywide picks nothing, so the question goes on to the models instead of a weaker indicator.
 */
export function pickIndicator(q: string, inds: readonly EhdpIndicator[]): EhdpIndicator | undefined {
  // "Tree canopy" is the portal's; "trees" alone is the street-tree census's.
  if (OWNED.test(q.replace(/\btrees? canopy\b/gi, "canopy"))) return undefined;
  const qs = [...new Set(words(q).map(stem))];
  if (!qs.length) return undefined;
  const kidsAsked = CHILD.test(q);
  let best: { i: EhdpIndicator; key: number[] } | undefined;
  for (const i of inds) {
    const ns = new Set(words(i.name).map(stem));
    const hit = qs.filter((w) => ns.has(w)).length;
    // Most of the question's words, so one shared word ("care" in "child care", "school" in
    // "graduation rates by school") never stands for the indicator; and a word of four letters or
    // more, since crude stems meet by chance ("care" and "cars" are both "car").
    if (hit * 2 <= qs.length) continue;
    if (!qs.some((w) => ns.has(w) && w.length >= 4)) continue;
    const kids = CHILD.test(i.name) || /\b(age 4|under|infants?)\b/i.test(i.name);
    const placeable = i.measures.some((m) => m.geos.includes("CD") || m.geos.includes("UHF42"));
    const key = [hit, kids === kidsAsked ? 1 : 0, placeable ? 1 : 0, /\bby NTA\b/i.test(i.name) ? 0 : 1, -ns.size];
    if (!best || later(key, best.key)) best = { i, key };
  }
  return best && best.key[2] ? best.i : undefined;
}

/** The measure to rank places by: age-adjusted rate, then a rate, then a percent, then a level (degrees, an index); never a count. */
export function pickMeasure(ind: EhdpIndicator): { m: EhdpMeasure; geo: "CD" | "UHF42" } | undefined {
  const rank = (m: EhdpMeasure) => (/age-adjusted rate/i.test(m.type) ? 0 : /rate/i.test(m.type) ? 1 : /age-adjusted percent/i.test(m.type) ? 2 : /percent/i.test(m.type) ? 3 : /number/i.test(m.type) ? 9 : 4);
  const ok = ind.measures.filter((m) => rank(m) < 9 && (m.geos.includes("CD") || m.geos.includes("UHF42"))).sort((a, b) => rank(a) - rank(b));
  const m = ok[0];
  return m ? { m, geo: m.geos.includes("CD") ? "CD" : "UHF42" } : undefined;
}

export interface HealthRow { id: string; v: number; prev: number | null }

/** Each place's value for the latest period with any data, highest first, and that period. */
export function latest(series: Record<string, [string, number | null][]> | undefined): { period: string; rows: HealthRow[] } | undefined {
  if (!series) return undefined;
  const periods = new Set<string>();
  for (const s of Object.values(series)) for (const [p, v] of s) if (v != null) periods.add(p);
  const period = [...periods].sort().pop();
  if (!period) return undefined;
  const rows: HealthRow[] = [];
  for (const [id, s] of Object.entries(series)) {
    const i = s.findIndex(([p]) => p === period);
    const v = i >= 0 ? s[i]![1] : null;
    if (v == null) continue;
    const prev = s.slice(0, i).reverse().find(([, x]) => x != null)?.[1] ?? null;
    rows.push({ id, v, prev });
  }
  return { period, rows: rows.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id)) };
}

const NAMES = new Map<number, string>();
/** An indicator's name, once a question has picked it: what Ask is told the built-in answer shows. */
export const indicatorName = (id: number): string | undefined => NAMES.get(id);

/**
 * The indicator the question names, or the first one a part of it names ("asthma rates and lots of
 * trucks" ranks asthma): one ranking at a time, and Ask can still say what else was asked.
 */
export function pickAsked(q: string, inds: readonly EhdpIndicator[]): EhdpIndicator | undefined {
  const split = OWNED.test(q) ? [] : q.split(/,|;|\band\b|\bplus\b/i);
  // Two things asked ("asthma and truck traffic"): the one named first, never the better word match.
  const first = split.length > 1 ? pickIndicator(split[0] ?? "", inds) : undefined;
  const whole = first ?? pickIndicator(q, inds);
  const parts = whole ? [] : split.map((x) => pickIndicator(x, inds)).filter((x) => x !== undefined);
  const got = whole ?? parts[0];
  if (got) NAMES.set(got.id, got.name);
  return got;
}

