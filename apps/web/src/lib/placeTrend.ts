// "Is crime going up in my neighborhood?" (usefulness Q25): one place's yearly count of a dataset,
// the last full year against the year before and against three years before, each with whether the
// change is clear of chance, and the city's change beside. Pure.
import { clear } from "./monthly";

export interface Step { from: number; to: number; a: number; b: number; pct: number; clear: boolean; city: number | null }
export interface PlaceTrend { years: number[]; here: number[]; city: number[]; last: number; steps: Step[] }

const pctOf = (a: number, b: number) => (a > 0 ? (b / a - 1) * 100 : 0);

/** Yearly counts through the last full year; steps back one and three years from it. */
export function placeTrend(years: readonly number[], here: readonly number[], city: readonly number[], last: number): PlaceTrend | undefined {
  const keep = years.map((y, i) => [y, i] as const).filter(([y]) => y <= last);
  const ys = keep.map(([y]) => y), h = keep.map(([, i]) => here[i] ?? 0), c = keep.map(([, i]) => city[i] ?? 0);
  const at = (y: number) => ys.indexOf(y);
  const steps: Step[] = [];
  for (const back of [1, 3]) {
    const i = at(last - back), j = at(last);
    if (i < 0 || j < 0) continue;
    steps.push({ from: last - back, to: last, a: h[i]!, b: h[j]!, pct: pctOf(h[i]!, h[j]!), clear: clear(h[i]!, h[j]!), city: c[i] ? pctOf(c[i]!, c[j]!) : null });
  }
  return steps.length ? { years: ys, here: h, city: c, last, steps } : undefined;
}

/** A plain verdict: "rose", "fell" or "held about level" when the change is within chance. */
export const verdict = (s: Pick<Step, "pct" | "clear">) => (!s.clear ? "held about level" : s.pct > 0 ? "rose" : "fell");
