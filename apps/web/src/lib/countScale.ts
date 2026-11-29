// The count scale, fitted to what is on screen. The published breaks are the city's: they cap
// where a busy tract sits (rats run 4 · 8 · 15 · 30 · 45 · 200), so a place where every tract
// has hundreds draws one flat color, and a sparse dataset (2018 poll sites: nearly every tract 0
// or 1) puts its ones in the darkest blue, which reads as the "none" color beside it.
// So the classes are cut from the counts of the areas in view (the focused place, else the city),
// and they use the top of the ramp only: the darkest blue is never used, so any count at all
// stands clear of none. A dataset with a handful of distinct counts gets one class per count.
import type { EventFrame } from "./eventFrame";

/** Ramp colors (palettes count) the classes may use; the first sits too close to "none". */
export const RAMP = 7;
const MAX_CLASSES = RAMP - 1;
/** The class of a zero count: drawn in the plain "none" color, without the no-data hatch. */
export const ZERO = -3;

const nice = (v: number) => {
  if (v < 10) return Math.round(v);
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.round(v / (p / 2)) * (p / 2);
};

function quantile(sorted: readonly number[], q: number) {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i),
    hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/** Breaks for positive counts: each distinct count its own class when there are few, else quantiles. */
export function countBreaks(values: readonly number[]): number[] {
  const pos = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!pos.length) return [];
  const distinct = [...new Set(pos)];
  if (distinct.length <= MAX_CLASSES) return distinct.slice(1);
  const out: number[] = [];
  for (let i = 1; i < MAX_CLASSES; i++) {
    const b = nice(quantile(pos, i / MAX_CLASSES));
    if (b > pos[0]! && b > (out[out.length - 1] ?? -Infinity)) out.push(b);
  }
  return out;
}

const classOf = (v: number, breaks: readonly number[]) => {
  let k = 0;
  while (k < breaks.length && v >= breaks[k]!) k++;
  return k;
};

/**
 * The frame recolored on breaks fitted to the areas in `within` (ids at the frame's level), or to
 * every area. `shift` is how many dark ramp colors are skipped, for the legend. Change frames keep
 * their fixed percent breaks.
 */
export function fitCounts(ev: EventFrame, within?: ReadonlySet<string>): EventFrame & { shift: number } {
  if (ev.change) return { ...ev, shift: 0 };
  const { ids, areas } = ev.frame;
  const vals: number[] = [];
  ids.forEach((id, i) => {
    const v = areas[i]!.value;
    if (v != null && (!within || within.has(id))) vals.push(v);
  });
  const breaks = countBreaks(vals);
  const shift = RAMP - (breaks.length + 1);
  // A zero is a count, not a gap: plain (ZERO), never hatched like an area with no value (-1).
  const next = areas.map((a) => ({
    ...a,
    k: a.value == null ? -1 : a.value <= 0 ? ZERO : shift + classOf(a.value, breaks),
  }));
  return { ...ev, shift, frame: { ...ev.frame, areas: next, breaks } };
}

/** How many areas in view have any count at all, for "most tracts have none". */
export function anyShare(ev: EventFrame, within?: ReadonlySet<string>): { any: number; of: number } {
  let any = 0,
    of = 0;
  ev.frame.ids.forEach((id, i) => {
    if (within && !within.has(id)) return;
    const v = ev.frame.areas[i]!.value;
    if (v == null) return;
    of++;
    if (v > 0) any++;
  });
  return { any, of };
}
