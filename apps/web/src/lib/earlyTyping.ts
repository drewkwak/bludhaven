import { type RefObject, useLayoutEffect } from "react";

// Words typed into a search box before the page finished loading. React resets a controlled input
// to its state ("") when it hydrates, so someone who started typing on a slow connection lost what
// they had typed. The value is noted per element here and handed back to the box once it is live.
const early = new WeakMap<HTMLInputElement, string>();

function note(el: EventTarget | null) {
  if (el instanceof HTMLInputElement && el.value) early.set(el, el.value);
}

if (typeof document !== "undefined") {
  // Typed before this module ran, then anything typed until the box mounts.
  for (const el of document.querySelectorAll("input")) note(el);
  document.addEventListener("input", (e) => note(e.target), true);
}

/** Puts back what was typed into `ref`'s box before hydration, once, as if it had been typed now. */
export function useEarlyTyping(ref: RefObject<HTMLInputElement | null>, put: (text: string) => void) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const text = early.get(el);
    early.delete(el);
    // The box may still show the words here: React writes its own (empty) state into it after this
    // effect, so the words go into state rather than being trusted to stay in the element.
    if (!text) return;
    put(text);
    if (document.activeElement === el) requestAnimationFrame(() => el.setSelectionRange(text.length, text.length));
    // Runs once, on mount: `put` is a fresh closure each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
