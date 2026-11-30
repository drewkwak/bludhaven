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
  /**
   * A hash that changes every UTC day, so no one is followed across days: of the visitor's Ask session,
   * or for a typed search without one, of the connection with a secret salt (ADR 0035). Counts visitors.
   */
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
  /**
   * What a typed search turned into, as "kind:name" (ADR 0035): a neighborhood, ZIP or borough by its
   * public name, a building by the neighborhood it is in (never the building), a landmark, a kind of
   * business or a business by its public name, a study, a measure, or "none" when nothing matched.
   */
  "resolved",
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
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Product events' blobs, in storage order. */
export const EVENT_BLOBS = ["kind", "route", "device", "detail", "qid", "session"] as const;
export type EventBlob = (typeof EVENT_BLOBS)[number];

/** Where a typed question went without reaching Ask (see QUESTION_ROUTES). */
export const LOCAL_PATHS = ["parse", "compare", "steps", "address"] as const;
export type LocalPath = (typeof LOCAL_PATHS)[number];

/**
 * What a typed search turned into (ADR 0035). hood, zip and borough name the place; building names
 * the neighborhood the building is in, never the building or its address; landmark a public building
 * known by its name; biz a business by its public name; kind a kind of business; study a published
 * study; topic a measure; corner a street corner by its borough; none a search that found nothing.
 */
export const RESOLVED_KINDS = ["hood", "zip", "borough", "building", "landmark", "biz", "kind", "study", "topic", "corner", "parking", "people", "compare", "none"] as const;
export type ResolvedKind = (typeof RESOLVED_KINDS)[number];
/** At most this long, the name included. */
export const RESOLVED_MAX = 80;

export type BeaconEvent =
  | { k: EventKind; x?: string; qid?: string }
  /** A typed question the browser answered itself. The server redacts it before it is stored. */
  | { k: "question"; path: LocalPath; q: string; place?: string;
      /** What it turned into, "kind:name" (RESOLVED_KINDS, ADR 0035). */
      r?: string };

/** POST /api/v1/events: one beacon per page, sent when it is hidden. */
export interface EventBeacon {
  /** The route's shape (/t/:id), never the place itself. */
  p: string;
  d: "desktop" | "phone";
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
