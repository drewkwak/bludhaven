// Restaurant questions Ask answers from the restaurants set (usefulness Q30–Q32): which are closed by
// the Health Department, which are failing near a place, and which have the best grades there.
// Pure: the panel loads the rows, these decide which and in what order.
import { FAIL, type Restaurant } from "../features/place/failing";

export { restaurantAsk, type RestaurantAsk } from "./questions";


const by = (a: string | null, b: string | null) => (b ?? "").localeCompare(a ?? "");

/** Closed on their latest inspection, most recent closure first. */
export const closedFirst = <R extends Restaurant>(rs: readonly R[]) => rs.filter((r) => r.failed & FAIL.closed).sort((a, b) => by(a.last_closed ?? a.inspected, b.last_closed ?? b.inspected));

/** A closure in the window: still closed on the latest inspection, or open again since (a later scored inspection passed). */
export type Closure<R> = R & { reopened: boolean };
/**
 * Restaurants closed since `from` (YYYY-MM-DD), most recent closure first, each marked reopened or
 * not, so "which restaurants have been closed" is a history, not only who is shut today.
 */
export const closuresSince = <R extends Restaurant>(rs: readonly R[], from: string): Closure<R>[] =>
  rs.filter((r) => r.last_closed != null && r.last_closed >= from)
    .map((r) => ({ ...r, reopened: !(r.failed & FAIL.closed) }))
    .sort((a, b) => by(a.last_closed, b.last_closed));

/**
 * Graded A, lowest score first (fewer points is cleaner), then no critical violation, then never
 * closed, then the latest grade. A restaurant failing now is never "best", whatever its grade.
 */
export const bestFirst = <R extends Restaurant>(rs: readonly R[]) =>
  rs.filter((r) => r.grade === "A" && r.failed === 0 && r.score != null)
    .sort((a, b) => a.score! - b.score! || a.critical - b.critical || Number(!!a.last_closed) - Number(!!b.last_closed) || by(a.graded, b.graded));

const GRADE_ORDER: Record<string, number> = { A: 0, B: 1, C: 2 };
/** Every restaurant, best grade first, then fewest points, then by name; failing and ungraded last. */
export const gradeFirst = <R extends Restaurant>(rs: readonly R[]) =>
  [...rs].sort((a, b) => Number(a.failed > 0) - Number(b.failed > 0) || (GRADE_ORDER[a.grade ?? ""] ?? 3) - (GRADE_ORDER[b.grade ?? ""] ?? 3) || (a.score ?? 99) - (b.score ?? 99) || a.name.localeCompare(b.name));

/** "Near me", "nearby", "around here", "close to": the question asks by distance, not by place. */
export const nearAsked = (q: string) => /\b(near( me| here| us)?|nearby|nearest|closest|around (me|here|us)|close (to|by)|walking distance)\b/i.test(q);

export type Point = { lon: number; lat: number };
/** Metres between two points, flat-earth (good to a few metres across a city). */
export function metresBetween(a: Point, b: Point): number {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((a.lon - b.lon) * 111_320 * k, (a.lat - b.lat) * 110_540);
}

/** Radii tried in turn: the first that holds any failing restaurant is the answer's. */
export const NEAR_RADII = [800, 1600] as const;

/**
 * Failing restaurants by distance from a point: within the first radius of `radii` that holds any,
 * nearest first (worst first at the same distance). Rows without a location are left out.
 */
export function failingNear<R extends Restaurant & { lon: number | null; lat: number | null }>(rs: readonly R[], at: Point, radii: readonly number[] = NEAR_RADII) {
  const all = rs.flatMap((r) => (r.failed > 0 && r.lon != null && r.lat != null ? [{ ...r, m: metresBetween(at, { lon: r.lon, lat: r.lat }) }] : []))
    .sort((a, b) => a.m - b.m || (b.failed & FAIL.closed) - (a.failed & FAIL.closed) || (b.score ?? -1) - (a.score ?? -1));
  const located = rs.filter((r) => r.lon != null && r.lat != null);
  for (const radius of radii) {
    const rows = all.filter((r) => r.m <= radius);
    if (rows.length) return { radius, rows, inRadius: located.filter((r) => metresBetween(at, { lon: r.lon!, lat: r.lat! }) <= radius).length };
  }
  const radius = radii[radii.length - 1] ?? 0;
  return { radius, rows: [] as (R & { m: number })[], inRadius: located.filter((r) => metresBetween(at, { lon: r.lon!, lat: r.lat! }) <= radius).length };
}

/** Neighborhoods whose centre is within `km` of a point, nearest first: the shards to read around it. */
export const ntasNear = (ntas: Record<string, readonly [string, string, number, number]>, at: Point, km: number) =>
  Object.entries(ntas).map(([id, n]) => ({ id, m: metresBetween(at, { lon: n[2], lat: n[3] }) })).filter((x) => x.m <= km * 1000).sort((a, b) => a.m - b.m).map((x) => x.id);

/** The cuisine a question names ("best Chinese food grades in Flushing"), among those on the list; matched on its words. */
export function cuisineOf(q: string, cuisines: readonly string[]): string | undefined {
  const asked = new Set(q.toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => w.length >= 4));
  return cuisines.find((c) => c.toLowerCase().split(/[^a-zà-ÿ]+/).some((w) => w.length >= 4 && asked.has(w)));
}

/** The cleanest restaurant of each cuisine, cuisines with the most A-graded restaurants first. */
export function bestByCuisine<R extends Restaurant>(rs: readonly R[], n: number) {
  const groups = new Map<string, R[]>();
  for (const r of bestFirst(rs)) if (r.cuisine) groups.set(r.cuisine, [...(groups.get(r.cuisine) ?? []), r]);
  return [...groups].map(([cuisine, xs]) => ({ cuisine, best: xs[0]!, count: xs.length })).sort((a, b) => b.count - a.count || a.cuisine.localeCompare(b.cuisine)).slice(0, n);
}

/**
 * The Health Department's violation codes for the pest a question names: 04K live rats, 04L live
 * mice, 04M live roaches, 04N filth flies. "Pests" or "vermin" is all four.
 */
export function pestCodes(q: string): { codes: string[]; words: string } {
  const s = q.toLowerCase();
  const rodents = /\b(rats?|mice|mouse|rodents?)\b/.test(s);
  const roaches = /\b(roach\w*|cockroach\w*)\b/.test(s);
  const flies = /\bflies\b/.test(s);
  const codes = [...(rodents ? ["04K", "04L"] : []), ...(roaches ? ["04M"] : []), ...(flies ? ["04N"] : [])];
  const words = [rodents && "rats or mice", roaches && "roaches", flies && "flies"].filter(Boolean).join(" or ");
  return codes.length ? { codes, words } : { codes: ["04K", "04L", "04M", "04N"], words: "rats, mice, roaches or flies" };
}
