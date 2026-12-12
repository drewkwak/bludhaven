// Product events & client-answered questions beacon (C12, ADR 0017). No cookies; tab-local visit id.
import { EVENTS_PER_BEACON, type BeaconEvent, type EventKind, type LocalPath } from "@bludhaven/schema";
import { routeShape } from "../perf/shape";
import { detailOf } from "./shape";
import { sourceOf, withoutMarker } from "./from";

const queue: BeaconEvent[] = [];
let listening = false;
let visit: string | undefined;
let fromSent = false;

export const VISIT_KEY = "bh_v";
const BIZ = /^(?:\/es)?\/biz\/(\d{5,10}|BA-\d{1,9}-\d{4})\/?$/;
const NTA = /^[A-Z]{2}\d{2,4}$/;
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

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

export const track = (k: EventKind, x?: string, qid?: string) => push({ k, ...(x ? { x: detailOf(x) } : {}), ...(qid ? { qid } : {}) });

export function visitId(): string {
  if (visit) return visit;
  let id: string | null = null;
  const fresh = sourceOf(location.search, typeof document === "undefined" ? "" : document.referrer, location.hostname) !== undefined;
  try {
    id = fresh ? null : sessionStorage.getItem(VISIT_KEY);
    if (!id || !/^[a-f0-9]{16}$/.test(id)) id = randomId();
    sessionStorage.setItem(VISIT_KEY, id);
  } catch { id ??= randomId(); }
  return (visit = id);
}

export const viewDetail = (path: string): string => {
  const id = BIZ.exec(path)?.[1];
  return id ? `/biz/${id}` : routeShape(path);
};

export const trackView = (path: string) => track("view", viewDetail(path), visitId());

export function trackFrom() {
  if (fromSent || typeof window === "undefined") return;
  fromSent = true;
  const src = sourceOf(location.search, document.referrer, location.hostname);
  if (src) { track("from", src, visitId()); setTimeout(flush, 3000); }
  const clean = withoutMarker(location.href);
  if (clean) history.replaceState(history.state, "", clean);
}

export const trackArea = (nta: string) => { if (NTA.test(nta)) track("area", `nta:${nta}`); };

export function trackQuestion(path: LocalPath, q: string, place?: string) {
  const text = q.trim().slice(0, 300);
  const one = place?.split("+")[0];
  if (text) push({ k: "question", path, q: path === "address" ? "[address]" : text, ...(one && /^(tract|nta|zip|borough):[A-Za-z0-9]{1,12}$/.test(one) ? { place: one } : {}) });
}
