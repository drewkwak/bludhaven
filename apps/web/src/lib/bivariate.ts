// The two-variable color for a joined "vs" view (ADR 0019): each measure cut into thirds over the
// areas that have both, and each area colored by its pair of thirds. Pure, so the map, the legend
// and the tests agree.

export interface BiView {
  /** Area id to class, a third × 3 + b third (0 is low on both, 8 high on both). */
  classes: Map<string, number>;
  /** The values that end the first and second thirds, per measure. */
  cutsA: [number, number];
  cutsB: [number, number];
  /** Areas per class, in class order. */
  counts: number[];
  a: string;
  b: string;
}

/** The values at a third and two thirds of the way through, by rank. */
export function thirds(xs: number[]): [number, number] {
  const s = [...xs].sort((p, q) => p - q);
  const at = (q: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]!;
  return [at(1 / 3), at(2 / 3)];
}

const third = (x: number, [c1, c2]: [number, number]) => (x <= c1 ? 0 : x <= c2 ? 1 : 2);

/** Under nine areas a 3 × 3 color says nothing, so there is no view. */
export function bivariate(
  pairs: readonly { id: string; a: number; b: number }[],
  a: string,
  b: string,
): BiView | undefined {
  if (pairs.length < 9) return undefined;
  const cutsA = thirds(pairs.map((p) => p.a)),
    cutsB = thirds(pairs.map((p) => p.b));
  const classes = new Map<string, number>();
  const counts = Array.from({ length: 9 }, () => 0);
  for (const p of pairs) {
    const k = third(p.a, cutsA) * 3 + third(p.b, cutsB);
    classes.set(p.id, k);
    counts[k]!++;
  }
  return { classes, cutsA, cutsB, counts, a, b };
}
