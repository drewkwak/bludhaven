// The events beacon (C12) as the server checks it: anything this app doesn't send is refused.
import { ASK_MAX_CHARS, EVENT_KINDS, EVENT_LANGS, EVENTS_PER_BEACON, LOCAL_PATHS, type BeaconEvent, type EventBeacon, type EventLang } from "@bludhaven/schema";

/** The site language a page's address names: its first part (/es, /zh-hans, /zh-hant), else English. */
export function langOf(path: string): EventLang {
  const m = /^\/(es|zh-hans|zh-hant)(?=\/|$)/.exec(path)?.[1];
  return isLang(m) ? m : "en";
}
const isLang = (x: unknown): x is EventLang => typeof x === "string" && (EVENT_LANGS as readonly string[]).includes(x);

const ROUTE = /^(\/|\/[a-z]+|\/[a-z]\/:id|other)$/;
const DETAIL = /^[a-z0-9:_./-]{1,48}$/i;
const QID = /^[a-f0-9]{16}$/;
/** The language offer's answer and the language it offered (C12 "langoffer"). */
export const OFFER = /^(shown|yes|no):(es|zh-hans|zh-hant)$/;
/** An area visit names a neighborhood, nothing finer (ADR 0030). */
export const AREA = /^nta:[A-Z]{2}\d{2,4}$/;
const PLACE = /^(tract|nta|zip|borough|cd):[A-Za-z0-9]{1,12}$/;

function eventOk(x: unknown): x is BeaconEvent {
  const ev = x as Record<string, unknown> | null;
  if (!ev || typeof ev.k !== "string") return false;
  if (ev.k === "question")
    return (LOCAL_PATHS as readonly string[]).includes(ev.path as string) && typeof ev.q === "string" && ev.q.length > 0 && ev.q.length <= ASK_MAX_CHARS
      && (ev.place === undefined || (typeof ev.place === "string" && PLACE.test(ev.place)));
  if (!(EVENT_KINDS as readonly string[]).includes(ev.k)) return false;
  if (ev.x !== undefined && (typeof ev.x !== "string" || !DETAIL.test(ev.x))) return false;
  if (ev.qid !== undefined && (typeof ev.qid !== "string" || !QID.test(ev.qid))) return false;
  if (ev.k === "area" && (typeof ev.x !== "string" || !AREA.test(ev.x) || ev.qid !== undefined)) return false;
  if (ev.k === "langoffer" && (typeof ev.x !== "string" || !OFFER.test(ev.x))) return false;
  return true;
}

/**
 * The beacon with only the events this app sends, or undefined when the envelope isn't one of ours
 * or none of its events is. One odd event (a detail with a character the check refuses) drops that
 * event, not the page view and the rest of the page's beacon with it (QA-154).
 */
export function parseEvents(x: unknown): (EventBeacon & { dropped: string[] }) | undefined {
  const b = x as Partial<EventBeacon> | null;
  if (!b || typeof b.p !== "string" || !ROUTE.test(b.p) || (b.d !== "desktop" && b.d !== "phone") || !Array.isArray(b.e) || !b.e.length || b.e.length > EVENTS_PER_BEACON) return undefined;
  // A language this site doesn't have is left off (stored as English), never a reason to drop the beacon.
  const l = isLang(b.l) ? b.l : undefined;
  const e = b.e.filter(eventOk);
  const dropped = b.e.filter((x) => !eventOk(x)).map(kindOf);
  return e.length ? { p: b.p, d: b.d, ...(l ? { l } : {}), e, dropped } : undefined;
}

/** An event's kind for a log line: a known kind, or "?" (never what the browser sent). */
export const kindOf = (x: unknown) => {
  const k = (x as { k?: unknown } | null)?.k;
  return typeof k === "string" && ((EVENT_KINDS as readonly string[]).includes(k) || k === "question") ? k : "?";
};

/** A click's detail in the characters the server keeps: anything else becomes "_", at most 48. */
export const detailOf = (x: string) => x.replace(/[^a-z0-9:_./-]/gi, "_").slice(0, 48);
