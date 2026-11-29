// "How noisy is this block at night?" (usefulness Q11): 311 noise complaints made between 10 pm and
// 7 am (the noise311 set's night category) for a place, against every place at its grain. Pure.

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

/**
 * The plain call on a place's night noise against the typical place at its grain: louder only when
 * its rate is at least a quarter above the typical one and in the upper third, quieter at a fifth
 * below and in the lower third (the neighborhood verdicts' rule, lib/placeVerdict).
 */
export function nightCall(rate: number, typical: number | undefined, below: number): string {
  const ratio = typical ? rate / typical : 1;
  if (ratio >= 1.25 && below >= 67) return "Noisier at night than most of the city";
  if (ratio <= 0.8 && below <= 33) return "Quieter at night than most of the city";
  return "About typical for the city at night";
}
