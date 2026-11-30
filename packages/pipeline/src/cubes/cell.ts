// One count or sum into a cube cell. Cells are unsigned 16-bit (C3), so a value written straight into
// a Uint16Array wraps: a net loss of 2 homes became 65,534 new ones. Every count cube writes through
// here. A value below zero gets no value and the noEstimate flag (it can't be shown, and it is held
// out of ranks); a measure that can go negative publishes its gains and losses as two measures.
import { CubeFlag, NO_VALUE } from "@bludhaven/schema";

/** The cell for v at this scale: a whole number 0 to 65,534, or no value below zero. */
export function cellOf(v: number, scale = 1): { value: number; flags: number } {
  if (!Number.isFinite(v) || v < 0) return { value: NO_VALUE, flags: CubeFlag.noEstimate };
  return { value: Math.min(NO_VALUE - 1, Math.round(v / scale)), flags: 0 };
}

/**
 * The scale for one cube's cells, and the line above which a cell is an outlier. A cell holds at
 * most 65,000 × scale, so one implausible place (a building that files 400,000 units with bedbugs)
 * used to set a scale of 13 and round every ordinary tract's handful to 0 or 13: Bushwick's units
 * with bedbugs came out a third low. When the scale would leave the typical busy place (the 99th
 * percentile) fewer than MIN_STEPS steps, the scale comes from the places under OUTLIER_TIMES × that
 * percentile instead, and the places over it are capped at the top cell and held (see outlierCell).
 */
export const OUTLIER_TIMES = 50;
export const MIN_STEPS = 10;
export function scaleFor(values: readonly number[]): { scale: number; cap?: number } {
  const pos = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!pos.length) return { scale: 1 };
  const max = pos[pos.length - 1]!;
  const plain = Math.max(1, Math.ceil(max / 65000));
  const p99 = pos[Math.floor(0.99 * (pos.length - 1))]!;
  if (plain === 1 || p99 / plain >= MIN_STEPS) return { scale: plain };
  const cap = OUTLIER_TIMES * p99;
  const under = pos.filter((v) => v <= cap);
  return { scale: Math.max(1, Math.ceil((under[under.length - 1] ?? 1) / 65000)), cap };
}

/** A cell under scaleFor's result: an outlier over the cap is the top cell, flagged and held out of totals and ranks. */
export function cellUnder(v: number, s: { scale: number; cap?: number }): { value: number; flags: number } {
  if (s.cap != null && Number.isFinite(v) && v > s.cap) return { value: NO_VALUE - 1, flags: CubeFlag.topCoded | CubeFlag.held };
  return cellOf(v, s.scale);
}
