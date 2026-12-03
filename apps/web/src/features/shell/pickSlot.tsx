// Where a tapped map feature's card goes on a desktop: the top of the side panel, so the card never
// covers the map and the area the panel was about stays right under it. Without a panel on screen
// (the first-timer guide), the card floats in the map's corner as before.
import { useCallback, useSyncExternalStore } from "react";

let slot: HTMLElement | null = null;
const subs = new Set<() => void>();

function set(el: HTMLElement | null) {
  if (el === slot) return;
  slot = el;
  for (const f of subs) f();
}

export function usePickSlot(): HTMLElement | null {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => slot,
    () => null,
  );
}

/** The panel's place for a tapped feature's card. Render it once, at the top of the side panel. */
export function PickSlot() {
  const ref = useCallback((el: HTMLDivElement | null) => set(el), []);
  return <div ref={ref} />;
}
