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
