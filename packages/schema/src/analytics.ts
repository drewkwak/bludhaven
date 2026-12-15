// C12: first-party analytics (ADR 0017). Two Workers Analytics Engine datasets, written by the app
// Worker and read back by scripts/analytics: the question log (one row per question, typed or
// asked) and product events (page views and a few key clicks). The column order below IS the
// storage layout: Analytics Engine names columns blob1…blob20 and double1…double20, so a new column
// is appended, never inserted. Nothing here names a person; see ADR 0017 for what is kept and for
// how long. Free of Effect: the browser imports the beacon types.

/** What became of a question. capped: a cap or the empty pool kept the models from running. */
export const QUESTION_OUTCOMES = ["answered", "refused", "unanswered", "capped", "error"] as const;
export type QuestionOutcome = (typeof QUESTION_OUTCOMES)[number];

/**
 * Where it was answered. The first five are AskAnswer's routes; the rest never reach Ask, because
 * the command line read them in the browser: parse (a question the local parser understood),
 * compare ("Astoria vs LIC"), steps (a stacked question) and address (a geocoded address).
 */
export const QUESTION_ROUTES = ["decision", "model", "cache", "fallback", "local", "parse", "compare", "steps", "address"] as const;
export type QuestionRoute = (typeof QUESTION_ROUTES)[number];

/** The question log's blobs, in storage order (blob1 is "text"). */
export const QUESTION_BLOBS = [
  /** Redacted, then normalized (lowercase words) so the same question groups: the GROUP BY key. */
  "text",
  "outcome",
  "route",
  /** Why it was refused or not answered: a Refusal, or month, day, session, empty, no_match, down, off. */
  "reason",
  /** The intent template it matched, when the template set names one (empty until then). */
  "template",
  /** The grammar call, without the place: "op=rank;m=rent;lens=change;layers=rent". */
  "grammar",
  /** The place at tract grain or coarser (tract:…, nta:…, zip:…, borough:…), never finer. */
  "place",
  /** Models that ran, short names, in order: "clef-flash>muse-ember". */
  "models",
  /** A hash of the visitor's Ask session that changes every UTC day, so no one is followed across days. */
  "session",
  /** The random id the answer carries (AskAnswer.how.qid), joining follow-up and drill events. */
  "qid",
  "via",
  /** "1" for a deep analysis. */
  "deep",
  /** Ask's logic version and the catalog version, so a change in behavior can be dated. */
  "version",
  /** Redacted, as typed (case kept), for reading in the report. */
  "display",
] as const;
export type QuestionBlob = (typeof QUESTION_BLOBS)[number];

/** The question log's doubles, in storage order. cost in US dollars; units drawn from the pool. */
export const QUESTION_DOUBLES = ["ms", "cost", "units", "followups"] as const;
export type QuestionDouble = (typeof QUESTION_DOUBLES)[number];

/** Product events. view is a page view; the rest are clicks worth counting. */
export const EVENT_KINDS = [
  "view",
  /** An answer's follow-up chip (detail: ask or view). */
  "followup",
  /** A named row in an answer (a tract, a neighborhood) opened from the answer. */
  "drill",
  /** A building page opened from a searched address. */
  "building",
  /** "How we got this" opened on an answer. */
  "how",
  /** A deep analysis started. */
  "deep",
  /** Worth knowing (ADR 0018): a standout shown or opened (detail: "shown:<measure>" or "open:<measure>"), never the place. */
  "worth",
  /** A place page or building page seen, by its neighborhood only (detail: "nta:BK0302"), with no session (ADR 0030). */
  "area",
  /** Where a visit came from, once per page load: "ig" for the pier.nyc/ig link, or "site:<host>" for another site's link (host only, never the page). */
  "from",
  /**
   * How a story page was read, sent once when the reader leaves it: "<path>:<seconds>:<depth>", the
   * story's path, whole seconds the page was in view (at most 1800) and the farthest point scrolled
   * as a percent of the page, in steps of 10 (/s/a-grade-restaurants:42:70). qid: the visit id.
   */
  "read",
  /**
   * The one-time offer to read the site in the browser's language: "shown:<lang>" when it appears,
   * "yes:<lang>" when the reader switches, "no:<lang>" when they close it (lang: an EVENT_LANGS value).
   */
  "langoffer",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** The site's languages, as the first part of a page's address names them (none is English). */
export const EVENT_LANGS = ["en", "es", "zh-hans", "zh-hant"] as const;
export type EventLang = (typeof EVENT_LANGS)[number];

/**
 * Product events' blobs, in storage order. lang: the site language of the page that sent the
 * beacon (EVENT_LANGS); empty on rows written before it was kept.
 */
export const EVENT_BLOBS = ["kind", "route", "device", "detail", "qid", "session", "lang"] as const;
export type EventBlob = (typeof EVENT_BLOBS)[number];

/** Where a typed question went without reaching Ask (see QUESTION_ROUTES). */
export const LOCAL_PATHS = ["parse", "compare", "steps", "address"] as const;
export type LocalPath = (typeof LOCAL_PATHS)[number];

export type BeaconEvent =
  | { k: EventKind; x?: string; qid?: string }
  /** A typed question the browser answered itself. The server redacts it before it is stored. */
  | { k: "question"; path: LocalPath; q: string; place?: string };

/** POST /api/v1/events: one beacon per page, sent when it is hidden. */
export interface EventBeacon {
  /** The route's shape (/t/:id), never the place itself. */
  p: string;
  d: "desktop" | "phone";
  /** The page's site language; left out, the server stores "en". */
  l?: EventLang;
  e: BeaconEvent[];
}

/** At most this many events in one beacon; the browser sends early when it reaches it. */
export const EVENTS_PER_BEACON = 40;

/** Analytics Engine's column for a named field: blobOf("question", "reason") is "blob4". */
export function blobOf(set: "question" | "event", name: QuestionBlob | EventBlob): string {
  const i = (set === "question" ? (QUESTION_BLOBS as readonly string[]) : (EVENT_BLOBS as readonly string[])).indexOf(name);
  if (i < 0) throw new Error(`no ${set} column ${name}`);
  return `blob${i + 1}`;
}

export function doubleOf(name: QuestionDouble): string {
  return `double${QUESTION_DOUBLES.indexOf(name) + 1}`;
}
