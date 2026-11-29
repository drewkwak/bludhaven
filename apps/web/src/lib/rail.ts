// The distribution rail behind every ranked answer (the "Instrument" frame, design canvas B): a
// place's value drawn against every place in the city. The rail is a value axis from 0 to the 98th
// percentile (so one outlier can't flatten the rest), with a faint tick at each of n even quantiles,
// so the ticks crowd where most places sit; a notch marks the median, a bright mark the place.

export interface RailScale {
  max: number;
  median: number;
  ticks: number[];
  path: string;
}

/** The p-quantile (0..1) of sorted values, linearly interpolated. */
export function quantile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0;
  const i = Math.min(Math.max(p, 0), 1) * (sorted.length - 1);
  const lo = Math.floor(i),
    hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/** Position 0..100 of a value on a rail of the given top. */
export const railAt = (max: number, v: number) =>
  max > 0 ? Math.round(Math.min(Math.max(v / max, 0), 1) * 1000) / 10 : 0;

/** The rail for a set of values: its top, the median's position and n quantile ticks, plus their SVG path. */
export function railScale(values: readonly number[], n = 39): RailScale {
  const xs = values
    .filter(Number.isFinite)
    .slice()
    .sort((a, b) => a - b);
  const top = quantile(xs, 0.98) || xs[xs.length - 1] || 1;
  const ticks = xs.length
    ? Array.from({ length: n }, (_, i) =>
        railAt(top, quantile(xs, (i + 0.5) / n)),
      )
    : [];
  return {
    max: top,
    median: railAt(top, quantile(xs, 0.5)),
    ticks,
    path: ticks.map((x) => `M${x} 5V11`).join(""),
  };
}
