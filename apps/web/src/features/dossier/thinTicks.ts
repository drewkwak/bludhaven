// Year labels on a strip's axis, thinned to what fits its width.
/** Room each axis label needs, in px: a four-digit year at the axis size plus a gap. */
const TICK_ROOM = 44;

/** Every k-th tick, k the smallest step that gives each label TICK_ROOM at this width. Before the
 * width is known (the server's drawing) it keeps at most five, which fit a phone. */
export function thinTicks(ticks: [number, string][], n: number, width: number): [number, string][] {
  if (ticks.length < 2) return ticks;
  const gap = ((ticks[1]![0] - ticks[0]![0]) / n) * width;
  const k = width ? Math.max(1, Math.ceil(TICK_ROOM / Math.max(gap, 1))) : Math.ceil(ticks.length / 5);
  return ticks.filter((_, i) => i % k === 0);
}
