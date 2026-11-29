// Pure helpers for event lanes, apart from the hooks so tests can import them without the data layer.
import { NO_VALUE } from "@bludhaven/schema";

/** The median, over groups, of each group's summed values (NO_VALUE counts as 0); null with no groups. */
export function medianOfGroups(
  values: ArrayLike<number>,
  groupOf: readonly (string | undefined)[],
  scale = 1,
): number | null {
  const sums = new Map<string, number>();
  for (let i = 0; i < values.length; i++) {
    const g = groupOf[i];
    if (g)
      sums.set(
        g,
        (sums.get(g) ?? 0) + (values[i] === NO_VALUE ? 0 : values[i]!),
      );
  }
  const xs = [...sums.values()].sort((a, b) => a - b);
  return xs.length ? xs[xs.length >> 1]! * scale : null;
}
