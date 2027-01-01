// Restaurants by cuisine per ZIP, neighborhood or borough (the restaurant lists' cuisines.json,
// packages/pipeline/src/sets/cuisines.ts): one per open restaurant, by the cuisine the health
// department lists for it. "Which ZIP has the most Japanese restaurants", "more Japanese than pizza".

import type { Locale } from "./i18n";

export interface CuisinesFile {
  v: 1;
  as_of: string;
  since: string;
  cuisines: string[];
  city: number[];
  borough: Record<string, number[]>;
  nta: Record<string, number[]>;
  zip: Record<string, number[]>;
  zip_boro: Record<string, string>;
  /** ZIP -> the neighborhood most of its restaurants are in (files before Dec 7 lack it). */
  zip_nta?: Record<string, string>;
}

import { CUISINES } from "./cuisineList";
import { CUISINE_ZH } from "./cuisineNames";

export { CUISINES };

export interface Cuisine {
  key: string;
  /** DOHMH's cuisine labels this one counts. */
  label: RegExp;
  /** The words people ask with, English and Spanish. */
  words: RegExp;
  /** The words name food by themselves ("pizza", "bakeries"); others need "restaurants" or "food" beside them. */
  food?: boolean;
  /** Dishes that name the cuisine and are food by themselves ("sushi", "tacos"). */
  dish?: RegExp;
  /** The name in each language, as it reads before "restaurants" (cu_* messages). */
  en: string;
  es: string;
}

/** A cuisine's name in a language, English where that language has none. */
export const cuisineName = (c: Cuisine, l: Locale) =>
  l === "en" || l === "es" ? c[l] : (CUISINE_ZH[l][c.key] ?? c.en);

const BY_KEY = new Map(CUISINES.map((c) => [c.key, c]));
export const cuisineOf = (key: string | undefined) => (key ? BY_KEY.get(key) : undefined);

/** Words that make a cuisine word about places to eat. */
const EATING =
  /\b(restaurants?|places|spots|joints|shops|food|eater(?:y|ies)|cuisine|restaurantes?|comida|cocina|lugares|locales)\b/i;
const RANK_W =
  /\b(most|more|fewest|least|fewer|which|where|top|best|highest|lowest|m[aá]s|menos|cu[aá]l(?:es)?|d[oó]nde|qu[eé])\b|[¿]/i;
const VERSUS_W = /\b(than|vs\.?|versus|over|outnumber\w*|compared (?:to|with))\b|(?:^|\s)que\s/i;
const LOW_W = /\b(fewest|least|fewer|lowest|menos)\b/i;

/** The cuisines a question names, in the order it names them. */
export function cuisinesAsked(q: string): Cuisine[] {
  const eating = EATING.test(q);
  const hits = CUISINES.flatMap((c) => {
    const m = (c.food || eating ? c.words.exec(q) : null) ?? c.dish?.exec(q);
    return m ? [{ c, at: m.index, end: m.index + m[0].length }] : [];
  });
  // A name inside a longer one is that one: "Latin American" is not also American.
  const own = hits.filter(
    (h) => !hits.some((o) => o !== h && o.at <= h.at && o.end >= h.end && o.end - o.at > h.end - h.at),
  );
  return own.sort((a, b) => a.at - b.at).map((x) => x.c);
}

export type CuisineGrain = "zip" | "nta" | "borough";
/** The areas a question ranks, by its words: ZIP codes before boroughs before neighborhoods. */
const GRAIN_W: readonly (readonly [CuisineGrain, RegExp])[] = [
  ["zip", /\b(zip ?codes?|zips?|c[oó]digos? postal(?:es)?)\b/i],
  ["borough", /\b(boroughs?|condados?|municipios?)\b/i],
  ["nta", /\b(neighbou?rhoods?|areas?|parts? of (?:the )?(?:city|town)|barrios?|zonas?|vecindarios?)\b/i],
];
export type CuisineOrder = "most" | "fewest" | "vs";
export interface CuisineAsk {
  grain: CuisineGrain;
  order: CuisineOrder;
  a: string;
  b?: string;
}

