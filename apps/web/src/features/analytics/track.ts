// Product events and typed questions the browser answered itself (C12, ADR 0017). A queue in
// memory, sent as one sendBeacon when the page is hidden (or when it fills), plus once a few seconds
// after a visit starts. No cookies. Page views and the visit carry a random visit id kept in this tab
// only (sessionStorage): a new one for each visit from outside the site, gone when the tab closes,
// so a visit's pages can be read in order and nothing ties one visit to the next. The server adds
// only a daily hash of Ask's own session, when there is one.
import { EVENTS_PER_BEACON, type BeaconEvent, type EventKind, type LocalPath } from "@bludhaven/schema";
import { routeShape } from "../perf/shape";
import { detailOf, langOf } from "./shape";
import { sourceOf, withoutMarker } from "./from";

const queue: BeaconEvent[] = [];
let listening = false;

function flush() {
  if (!queue.length || typeof navigator === "undefined" || !("sendBeacon" in navigator)) return;
  const e = queue.splice(0, EVENTS_PER_BEACON);
  const phone = matchMedia("(max-width: 899.98px)").matches;
  navigator.sendBeacon("/api/v1/events", JSON.stringify({ p: routeShape(location.pathname), d: phone ? "phone" : "desktop", l: langOf(location.pathname), e }));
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

/** The tab's key for its visit id (stories read the same key: stories/beacon.ts). */
export const VISIT_KEY = "bh_v";
let visit: string | undefined;

/** A fresh random id in the shape the server accepts for a qid: 16 hex characters. */
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * This page load's visit id: a new one when the load starts a visit (it came from outside the site,
 * the same test as the "from" event), else the tab's current one. Decided once per load.
 */
export function visitId(): string {
  if (visit) return visit;
  let id: string | null = null;
  const referrer = typeof document === "undefined" ? "" : document.referrer;
  const fresh = sourceOf(location.search, referrer, location.hostname) !== undefined;
  try {
    id = fresh ? null : sessionStorage.getItem(VISIT_KEY);
    if (!id || !/^[a-f0-9]{16}$/.test(id)) id = randomId();
    sessionStorage.setItem(VISIT_KEY, id);
  } catch {
    id ??= randomId();
  }
  visit = id;
  return id;
}

/** A business page's own address (/biz/<id>, other languages folded), or undefined for any other page. */
const BIZ = /^(?:\/(?:es|zh-hans|zh-hant))?\/biz\/(\d{5,10}|BA-\d{1,9}-\d{4})\/?$/;

/**
 * What a page view names: a business by its public agency id (a business is a public record, never a
 * home), else the route's shape (/t/:id), never the place.
 */
export function viewDetail(path: string): string {
  const id = BIZ.exec(path)?.[1];
  return id ? `/biz/${id}` : routeShape(path);
}

/** A page view, with the visit's id. */
export const trackView = (path: string) => track("view", viewDetail(path), visitId());

/** Where this visit came from, once per page load: the short link or the referring site's host. */
let fromSent = false;
export function trackFrom() {
  if (fromSent || typeof window === "undefined") return;
  fromSent = true;
  const src = sourceOf(location.search, document.referrer, location.hostname);
  if (src) track("from", src, visitId());
  // The first page view and the visit go out a few seconds after load instead of when the page is
  // hidden, so the owner's "last 30 minutes" counts people while they are still here.
  if (src) setTimeout(flush, 3000);
  const clean = withoutMarker(location.href);
  if (clean) history.replaceState(history.state, "", clean);
}

/** A visit to a place, by its neighborhood (NTA) only, for counts by neighborhood (ADR 0030). */
export const trackArea = (nta: string) => { if (NTA.test(nta)) track("area", `nta:${nta}`); };
const NTA = /^[A-Z]{2}\d{2,4}$/;

/** A typed question the command line answered without Ask. The server redacts it before storing. */
export function trackQuestion(path: LocalPath, q: string, place?: string) {
  const text = q.trim().slice(0, 300);
  // A neighborhood made of several ("nta:QN0101+QN0102") is kept as its first; anything else the
  // server's check refuses is left off, so the question still counts (QA-154).
  const one = place?.split("+")[0];
  if (text) push({ k: "question", path, q: path === "address" ? "[address]" : text, ...(one && /^(tract|nta|zip|borough):[A-Za-z0-9]{1,12}$/.test(one) ? { place: one } : {}) });
}
