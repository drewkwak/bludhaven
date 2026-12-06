// Plain statistics over number lists.

/** The middle value, or the mean of the two middle values; NaN for an empty list. */
export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  const hi = s[m] ?? NaN;
  return s.length % 2 ? hi : ((s[m - 1] ?? NaN) + hi) / 2;
}

/** The p-quantile (0..1, clamped) of an ascending list, interpolated; 0 for an empty list. */
export function quantile(sorted: readonly number[], p: number): number {
  const i = Math.min(Math.max(p, 0), 1) * (sorted.length - 1);
  const lo = sorted[Math.floor(i)];
  const hi = sorted[Math.ceil(i)];
  if (lo === undefined || hi === undefined) return 0;
  return lo + (hi - lo) * (i - Math.floor(i));
}
