// Where each sale's price label goes on the event strip (QA-109): beside its dashed line, to the right
// when there is room and to the left near the strip's end, so a label never runs into the column
// headers ("12 months") or into another label. A label with no room is left off; its line stays.

/** A label's width as a share of the strip's width: "$16.7M" with its gap, on a phone-width strip. */
export const LABEL_SHARE = 0.14;

export type Side = "right" | "left" | null;

/**
 * The side for each mark's label, in the order given. `at` is the mark's position from 0 to 1. The
 * latest sale is placed first, since it matters most, then each earlier one where it still fits.
 */
export function labelSides(at: readonly number[], w = LABEL_SHARE): Side[] {
  const taken: [number, number][] = [];
  const free = (a: number, b: number) => a >= 0 && b <= 1 && taken.every(([x, y]) => b <= x || a >= y);
  const out: Side[] = at.map(() => null);
  for (const i of at.map((_, i) => i).sort((a, b) => at[b]! - at[a]!)) {
    const f = at[i]!;
    const side: Side = free(f, f + w) ? "right" : free(f - w, f) ? "left" : null;
    if (side === "right") taken.push([f, f + w]);
    if (side === "left") taken.push([f - w, f]);
    out[i] = side;
  }
  return out;
}
