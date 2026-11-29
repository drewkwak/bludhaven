// "Astoria vs Long Island City" (usefulness Q18): where two or more places differ most, across every
// dataset the profile index ranks. Each dataset's percentile among all places of the kind (per home
// when the index has one, else by count) is set side by side; the largest gaps lead. Pure: the panel
// loads the rank files.
import type { RankCell } from "./profile";

export interface Diff {
  ds: string;
  pcts: number[];
  gap: number;
  hi: number;
}

/**
 * Datasets every place has, by the largest gap between any two places' percentiles, at most `max`.
 * `keep` says which datasets count (tier, archived). The highest place is `hi`, an index into the input.
 */
export function differences(
  ranks: readonly Record<string, RankCell>[],
  keep: (ds: string) => boolean,
  max = 8,
  minGap = 20,
): Diff[] {
  if (ranks.length < 2) return [];
  const out: Diff[] = [];
  for (const ds of Object.keys(ranks[0]!)) {
    if (!keep(ds) || !ranks.every((r) => r[ds])) continue;
    const pcts = ranks.map((r) => r[ds]![1] ?? r[ds]![0]);
    const hi = pcts.indexOf(Math.max(...pcts)),
      lo = Math.min(...pcts);
    const gap = pcts[hi]! - lo;
    if (gap >= minGap) out.push({ ds, pcts, gap, hi });
  }
  return out
    .sort((a, b) => b.gap - a.gap || a.ds.localeCompare(b.ds))
    .slice(0, max);
}
