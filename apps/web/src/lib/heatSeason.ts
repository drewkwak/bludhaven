// "Has this building had heat complaints in winter?" (usefulness Q5): a lot's HPD heat and hot water
// complaints (the hpdcomp lane's "HEAT/HOT WATER" category) by heat season, October 1 to May 31,
// when the housing code requires heat. Pure: the panel loads the block file.
import { monthOf } from "@bludhaven/schema/building";

export const HEAT_CAT = "hpdcomp:HEAT/HOT WATER";

export interface Season { start: number; n: number; months: number[] }

/** The heat season a month falls in, named by the year it starts (October–December: that year; January–May: the year before), or null in summer. */
export function seasonOf(m: number): number | null {
  const { year, month } = monthOf(m);
  return month >= 10 ? year : month <= 5 ? year - 1 : null;
}

/**
 * Heat-season counts for each season from `first` to the season of `last` (zero-filled), and the
 * complaints outside the season (hot water, mostly). Packed is [month, n, month, n, ...].
 */
export function heatSeasons(packed: readonly number[] | undefined, first: number, last: number) {
  const by = new Map<number, Season>();
  const lastSeason = seasonOf(last) ?? monthOf(last).year - 1;
  for (let y = first; y <= lastSeason; y++) by.set(y, { start: y, n: 0, months: [] });
  let summer = 0, latest = -1;
  if (packed) for (let i = 0; i < packed.length; i += 2) {
    const m = packed[i]!, n = packed[i + 1]!;
    if (m > last || !n) continue;
    latest = Math.max(latest, m);
    const s = seasonOf(m);
    if (s == null) { if (monthOf(m).year >= first) summer += n; continue; }
    const row = by.get(s);
    if (row) { row.n += n; row.months.push(m); }
  }
  return { seasons: [...by.values()], summer, latest };
}

export const seasonName = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
