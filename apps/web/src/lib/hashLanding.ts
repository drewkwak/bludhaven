// A page opened at a section (/b/{bbl}#stabilized, from a question's answer) lands on that section
// and stays there while the page above it finishes drawing. The browser scrolls to the section once,
// as the HTML arrives; charts, the street stage and cards then load above it and push or pull it out
// of view, so a phone could open on the section after the one asked about (QA-281).

/** Stop holding the section in place after this long without the page moving, or this long in all. */
export const QUIET_MS = 1500;
export const MAX_MS = 8000;

/** The element a hash names, when it is a plain section id ("#stabilized", "#lane-hpdviol"). */
export function hashTarget(hash: string, doc: Pick<Document, "getElementById">): HTMLElement | null {
  const id = /^#([A-Za-z][\w-]{0,63})$/.exec(hash)?.[1];
  return id ? doc.getElementById(id) : null;
}

/**
 * Hold the section the URL names at the top of its scroller until the page settles or the person
 * scrolls, taps or types. Returns the cleanup.
 */
export function holdHashTarget(win: Window = window): () => void {
  const hash = win.location.hash;
  // Looked up again each frame: a re-render can replace the section's element with a new one.
  const find = () => hashTarget(hash, win.document);
  const first = find();
  if (!first) return () => {};
  const start = performance.now();
  let quietSince = start;
  let frame = 0;
  const pin = (el: HTMLElement) => {
    el.scrollIntoView({ block: "start" });
    return el.getBoundingClientRect().top;
  };
  let at = pin(first);
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const e of USER) win.removeEventListener(e, stop, true);
  };
  const tick = (now: number) => {
    const el = find();
    if (!el || win.location.hash !== hash) return stop();
    if (Math.abs(el.getBoundingClientRect().top - at) > 1) {
      at = pin(el);
      quietSince = now;
    }
    if (now - quietSince > QUIET_MS || now - start > MAX_MS) return stop();
    frame = requestAnimationFrame(tick);
  };
  for (const e of USER) win.addEventListener(e, stop, { capture: true, passive: true });
  frame = requestAnimationFrame(tick);
  return stop;
}
const USER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
