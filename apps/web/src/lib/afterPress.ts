// Waits until a press has ended and the page has painted: a tap's own frame stays its own. Work that
// runs as one long task (building the live map) started from inside a tap is that tap's delay before
// anything moves on screen, which is what INP measures; started after this, it is not.

/** How long a press that never reports its end may hold the work back. */
const MAX_HOLD_MS = 1000;

export function afterPress(
  pressing: { current: boolean },
  w: Pick<Window, "addEventListener" | "removeEventListener" | "requestAnimationFrame" | "setTimeout"> = window,
): Promise<void> {
  return new Promise((done) => {
    // After the next frame paints, then one task later: the paint is on screen before the work starts.
    const paint = () => w.requestAnimationFrame(() => w.setTimeout(done, 0));
    if (!pressing.current) return paint();
    const evs = ["pointerup", "pointercancel", "click"] as const;
    let fired = false;
    const end = () => {
      if (fired) return;
      fired = true;
      pressing.current = false;
      evs.forEach((e) => w.removeEventListener(e, onEnd, true));
      paint();
    };
    // The click a tap makes comes a moment after its pointerup: wait for it too, briefly.
    const onEnd = (e: Event) => (e.type === "click" ? end() : w.setTimeout(end, 120));
    evs.forEach((e) => w.addEventListener(e, onEnd, { capture: true, passive: true }));
    w.setTimeout(end, MAX_HOLD_MS);
  });
}
