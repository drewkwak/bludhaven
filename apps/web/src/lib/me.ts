// Where the phone is, for the "you are here" dot on the map: watched once someone asks for their
// location (Near me, Use my location), while the page is showing, and stopped when it's hidden.
// The position stays in this tab: never sent anywhere, never logged or stored, except a flag in
// this tab's session storage that the dot was on, so a page load that the button started keeps it.
import { useSyncExternalStore } from "react";

export interface Me {
  lon: number;
  lat: number;
  /** Metres, 95% or so, as the phone reports it. */
  acc: number;
}

const FLAG = "bh-me";
let me: Me | null = null;
let watch: number | null = null;
let on = false;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

function start() {
  if (watch !== null || typeof navigator === "undefined" || !navigator.geolocation) return;
  watch = navigator.geolocation.watchPosition(
    (p) => {
      me = { lon: p.coords.longitude, lat: p.coords.latitude, acc: p.coords.accuracy };
      tell();
    },
    () => stopLocating(),
    { enableHighAccuracy: true, maximumAge: 10_000 },
  );
}
function pause() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
}

/** Turn the dot on (after the person asked for their location) and keep it current. */
export function startLocating(first?: Me) {
  if (first) {
    me = first;
    tell();
  }
  if (on) return;
  on = true;
  try {
    sessionStorage.setItem(FLAG, "1");
  } catch {
    /* storage off: the dot stays for this page only */
  }
  if (!document.hidden) start();
  document.addEventListener("visibilitychange", onVis);
}

export function stopLocating() {
  on = false;
  pause();
  me = null;
  try {
    sessionStorage.removeItem(FLAG);
  } catch {
    /* storage off */
  }
  document.removeEventListener("visibilitychange", onVis);
  tell();
}

const onVis = () => (document.hidden ? pause() : start());

/** On a page load: back on if this tab had it on (the browser already allowed it, so no prompt). */
export function resumeLocating() {
  try {
    if (sessionStorage.getItem(FLAG)) startLocating();
  } catch {
    /* storage off */
  }
}

export function useMe(): Me | null {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => me,
    () => null,
  );
}
