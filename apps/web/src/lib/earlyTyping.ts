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

/**
 * Inline script for the server's page: until the page's code takes over the box, a tap on an example
 * (a button with data-q) puts its question in the box with id `box`, as the example does once it runs,
 * and sending the box waits for the code instead of reloading the page (the box's `data-go`).
 */
export function earlyExampleScript(box: string): string {
  return `(function(){var b=document.getElementById(${JSON.stringify(box)});if(!b)return;function live(){for(var k in b)if(k.indexOf("__react")===0)return true;return false}function on(e){if(live()){document.removeEventListener("click",on,true);return}var t=e.target&&e.target.closest?e.target.closest("[data-q]"):null;if(!t)return;b.value=t.getAttribute("data-q")||"";b.dispatchEvent(new Event("input",{bubbles:true}));b.focus()}function go(e){if(live()){document.removeEventListener("submit",go,true);return}if(e.target!==b.form||!b.value.trim())return;e.preventDefault();b.setAttribute("data-go","1");b.dispatchEvent(new Event("input",{bubbles:true}))}document.addEventListener("click",on,true);document.addEventListener("submit",go,true)})()`;
}
