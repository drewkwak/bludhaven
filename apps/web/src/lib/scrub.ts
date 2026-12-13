// Pointer handlers for a chart a reader scrubs to read one period. A mouse reads wherever it points.
// A finger that lands on the chart is usually scrolling the page, so it picks a period only by a tap
// or by moving sideways; a swipe up or down scrolls and leaves the reading as it was. Without this, a
// thumb scrolling past a building's record strip pinned a month's card over the buttons below it.
// Not a hook: charts call it after their early returns. A finger's state is kept per element.
import type { PointerEvent } from "react";

/** How far a finger may move, in CSS px, and still count as a tap. */
const SLOP = 8;

const fingers = new WeakMap<Element, { x: number; y: number; scrub: boolean }>();

export function scrub(pick: (e: PointerEvent<HTMLElement>) => void, clear: () => void) {
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.pointerType === "mouse") return pick(e);
      fingers.set(e.currentTarget, { x: e.clientX, y: e.clientY, scrub: false });
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (e.pointerType === "mouse") return pick(e);
      const t = fingers.get(e.currentTarget);
      if (!t) return;
      const dx = Math.abs(e.clientX - t.x);
      if (!t.scrub && dx > SLOP && dx > Math.abs(e.clientY - t.y)) t.scrub = true;
      if (t.scrub) pick(e);
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const t = fingers.get(e.currentTarget);
      fingers.delete(e.currentTarget);
      if (e.pointerType === "mouse" || !t) return;
      if (t.scrub || Math.hypot(e.clientX - t.x, e.clientY - t.y) <= SLOP) pick(e);
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      fingers.delete(e.currentTarget);
    },
    // A phone fires pointerleave right after a tap: only a mouse leaving clears the reading.
    onPointerLeave(e: PointerEvent<HTMLElement>) {
      if (e.pointerType === "mouse") clear();
    },
  };
}