/**
 * "Which ZIP code has more Japanese restaurants than pizza places", "neighborhoods with the most
 * taquerías": the areas ranked by a cuisine's restaurants, or by how far one outnumbers another.
 */
export function cuisineAsk(q: string): CuisineAsk | undefined {
  const named = cuisinesAsked(q);
  const a = named[0];
  if (!a || !RANK_W.test(q)) return undefined;
  const grain = GRAIN_W.find(([, re]) => re.test(q))?.[0];
  if (!grain) return undefined;
  const b = named[1];
  if (b && VERSUS_W.test(q)) return { grain, order: "vs", a: a.key, b: b.key };
  return { grain, order: LOW_W.test(q) ? "fewest" : "most", a: a.key };
}

/** The query category: "zip-vs-japanese-pizza", "nta-most-chinese" (the URL keeps letters, digits, - and _). */
export const cuisineCat = (x: CuisineAsk) => [x.grain, x.order, x.a, ...(x.b ? [x.b] : [])].join("-");

const GRAINS: readonly CuisineGrain[] = ["zip", "nta", "borough"];
const ORDERS: readonly CuisineOrder[] = ["most", "fewest", "vs"];

export function readCuisineCat(cat: string | undefined): CuisineAsk | undefined {
  const [g, o, a = "", b = ""] = (cat ?? "").split("-");
  const grain = GRAINS.find((x) => x === g);
  const order = ORDERS.find((x) => x === o);
  if (grain === undefined || order === undefined || !cuisineOf(a)) return undefined;
  if (order !== "vs") return { grain, order, a };
  return cuisineOf(b) ? { grain, order, a, b } : undefined;
}

/** A place with too few restaurants for "fewest" to mean anything. */
export const MIN_RESTAURANTS = 25;

export interface CuisineRanked {
  id: string;
  a: number;
  b: number;
  all: number;
}

const countOf = (file: CuisinesFile, key: string | undefined) => {
  const c = cuisineOf(key);
  const at = c ? file.cuisines.flatMap((l, i) => (c.label.test(l) ? [i] : [])) : [];
  return (row: number[]) => at.reduce((s, i) => s + (row[i] ?? 0), 0);
};

/**
 * The areas in order: most of a cuisine first; fewest first among places with at least
 * MIN_RESTAURANTS; or, for "A over B", the places where A outnumbers B, widest gap first.
 */
/** Every place at the ask's level (within a borough, when given) with both cuisines' counts and all its restaurants. */
export function placeCounts(file: CuisinesFile, x: CuisineAsk, borough?: string): CuisineRanked[] {
  const a = countOf(file, x.a);
  const b = countOf(file, x.b);
  const inBoro = (id: string) =>
    !borough ||
    x.grain === "borough" ||
    (x.grain === "zip" ? file.zip_boro[id] === borough : NTA_BORO[id.slice(0, 2)] === borough);
  return Object.entries(file[x.grain])
    .filter(([id]) => inBoro(id))
    .map(([id, row]) => ({ id, a: a(row), b: b(row), all: row.reduce((s, n) => s + n, 0) }));
}

export function rankCuisines(
  file: CuisinesFile,
  x: CuisineAsk,
  borough?: string,
): { rows: CuisineRanked[]; places: number } {
  const all = placeCounts(file, x, borough);
  if (x.order === "vs")
    return {
      rows: all.filter((r) => r.a > r.b).sort((p, q) => q.a - q.b - (p.a - p.b) || q.a - p.a),
      places: all.length,
    };
  if (x.order === "fewest") {
    const big = all.filter((r) => r.all >= MIN_RESTAURANTS);
    return { rows: big.sort((p, q) => p.a - q.a || q.all - p.all), places: big.length };
  }
  return { rows: all.filter((r) => r.a > 0).sort((p, q) => q.a - p.a || q.all - p.all), places: all.length };
}

/** The city's total for a cuisine. */
export const cityCount = (file: CuisinesFile, key: string | undefined) => countOf(file, key)(file.city);

const NTA_BORO: Record<string, string> = { MN: "36061", BX: "36005", BK: "36047", QN: "36081", SI: "36085" };
