// The question log and product events (C12, ADR 0017), written to Workers Analytics Engine.
// Without the bindings (local work, forks) every write is dropped, like real-user vitals.
import { env } from "cloudflare:workers";
import {
  EVENT_BLOBS, EVENTS_PER_BEACON, QUESTION_BLOBS, QUESTION_DOUBLES,
  type AskAnswer, type AskVia, type EventBlob, type QuestionBlob, type QuestionDouble, type QuestionOutcome, type QuestionRoute,
} from "@bludhaven/schema";
import { coarsePlace, normalizeQuestion, redact, stripHouseNumbers } from "./redact";
import { kindOf, parseEvents, resolvedOk } from "./shape";

interface LogEnv {
  QUESTIONS?: AnalyticsEngineDataset;
  EVENTS?: AnalyticsEngineDataset;
  /** Optional: mixed into the daily session hash, so the hash can't be recomputed from a cookie alone. */
  ANALYTICS_SALT?: string;
}
const e = () => env as unknown as LogEnv;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** A hash of the Ask session that changes every UTC day (ADR 0017): groups a day, follows no one. */
export async function sessionHash(sid: string | undefined, now = new Date()): Promise<string> {
  if (!sid) return "";
  const day = now.toISOString().slice(0, 10);
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${sid}|${day}|${e().ANALYTICS_SALT ?? ""}`))).slice(0, 12);
}

/**
 * A visitor for a typed search with no Ask session (ADR 0035): the connection's IP address and
 * browser, hashed with the UTC date and the secret salt. Neither is stored, the hash changes every
 * day, and without the salt there is no hash (the row then counts toward no visitor threshold).
 */
export async function visitorHash(req: Request, now = new Date()): Promise<string> {
  const salt = e().ANALYTICS_SALT;
  const ip = req.headers.get("cf-connecting-ip");
  if (!salt || !ip) return "";
  const day = now.toISOString().slice(0, 10);
  return `v${hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${req.headers.get("user-agent") ?? ""}|${day}|${salt}`))).slice(0, 11)}`;
}

/** What a search turned into, as stored: a search that found nothing keeps its words redacted, without house numbers. */
export function resolvedOf(r: string | undefined): string {
  if (!r || !resolvedOk(r)) return "";
  const i = r.indexOf(":");
  if (r.slice(0, i) !== "none") return r;
  const words = normalizeQuestion(redact(stripHouseNumbers(r.slice(i + 1))));
  return `none:${words}`.slice(0, 80);
}

/** The Ask session id from the request's cookie, if it has one (never set here). */
export const sidOf = (req: Request) => /(?:^|;\s*)bh_s=([a-f0-9-]{36})/.exec(req.headers.get("cookie") ?? "")?.[1];

/** A random id for a question's row (AskAnswer.how.qid); unrelated to the visitor. */
export const newQid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

const GRAMMAR_KEYS = ["op", "e", "m", "t", "norm", "layers", "lens", "rank", "cat", "level", "dollars", "steps", "year", "from"];

/** The grammar call from an answer's serialized search, without the place. */
export function grammarOf(search: Record<string, string | number> | undefined): string {
  if (!search) return "";
  const out: string[] = [];
  for (const k of GRAMMAR_KEYS) {
    const v = search[k];
    if (v === undefined || v === "") continue;
    // Steps name sets, measures and datasets, never a place ("s.nycha~m.rent.around.0").
    out.push(`${k}=${String(v).slice(0, 80)}`);
  }
  return out.join(";").slice(0, 400);
}

/** The answer's place at tract grain or coarser: the focus, else the first selection. */
export function placeOf(search: Record<string, string | number> | undefined): string {
  if (!search) return "";
  const f = coarsePlace(search.focus ? String(search.focus) : undefined);
  if (f) return f;
  return coarsePlace(String(search.sel ?? "").split(",")[0]);
}

const SHORT: Record<string, string> = { "@cf/cloudflare/clef-flash": "clef-flash", "meta/muse-ember-1.0": "muse-ember" };
const modelsOf = (ms: string[]) => ms.map((m) => SHORT[m] ?? m.split("/").pop()!).join(">").slice(0, 120);

export interface QuestionRow {
  q: string;
  outcome: QuestionOutcome;
  route: QuestionRoute;
  reason?: string;
  template?: string;
  grammar?: string;
  place?: string;
  models?: string[];
  session?: string;
  qid?: string;
  via?: AskVia | "";
  deep?: boolean;
  version?: string;
  ms?: number;
  cost?: number;
  units?: number;
  followups?: number;
  /** What a typed search turned into, "kind:name" (ADR 0035). */
  resolved?: string;
}

/** The row as Analytics Engine stores it: blobs and doubles in C12 order. Redacts here. */
export function questionPoint(r: QuestionRow): AnalyticsEngineDataPoint {
  const display = stripHouseNumbers(redact(r.q));
  const vals: Record<QuestionBlob, string> = {
    text: normalizeQuestion(display), outcome: r.outcome, route: r.route, reason: r.reason ?? "", template: r.template ?? "", grammar: r.grammar ?? "",
    place: coarsePlace(r.place), models: modelsOf(r.models ?? []), session: r.session ?? "", qid: r.qid ?? "", via: r.via ?? "", deep: r.deep ? "1" : "",
    version: r.version ?? "", display, resolved: resolvedOf(r.resolved),
  };
  const nums: Record<QuestionDouble, number> = { ms: r.ms ?? 0, cost: r.cost ?? 0, units: r.units ?? 0, followups: r.followups ?? 0 };
  return { indexes: [r.outcome], blobs: QUESTION_BLOBS.map((k) => vals[k]), doubles: QUESTION_DOUBLES.map((k) => nums[k]) };
}

export function logQuestion(r: QuestionRow) {
  try { e().QUESTIONS?.writeDataPoint(questionPoint(r)); } catch (err) { console.error("question log failed", String(err)); }
}

/** What became of an Ask answer, for the log. why: the reason a fallback answered instead. */
export function outcomeOf(a: AskAnswer, why?: string): { outcome: QuestionOutcome; reason: string } {
  if (a.refusal) return { outcome: "refused", reason: a.refusal };
  if (why && ["empty", "month", "day", "session", "ip"].includes(why)) return { outcome: "capped", reason: why };
  if (why === "down" || why === "off") return { outcome: "error", reason: why };
  if (a.report || Object.keys(a.search).length) return { outcome: "answered", reason: "" };
  return { outcome: "unanswered", reason: why ?? "no_match" };
}

/** POST /api/v1/events: page views and key clicks; typed questions the browser answered go to the log. */
export async function eventsResponse(req: Request): Promise<Response> {
  const text = await req.text();
  if (text.length > 16_384) return new Response(null, { status: 413 });
  let beacon;
  let raw: unknown;
  try { raw = JSON.parse(text); beacon = parseEvents(raw); } catch { beacon = undefined; }
  if (!beacon) {
    // The shape of what was refused, never its values: which kinds, and whether the envelope was ours.
    const r = raw as { p?: unknown; d?: unknown; e?: { k?: unknown }[] } | undefined;
    const kinds = Array.isArray(r?.e) ? r.e.slice(0, EVENTS_PER_BEACON).map(kindOf).join(",") : "none";
    console.warn("events: refused", { route: typeof r?.p === "string" && /^(\/|\/[a-z]{1,12}|\/[a-z]\/:id|other)$/.test(r.p) ? r.p : "?", device: r?.d === "phone" || r?.d === "desktop" ? r.d : "?", kinds });
    return new Response(null, { status: 400 });
  }
  // Counts only, never the values: a sign in the logs that the browser sent something the check refuses.
  if (beacon.dropped.length) console.warn("events: dropped", beacon.dropped.join(","), "kept", beacon.e.length);
  const session = await sessionHash(sidOf(req));
  // Typed searches without an Ask session count visitors by the daily hash; clicks keep only Ask's.
  const visitor = session || (beacon.e.some((x) => x.k === "question") ? await visitorHash(req) : "");
  const ds = e().EVENTS;
  for (const ev of beacon.e) {
    if (ev.k === "question") {
      // An address search keeps only its tract (ADR 0017); its words are never stored.
      const q = ev.path === "address" ? "[address]" : ev.q;
      const none = ev.r?.startsWith("none:");
      logQuestion({ q, outcome: none ? "unanswered" : "answered", reason: none ? "no_match" : "", route: ev.path, place: ev.place, session: visitor, via: "typed", resolved: ev.r });
      continue;
    }
    // An area visit is a bare count by neighborhood: no session hash, so it joins nothing (ADR 0030).
    const vals: Record<EventBlob, string> = { kind: ev.k, route: beacon.p, device: beacon.d, detail: ev.x ?? "", qid: ev.qid ?? "", session: ev.k === "area" ? "" : session };
    try { ds?.writeDataPoint({ indexes: [ev.k], blobs: EVENT_BLOBS.map((k) => vals[k]), doubles: [1] }); } catch { /* dropped */ }
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
