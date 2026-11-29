// ADR 0026: some sources leave far more records without a location in some years than in others
// (NYPD crashes: 7.8% unlocated in 2024, 0.8% in 2025). Counts by place across such a year rise or
// fall with the geocoding, not the events. A change-over-time answer by place says so, with both
// shares, and points at the citywide total, which counts every record located or not.
import { placementShift, type DatasetQuality } from "@bludhaven/schema";

const share = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

/** The sentence a comparison from `from` to `to` by place needs, or undefined when coverage held. */
export function placementWords(
  q: DatasetQuality | undefined,
  from: number,
  to: number,
  what?: string,
): string | undefined {
  const s = placementShift(q, from, to);
  if (!s) return undefined;
  const dir = s.to > s.from ? "fewer" : "more";
  return `${what ? `${what}: the` : "The"} share of records with no usable location went from ${share(s.from)} in ${s.year - 1} to ${share(s.to)} in ${s.year}, so ${dir} records landed on a place that year. Counts by place across ${s.year} move with that, not only with events; the citywide total, which counts every record, is the steadier guide.`;
}
