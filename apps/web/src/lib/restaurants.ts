// Restaurant questions Ask answers from the restaurants set (usefulness Q30–Q32): which are closed by
// the Health Department, which are failing near a place, and which have the best grades there.
// Pure: the panel loads the rows, these decide which and in what order.
import { FAIL, type Restaurant } from "../features/place/failing";

export type RestaurantAsk = "closed" | "failing" | "best";

/** The kind of restaurant question, or undefined when it isn't one. */
export function restaurantAsk(q: string): RestaurantAsk | undefined {
  const s = q.toLowerCase();
  if (!/\b(restaurants?|eater(y|ies)|food (safety|grades?|inspections?)|places to eat|delis?|bodegas?|cafes?|pizzerias?)\b/.test(s)) return undefined;
  if (/\b(closed|shut( down)?|closures?|padlocked)\b/.test(s)) return "closed";
  if (/\b(best|cleanest|safest|top|good|highest) (food )?(safety )?(grades?|scores?|inspections?|rated)\b|\bgrade a\b|\bcleanest\b/.test(s)) return "best";
  if (/\b(fail\w*|worst|dirtiest|violations?|grade c|bad (grades?|inspections?)|roach\w*|mice|rats?)\b/.test(s)) return "failing";
  return undefined;
}

const by = (a: string | null, b: string | null) => (b ?? "").localeCompare(a ?? "");

/** Closed on their latest inspection, most recent closure first. */
export const closedFirst = <R extends Restaurant>(rs: readonly R[]) => rs.filter((r) => r.failed & FAIL.closed).sort((a, b) => by(a.last_closed ?? a.inspected, b.last_closed ?? b.inspected));

/**
 * Graded A, lowest score first (fewer points is cleaner), then no critical violation, then never
 * closed, then the latest grade. A restaurant failing now is never "best", whatever its grade.
 */
export const bestFirst = <R extends Restaurant>(rs: readonly R[]) =>
  rs.filter((r) => r.grade === "A" && r.failed === 0 && r.score != null)
    .sort((a, b) => a.score! - b.score! || a.critical - b.critical || Number(!!a.last_closed) - Number(!!b.last_closed) || by(a.graded, b.graded));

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
