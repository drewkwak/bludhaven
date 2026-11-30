// DOT's camera list for the lazy camera views (cards, panels), kept out of the map's first view.
import { LIVE_PATH, type TrafficCamsFile } from "../../lib/traffic";

let pending: Promise<TrafficCamsFile | undefined> | undefined;
/** DOT's list through this site, asked for once per page load; undefined when DOT didn't answer. */
export function loadTrafficCams(): Promise<TrafficCamsFile | undefined> {
  pending ??= fetch(LIVE_PATH)
    .then((r) => (r.ok ? (r.json() as Promise<TrafficCamsFile>) : undefined))
    .catch(() => undefined)
    .then((f) => {
      if (!f) pending = undefined;
      return f;
    });
  return pending;
}
