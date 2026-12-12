// Shared street-cleaning view state, NY clock, and tiny UI helpers for Curbs, ParkPanel, StreetCleaning.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AspSide } from "@bludhaven/schema/asp";
import { nyTime, type NyTime } from "../../lib/asp";
import type { Horizon } from "../../lib/curbs";
import { m as msg } from "../../paraglide/messages.js";

export interface CurbView {
  sides: AspSide[];
  picked: AspSide | null;
  far: boolean;
  loading: boolean;
  horizon: Horizon;
  horizonLabel: string;
  panel: boolean;
}

let state: CurbView = { sides: [], picked: null, far: true, loading: false, horizon: "now", horizonLabel: "", panel: false };
const subs = new Set<() => void>();
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function setCurbView(p: Partial<CurbView>) {
  state = { ...state, ...p };
  for (const f of subs) f();
}
export const pickCurb = (picked: AspSide | null) => setCurbView({ picked });
export const setHorizon = (horizon: Horizon, horizonLabel = "") => setCurbView({ horizon, horizonLabel: horizon === "now" ? "" : horizonLabel });
export const useCurbView = (): CurbView => useSyncExternalStore(sub, () => state, () => state);
export const useHorizon = (): string => useSyncExternalStore(sub, () => state.horizonLabel, () => state.horizonLabel);
export const pickCurbAt = (i: number | null) => pickCurb(i === null ? null : (state.sides[i] ?? null));

const TICK_MS = 30_000;
/** New York's wall clock, re-read every half minute (null until mounted, so SSR has none). */
export function useNyNow(on = true): NyTime | null {
  const [now, setNow] = useState<NyTime | null>(null);
  useEffect(() => {
    if (!on) return;
    const read = () => setNow(nyTime(new Date()));
    read();
    const id = setInterval(read, TICK_MS);
    const back = () => !document.hidden && read();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on]);
  return now;
}

export const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

export function locateUser(setNote: (s: string | null) => void, onPos: (lon: number, lat: number) => void) {
  if (!("geolocation" in navigator)) return setNote(msg.side_park_no_geo());
  setNote(msg.side_park_finding_you());
  navigator.geolocation.getCurrentPosition(
    (p) => (setNote(null), onPos(p.coords.longitude, p.coords.latitude)),
    () => setNote(msg.side_park_geo_denied()),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
  );
}
