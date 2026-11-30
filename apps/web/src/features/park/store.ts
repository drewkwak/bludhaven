// What the street cleaning layer has on screen, shared by the map (features/viewer/Stage), its key
// and card (Curbs) and the panel (ParkPanel): the curbs loaded for the view and the one picked.
import { useSyncExternalStore } from "react";
import type { AspSide } from "@bludhaven/schema/asp";

export interface CurbView {
  sides: AspSide[];
  picked: AspSide | null;
  /** The map is too far out to draw curbs. */
  far: boolean;
  /** Curbs are being read for the view. */
  loading: boolean;
}

let state: CurbView = { sides: [], picked: null, far: true, loading: false };
const subs = new Set<() => void>();

export function setCurbView(p: Partial<CurbView>) {
  state = { ...state, ...p };
  for (const f of subs) f();
}
export const pickCurb = (picked: AspSide | null) => setCurbView({ picked });

export function useCurbView(): CurbView {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
    () => state,
  );
}

/** A tap on the map's curb `i` (its index in `sides`), or a tap that missed. */
export const pickCurbAt = (i: number | null) => pickCurb(i === null ? null : (state.sides[i] ?? null));
