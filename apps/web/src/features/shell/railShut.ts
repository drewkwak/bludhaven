// Whether the person has hidden the rail for more map. Kept for the visit (across pages), not across
// loads: the server always draws the rail open, so restoring a closed rail at load would move the
// map after it paints (CLS). A person's own click or \ key moves it, which CLS does not count.
import { useSyncExternalStore } from "react";

let shut = false;
const subs = new Set<() => void>();

export function setRailShut(v: boolean) {
  if (v === shut) return;
  shut = v;
  for (const f of subs) f();
}

export const toggleRail = () => setRailShut(!shut);
export const isRailShut = () => shut;

export function useRailShut() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    isRailShut,
    () => false,
  );
}

/** The \ key hides or shows the rail, unless the person is typing. */
export function isRailKey(e: KeyboardEvent) {
  if (e.key !== "\\" || e.metaKey || e.ctrlKey || e.altKey) return false;
  const t = e.target as HTMLElement | null;
  return !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
}

/** A tab to open the rail on, set by a link outside it (the home page's "Saved"), read once. */
let nextTab: "case" | "saved" | "data" | null = null;
export const openRailOn = (t: "case" | "saved" | "data") => { nextTab = t; };
export function takeRailTab() { const t = nextTab; nextTab = null; return t; }
