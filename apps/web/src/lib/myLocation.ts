// Where the reader is, once they ask with a "Near me" button. Held in memory for this tab only: never
// written to the URL, to storage or into a request. The map draws it as a dot; lists sort from it.
import { useSyncExternalStore } from "react";
import { m } from "../paraglide/messages.js";

export type Me = { lon: number; lat: number };
export type MeStatus = "idle" | "asking" | "here" | "off" | "outside";
export type MeState = { at: Me | null; status: MeStatus };

/** The five boroughs' bounds, with a little margin: a fix outside them has nothing to show. */
const NYC: [number, number, number, number] = [-74.27, 40.48, -73.68, 40.93];

export function inNyc(lon: number, lat: number): boolean {
  return lon >= NYC[0] && lon <= NYC[2] && lat >= NYC[1] && lat <= NYC[3];
}

let state: MeState = { at: null, status: "idle" };
const subs = new Set<() => void>();
function set(s: MeState) {
  state = s;
  for (const f of subs) f();
}

/** Ask the browser once. Resolves to the reader's spot in the city, or null when off or outside it. */
export function locateMe(geo: Geolocation | undefined = globalThis.navigator?.geolocation): Promise<Me | null> {
  if (!geo) {
    set({ at: state.at, status: "off" });
    return Promise.resolve(null);
  }
  set({ at: state.at, status: "asking" });
  return new Promise((res) => {
    geo.getCurrentPosition(
      (pos) => {
        const at = { lon: pos.coords.longitude, lat: pos.coords.latitude };
        if (!inNyc(at.lon, at.lat)) {
          set({ at: null, status: "outside" });
          return res(null);
        }
        set({ at, status: "here" });
        res(at);
      },
      () => {
        set({ at: null, status: "off" });
        res(null);
      },
      { maximumAge: 60_000, timeout: 8000, enableHighAccuracy: true },
    );
  });
}

/**
 * Why the last ask found no spot: the browser refused ("off") or the reader is outside the city.
 * locateMe() resolves null for both, and the two need different words.
 */
export const whyNoSpot = (): "off" | "outside" => (state.status === "outside" ? "outside" : "off");

/** Forget the reader's spot (the map's dot goes too). */
export function forgetMe() {
  set({ at: null, status: "idle" });
}

export function useMe(): MeState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
    () => state,
  );
}

/** The button's words for each state: short, so it fits the map's corner on a phone. */
export function meLabel(s: MeStatus): string {
  return s === "asking"
    ? m.app_me_locating()
    : s === "off"
      ? m.app_me_off()
      : s === "outside"
        ? m.app_me_outside()
        : m.app_me_near();
}
