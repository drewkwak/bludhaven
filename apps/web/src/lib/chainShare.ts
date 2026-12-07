import type { ChainStep, Keep } from "@bludhaven/schema";

/**
 * A side said before a measure is shared by the measures listed after it with no side of their own:
 * "above-average rats and evictions", "lots of heat complaints, rats and evictions" (QA-453, QA-471).
 */
export function shareDown(
  steps: ChainStep[],
  ms: readonly { at: { from: number; to: number } }[],
  t: string,
  at: { from: number; keep: Keep },
): void {
  for (let k = at.from + 1; k < ms.length; k++) {
    const st = steps[k],
      gap = t.slice(ms[k - 1]?.at.to ?? 0, ms[k]?.at.from ?? 0).trim();
    if (st?.keep !== "show" || !/^(?:and(?: in| of| for)?)?$/.test(gap)) return;
    steps[k] = { ...st, keep: at.keep };
  }
}
