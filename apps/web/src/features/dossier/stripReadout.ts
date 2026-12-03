// What the event strip's readout lists for a period, and which periods make it tallest.
import type { StripLane } from "./EventStrip";

/** The lanes with a record in period c, as the readout lists them. */
export function readoutItems(lanes: StripLane[], c: number) {
  return lanes
    .map((l) => ({ label: l.label, v: l.cells.get(c) ?? 0, s: l.strong?.get(c) ?? 0, r: l.ref?.get(c) }))
    .filter((x) => x.v > 0);
}

/** The periods whose readout is longest in characters, the likeliest to wrap furthest; ties keep the earlier period. */
export function busiestPeriods(
  lanes: StripLane[],
  start: number,
  end: number,
  fmt: (p: number) => string,
  k = 3,
): number[] {
  const len = (c: number) =>
    readoutItems(lanes, c).reduce(
      (a, x) => a + x.label.length + String(x.v).length + (x.s ? 24 : 0) + (x.r != null ? 6 : 0) + 4,
      fmt(c).length,
    );
  const scored: [number, number][] = [];
  for (let c = start; c <= end; c++) scored.push([c, len(c)]);
  return scored
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, k)
    .map(([c]) => c);
}
