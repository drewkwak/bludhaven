// Restaurant questions Ask answers from the restaurants set (usefulness Q30–Q32): which are closed by
// the Health Department, which are failing near a place, and which have the best grades there.
// Pure: the panel loads the rows, these decide which and in what order.
import { FAIL, type Restaurant } from "../features/place/failing";

export type RestaurantAsk = "closed" | "failing" | "best";

/** The kind of restaurant question, or undefined when it isn't one. */
export function restaurantAsk(q: string): RestaurantAsk | undefined {
  const s = q.toLowerCase();
  if (
    !/\b(restaurants?|eater(y|ies)|food (safety|grades?|inspections?)|places to eat|delis?|bodegas?|cafes?|pizzerias?)\b/.test(
      s,
    )
  )
    return undefined;
  if (/\b(closed|shut( down)?|closures?|padlocked)\b/.test(s)) return "closed";
  if (
    /\b(best|cleanest|safest|top|good|highest) (food )?(safety )?(grades?|scores?|inspections?|rated)\b|\bgrade a\b|\bcleanest\b/.test(
      s,
    )
  )
    return "best";
  if (
    /\b(fail\w*|worst|dirtiest|violations?|grade c|bad (grades?|inspections?)|roach\w*|mice|rats?)\b/.test(
      s,
    )
  )
    return "failing";
  return undefined;
}

const by = (a: string | null, b: string | null) =>
  (b ?? "").localeCompare(a ?? "");

/** Closed on their latest inspection, most recent closure first. */
export const closedFirst = <R extends Restaurant>(rs: readonly R[]) =>
  rs
    .filter((r) => r.failed & FAIL.closed)
    .sort((a, b) =>
      by(a.last_closed ?? a.inspected, b.last_closed ?? b.inspected),
    );

/**
 * Graded A, lowest score first (fewer points is cleaner), then no critical violation, then never
 * closed, then the latest grade. A restaurant failing now is never "best", whatever its grade.
 */
export const bestFirst = <R extends Restaurant>(rs: readonly R[]) =>
  rs
    .filter((r) => r.grade === "A" && r.failed === 0 && r.score != null)
    .sort(
      (a, b) =>
        a.score! - b.score! ||
        a.critical - b.critical ||
        Number(!!a.last_closed) - Number(!!b.last_closed) ||
        by(a.graded, b.graded),
    );
