// The app's handle on product events: each call loads the tracker (features/analytics/track) in
// its own chunk the first time, so tracking adds nothing to a route's first view (ADR 0017).
import type { EventKind, LocalPath } from "@bludhaven/schema";

const load = () => import("./track");
const later = (f: (m: Awaited<ReturnType<typeof load>>) => void) => { if (typeof window !== "undefined") void load().then(f).catch(() => {}); };

export const track = (k: EventKind, x?: string, qid?: string) => later((m) => m.track(k, x, qid));
export const trackView = (path: string) => later((m) => m.trackView(path));
/** Where the visit came from (the pier.nyc/ig link or another site's host), once per page load. */
export const trackFrom = () => later((m) => m.trackFrom());
export const trackQuestion = (path: LocalPath, q: string, place?: string) => later((m) => m.trackQuestion(path, q, place));
/** A visit to a place, counted by its neighborhood only (ADR 0030): "BK0302", never finer. */
export const trackArea = (nta: string) => later((m) => m.trackArea(nta));
