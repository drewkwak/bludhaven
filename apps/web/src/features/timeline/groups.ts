// Pure helpers for event lanes, apart from the hooks so tests can import them without the data layer.
import { NO_VALUE } from "@bludhaven/schema";

/** The median, over groups, of each group's summed values (NO_VALUE counts as 0); null with no groups. */
export function medianOfGroups(values: ArrayLike<number>, groupOf: readonly (string | undefined)[], scale = 1): number | null {
  const sums = new Map<string, number>();
  for (let i = 0; i < values.length; i++) {
    const g = groupOf[i];
    if (g) sums.set(g, (sums.get(g) ?? 0) + (values[i] === NO_VALUE ? 0 : values[i]!));
  }
  const xs = [...sums.values()].sort((a, b) => a - b);
  return xs.length ? xs[xs.length >> 1]! * scale : null;
}

/**
 * The middle value of each year of a cube (upper of the two middles), skipping no-value areas:
 * the typical area a selected one is read against. Sorted as typed arrays (native numeric sort,
 * many times faster than a compared array sort) and worked out once per cube, since a tap that
 * selects an area asks it of every pinned dataset at once.
 */
const middles = new WeakMap<object, (number | null)[]>();
export function middleByYear(cube: { years: { value: Uint16Array }[] }, scale = 1): (number | null)[] {
  let m = middles.get(cube);
  if (!m) {
    m = cube.years.map((y) => {
      const xs = y.value.slice().sort(); // NO_VALUE (65535) sorts last
      let n = xs.length;
      while (n > 0 && xs[n - 1] === NO_VALUE) n--;
      return n ? xs[n >> 1]! : null;
    });
    middles.set(cube, m);
  }
  return m.map((v) => (v == null ? null : v * scale));
}
