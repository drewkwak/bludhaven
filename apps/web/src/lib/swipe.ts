// A trackpad's sideways two-finger swipe is the browser's Back and Forward (Chrome, Safari, Edge on a
// Mac). A map that takes every wheel event (and calls preventDefault on it) swallows that gesture, so
// Back seemed broken on any page with a map. A mostly sideways wheel with no pinch goes to the page.

/** A wheel that is mostly sideways and not a pinch (a pinch arrives as ctrlKey). */
export const sideways = (e: WheelEvent) =>
  !e.ctrlKey && Math.abs(e.deltaX) > 2 * Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0;

/** Keeps sideways swipes away from what is inside `el` (a map), so the browser can go Back. */
export function letSwipeBack(el: HTMLElement): () => void {
  const stop = (e: WheelEvent) => {
    if (sideways(e)) e.stopPropagation();
  };
  el.addEventListener("wheel", stop, { capture: true, passive: true });
  return () => el.removeEventListener("wheel", stop, { capture: true });
}
