// What a panel answer draws on the map (QA-2). A panel that answers on its own (features/place)
// knows its places and values; the map only knows datasets it publishes as layers. So each panel
// hands the map its own reading: values per tract, neighborhood or ZIP (air quality by district,
// a safety score), or points (intersections). Without it the map kept showing rent under an
// answer about something else.
import { useContext, useEffect, useState } from "react";
import { AnswerHover, AnswerMap, AnswerMarks, type AnswerPaint, type PaintInput } from "./answerMap";
import type { Frame } from "./view";

export type { AnswerPaint, PaintInput };

const CLASSES = 6;

function quantile(sorted: readonly number[], q: number) {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i),
    hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/** Up to six classes cut at quantiles, rounded to `digits`; equal cuts merge. */
export function paintBreaks(values: readonly number[], digits = 0): number[] {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length < 2) return [];
  const f = 10 ** digits;
  const out: number[] = [];
  for (let i = 1; i < CLASSES; i++) {
    const b = Math.round(quantile(xs, i / CLASSES) * f) / f;
    if (b > xs[0]! && b > (out[out.length - 1] ?? -Infinity)) out.push(b);
  }
  return out;
}

/**
 * The paint as a frame the map colors: classes on the top of the count ramp (like counts, the
 * darkest blue sits too close to no data), so class k of n uses ramp color k + (6 - n).
 */
export function paintFrame(p: Extract<PaintInput, { kind: "areas" }>): Frame & { shift: number } {
  const ids = Object.keys(p.values);
  const breaks = paintBreaks(Object.values(p.values), p.digits ?? 0);
  const shift = CLASSES - breaks.length;
  const areas = ids.map((id) => {
    const v = p.values[id]!;
    let k = 0;
    while (k < breaks.length && v >= breaks[k]!) k++;
    return { value: v, moe: null, top: false, xw: false, change: null, changeMoe: null, clear: true, k: k + shift };
  });
  return { ids, areas, breaks, shift };
}

/** The bounds of a set of points, padded a little, or undefined for none. */
export function pointsBox(pts: readonly [number, number, number][]): [number, number, number, number] | undefined {
  if (!pts.length) return undefined;
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const pad = 0.005;
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}

/** A panel's map: drawn while the panel shows it, cleared when it goes or has nothing. */
export function useAnswerMap(p: PaintInput | null | undefined, deps: readonly unknown[]) {
  const set = useContext(AnswerMap);
  useEffect(() => {
    if (!p) set(null);
    else if (p.kind === "areas") {
      const { ids, areas, breaks, shift } = paintFrame(p);
      set({ ...p, frame: { ids, areas, breaks }, shift });
    } else if (p.kind === "marks") set({ ...p, box: pointsBox(p.marks.flatMap((m) => (m ? [[m.lon, m.lat, 1] as [number, number, number]] : []))) });
    else set({ ...p, box: pointsBox(p.points) });
    return () => set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Props for a panel's row about one place: pointing at it or tabbing to it outlines that place on
 * the map, so the list and the map read as one. Cleared when the panel goes.
 */
export function useRowHover() {
  const set = useContext(AnswerHover);
  useEffect(() => () => set(null), [set]);
  return (id: string) => ({
    onPointerEnter: () => set(id),
    onPointerLeave: () => set(null),
    onFocus: () => set(id),
    onBlur: () => set(null),
  });
}

/**
 * Props for row `i` of a list drawn as numbered marks (a "marks" paint): pointing at the row lights
 * its mark, clicking flies the map to it and opens the row's own record below it, and a mark lit or
 * picked on the map lights the row, opens its record and brings it to the middle of the list, clear of
 * the follow-up box. `lit` says whether to draw the row lit; `open` is the row whose record shows.
 */
export function useMarkRow() {
  const mk = useContext(AnswerMarks);
  // The row whose record is open below it: the one last picked, here or on the map.
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => () => mk.light(null), [mk.light]);
  useEffect(() => {
    if (!mk.picked) return;
    setOpen(mk.picked.i);
    if (mk.picked.from !== "map") return;
    // After the record opens, so the row and its record sit together mid-list.
    requestAnimationFrame(() => document.getElementById(`mark-row-${mk.picked!.i}`)?.scrollIntoView({ block: "center" }));
  }, [mk.picked]);
  return {
    lit: mk.lit,
    open,
    row: (i: number) => ({
      id: `mark-row-${i}`,
      onPointerEnter: () => mk.light(i),
      onPointerLeave: () => mk.light(null),
      onFocus: () => mk.light(i),
      onBlur: () => mk.light(null),
      // A second click on an open row closes its record and leaves the map where it is.
      onClick: () => (open === i ? setOpen(null) : mk.pick(i, "list")),
      "aria-current": mk.lit === i ? ("true" as const) : undefined,
      "aria-expanded": open === i,
    }),
  };
}
