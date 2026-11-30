// The events beacon (C12) as the server checks it: anything this app doesn't send is refused.
import { ASK_MAX_CHARS, EVENT_KINDS, EVENTS_PER_BEACON, LOCAL_PATHS, type BeaconEvent, type EventBeacon } from "@bludhaven/schema";

const ROUTE = /^(\/|\/[a-z]+|\/[a-z]\/:id|other)$/;
const DETAIL = /^[a-z0-9:_./-]{1,48}$/i;
const QID = /^[a-f0-9]{16}$/;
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
  return true;
}

/** The beacon, or undefined when it is not one this app sends. */
export function parseEvents(x: unknown): EventBeacon | undefined {
  const b = x as Partial<EventBeacon> | null;
  if (!b || typeof b.p !== "string" || !ROUTE.test(b.p) || (b.d !== "desktop" && b.d !== "phone") || !Array.isArray(b.e) || !b.e.length || b.e.length > EVENTS_PER_BEACON) return undefined;
  return b.e.every(eventOk) ? (b as EventBeacon) : undefined;
}
