// Product events and typed questions the browser answered itself (C12, ADR 0017). A queue in
// memory, sent as one sendBeacon when the page is hidden (or when it fills), so tracking never
// costs a request while someone is using the page. No cookies, no ids: the server adds only a
// daily hash of Ask's own session, when there is one.
import { EVENTS_PER_BEACON, type BeaconEvent, type EventKind, type LocalPath } from "@bludhaven/schema";
import { resolvedOk, resolvedText } from "./shape";
import { routeShape } from "../perf/shape";
import { detailOf } from "./shape";

const queue: BeaconEvent[] = [];
let listening = false;

function flush() {
  if (!queue.length || typeof navigator === "undefined" || !("sendBeacon" in navigator)) return;
  const e = queue.splice(0, EVENTS_PER_BEACON);
  const phone = matchMedia("(max-width: 899.98px)").matches;
  navigator.sendBeacon("/api/v1/events", JSON.stringify({ p: routeShape(location.pathname), d: phone ? "phone" : "desktop", e }));
  if (queue.length) flush();
}

function push(ev: BeaconEvent) {
  if (typeof window === "undefined") return;
  if (!listening) {
    listening = true;
    addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
    addEventListener("pagehide", flush);
  }
  queue.push(ev);
  if (queue.length >= EVENTS_PER_BEACON) flush();
}

/** A key click: kind, an optional short detail, and the answer's qid when it is about an answer. */
export function track(k: EventKind, x?: string, qid?: string) {
  push({ k, ...(x ? { x: detailOf(x) } : {}), ...(qid ? { qid } : {}) });
}

/** A page view, by the route's shape (/t/:id), never the place. */
export const trackView = (path: string) => track("view", routeShape(path));

/** A visit to a place, by its neighborhood (NTA) only, for counts by neighborhood (ADR 0030). */
export const trackArea = (nta: string) => { if (NTA.test(nta)) track("area", `nta:${nta}`); };
const NTA = /^[A-Z]{2}\d{2,4}$/;

/**
 * A typed question the command line answered without Ask. The server redacts it before storing.
 * r: what it turned into, "kind:name" (ADR 0035); left off when it isn't one the server keeps.
 */
export function trackQuestion(path: LocalPath, q: string, place?: string, r?: string) {
  const text = q.trim().slice(0, 300);
  // A neighborhood made of several ("nta:QN0101+QN0102") is kept as its first; anything else the
  // server's check refuses is left off, so the question still counts (QA-154).
  const one = place?.split("+")[0];
  const res = r ? resolvedText(r) : undefined;
  if (text) push({ k: "question", path, q: path === "address" ? "[address]" : text, ...(one && /^(tract|nta|zip|borough):[A-Za-z0-9]{1,12}$/.test(one) ? { place: one } : {}), ...(res && resolvedOk(res) ? { r: res } : {}) });
}
