// A lot's sunlight brief worked out ahead of time (the lotsun set), with the page's own code, so the
// stored answer and the one the browser works out can't differ. The pipeline writes it for every lot
// with a point; the building page shows it at once and works it out live only for a lot without one,
// or with planned buildings nearby (what they would take is not stored).
// The stored form and its reading live here, light enough for the page; the working out is in lotsunOf.ts.
import type { SunBrief } from "./sunwork";

// 2 (Nov 30): wp, the afternoon share, for "mostly in the afternoon".
export const LOTSUN_FORMAT = 2;

/**
 * One lot: minutes of direct sun on each floor, bottom first, on the shortest day (w) and the longest
 * (s); the minutes the sun is up on each (wu, su); and the lot's buildings when it has more than one (n).
 */
export interface LotSun {
  w: number[];
  /** Of w, the minutes after the middle of the day (format 2; absent in format 1 files). */
  wp?: number[];
  wu: number;
  s: number[];
  su: number;
  n?: number;
}

/** A lotsun block file: one per tax block's first six BBL digits, like the buildings set. */
export interface LotSunFile {
  v: number;
  lots: Record<string, LotSun>;
}

/** The two days the set works out, as the page names them (sunDays: "dec" and "jun"). */
export interface LotSunDays {
  winter: string;
  summer: string;
}

const minutes = (h: number) => Math.round(h * 60);

/** A brief in the stored form. */
export const toLotSun = (b: SunBrief): LotSun => ({
  w: b.hours.map(minutes),
  ...(b.pm ? { wp: b.pm.map(minutes) } : {}),
  wu: minutes(b.up),
  s: b.summer?.hours.map(minutes) ?? [],
  su: minutes(b.summer?.up ?? 0),
  ...(b.buildings > 1 ? { n: b.buildings } : {}),
});

/** The stored form as the brief the page reads. */
export const briefOf = (x: LotSun, days: LotSunDays): SunBrief => ({
  day: days.winter,
  hours: x.w.map((m) => m / 60),
  ...(x.wp ? { pm: x.wp.map((m) => m / 60) } : {}),
  kept: null,
  up: x.wu / 60,
  buildings: x.n ?? 1,
  summer: x.s.length ? { day: days.summer, hours: x.s.map((m) => m / 60), up: x.su / 60 } : null,
});
