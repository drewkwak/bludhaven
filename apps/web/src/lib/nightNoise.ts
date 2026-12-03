// "How noisy is this block at night?" (usefulness Q11): 311 noise complaints made between 10 pm and
// 7 am (the noise311 set's night category) for a place, against every place at its grain. Pure.
import { m } from "../paraglide/messages.js";

/** The share of a place's timed noise complaints made at night; complaints stamped midnight (no time) are left out. */
export const nightShare = (night: number, day: number) => (night + day > 0 ? night / (night + day) : null);

/** The percent of values below v (0–100). */
export function percentBelow(values: readonly number[], v: number): number {
  if (!values.length) return 0;
  let below = 0;
  for (const x of values) if (x < v) below++;
  return (below / values.length) * 100;
}

/** The last year that is a full year: not the current calendar year, and not one a period calls "to date". */
export function lastFullYear(years: readonly number[], periods: Record<string, string> | undefined, now = new Date().getFullYear()): number | undefined {
  const full = years.filter((y) => y < now && !/to date/i.test(periods?.[String(y)] ?? ""));
  return full.length ? full[full.length - 1] : undefined;
}

/** The part of the day 311 splits noise complaints into: night (10 pm to 7 am) or day. */
export type NoiseHour = "night" | "day";

/**
 * The plain call on a place's noise at that hour against the typical place at its grain: louder
 * only when its rate is at least a quarter above the typical one and in the upper third, quieter at
 * a fifth below and in the lower third (the neighborhood verdicts' rule, lib/placeVerdict).
 */
export function nightCall(rate: number, typical: number | undefined, below: number, hour: NoiseHour = "night"): string {
  const ratio = typical ? rate / typical : 1;
  const day = hour === "day";
  if (ratio >= 1.25 && below >= 67) return day ? m.tpl_day_noisier() : m.tpl_night_noisier();
  if (ratio <= 0.8 && below <= 33) return day ? m.tpl_day_quieter() : m.tpl_night_quieter();
  return day ? m.tpl_day_typical() : m.tpl_night_typical();
}
