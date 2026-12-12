// Picked help/restroom row index shared between map and Help layer.
import { useSyncExternalStore } from "react";

let picked: number | null = null;
const subs = new Set<() => void>();

export function pickRestroomAt(i: number | null) {
  if (i === picked) return;
  picked = i;
  for (const f of subs) f();
}

export const usePickedRestroom = (): number | null =>
  useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => picked, () => null);
