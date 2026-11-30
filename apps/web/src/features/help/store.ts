// The restroom picked on the map, shared by the map (features/viewer/Stage, which hears the tap)
// and the layer's key and card (Restrooms, loaded with the layer).
import { useSyncExternalStore } from "react";

let picked: number | null = null;
const subs = new Set<() => void>();

/** A tap on the map's restroom `i` (its row in the set), or a tap that missed. */
export function pickRestroomAt(i: number | null) {
  if (i === picked) return;
  picked = i;
  for (const f of subs) f();
}

export function usePickedRestroom(): number | null {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => picked,
    () => null,
  );
}
