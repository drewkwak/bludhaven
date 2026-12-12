// Question log and product events (C12, ADR 0017), written to Workers Analytics Engine.
import { env } from "cloudflare:workers";
import {
  EVENT_BLOBS, EVENTS_PER_BEACON, QUESTION_BLOBS, QUESTION_DOUBLES,
  type AskAnswer, type AskVia, type EventBlob, type QuestionBlob, type QuestionDouble, type QuestionOutcome, type QuestionRoute,
} from "@bludhaven/schema";
import { coarsePlace, normalizeQuestion, redact } from "./redact";
import { kindOf, parseEvents } from "./shape";
import { sha256 } from "../../lib/hash";

interface LogEnv { QUESTIONS?: AnalyticsEngineDataset; EVENTS?: AnalyticsEngineDataset; ANALYTICS_SALT?: string; }
const e = () => env as unknown as LogEnv;

export async function sessionHash(sid: string | undefined, now = new Date()): Promise<string> {
  if (!sid) return "";
  return (await sha256(`${sid}|${now.toISOString().slice(0, 10)}|${e().ANALYTICS_SALT ?? ""}`)).slice(0, 12);
}

export const sidOf = (req: Request) => /(?:^|;\s*)bh_s=([a-f0-9-]{36})/.exec(req.headers.get("cookie") ?? "")?.[1];
export const newQid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

const GRAMMAR_KEYS = ["op", "e", "m", "t", "norm", "layers", "lens", "rank", "cat", "level", "dollars", "steps", "year", "from"];
export function grammarOf(search: Record<string, string | number> | undefined): string {
  if (!search) return "";
  return GRAMMAR_KEYS.flatMap((k) => search[k] === undefined || search[k] === "" ? [] : [`${k}=${String(search[k]).slice(0, 80)}`]).join(";").slice(0, 400);
}

export function placeOf(search: Record<string, string | number> | undefined): string {
  if (!search) return "";
  return coarsePlace(search.focus ? String(search.focus) : undefined) || coarsePlace(String(search.sel ?? "").split(",")[0]);
}

const SHORT: Record<string, string> = { "@cf/cloudflare/clef-flash": "clef-flash", "meta/muse-ember-1.0": "muse-ember" };
const modelsOf = (ms: string[]) => ms.map((m) => SHORT[m] ?? m.split("/").pop()!).join(">").slice(0, 120);

export interface QuestionRow {
  q: string; outcome: QuestionOutcome; route: QuestionRoute; reason?: string; template?: string; grammar?: string;
  place?: string; models?: string[]; session?: string; qid?: string; via?: AskVia | ""; deep?: boolean;
  version?: string; ms?: number; cost?: number; units?: number; followups?: number;
}

export function questionPoint(r: QuestionRow): AnalyticsEngineDataPoint {
  const display = redact(r.q);
  const vals: Record<QuestionBlob, string> = {
    text: normalizeQuestion(display), outcome: r.outcome, route: r.route, reason: r.reason ?? "", template: r.template ?? "", grammar: r.grammar ?? "",
    place: coarsePlace(r.place), models: modelsOf(r.models ?? []), session: r.session ?? "", qid: r.qid ?? "", via: r.via ?? "", deep: r.deep ? "1" : "",
    version: r.version ?? "", display,
  };
  const nums: Record<QuestionDouble, number> = { ms: r.ms ?? 0, cost: r.cost ?? 0, units: r.units ?? 0, followups: r.followups ?? 0 };
  return { indexes: [r.outcome], blobs: QUESTION_BLOBS.map((k) => vals[k]), doubles: QUESTION_DOUBLES.map((k) => nums[k]) };
}

export function logQuestion(r: QuestionRow) {
  try { e().QUESTIONS?.writeDataPoint(questionPoint(r)); } catch (err) { console.error("question log failed", String(err)); }
}

export function outcomeOf(a: AskAnswer, why?: string): { outcome: QuestionOutcome; reason: string } {
  if (a.refusal) return { outcome: "refused", reason: a.refusal };
  if (why && ["empty", "month", "day", "session", "ip"].includes(why)) return { outcome: "capped", reason: why };
  if (why === "down" || why === "off") return { outcome: "error", reason: why };
  if (a.report || a.fit !== undefined || Object.keys(a.search).length) return { outcome: "answered", reason: "" };
  return { outcome: "unanswered", reason: why ?? "no_match" };
}

export async function eventsResponse(req: Request): Promise<Response> {
  const text = await req.text();
  if (text.length > 16_384) return new Response(null, { status: 413 });
  let beacon, raw: unknown;
  try { raw = JSON.parse(text); beacon = parseEvents(raw); } catch { beacon = undefined; }
  if (!beacon) {
    const r = raw as { p?: unknown; d?: unknown; e?: { k?: unknown }[] } | undefined;
    const kinds = Array.isArray(r?.e) ? r.e.slice(0, EVENTS_PER_BEACON).map(kindOf).join(",") : "none";
    console.warn("events: refused", { route: typeof r?.p === "string" && /^(\/|\/[a-z]{1,12}|\/[a-z]\/:id|other)$/.test(r.p) ? r.p : "?", device: r?.d === "phone" || r?.d === "desktop" ? r.d : "?", kinds });
    return new Response(null, { status: 400 });
  }
  if (beacon.dropped.length) console.warn("events: dropped", beacon.dropped.join(","), "kept", beacon.e.length);
  const session = await sessionHash(sidOf(req));
  const ds = e().EVENTS;
  for (const [i, ev] of beacon.e.entries()) {
    if (ev.k === "question") {
      logQuestion({ q: ev.path === "address" ? "[address]" : ev.q, outcome: "answered", route: ev.path, place: ev.place, session, via: "typed" });
      continue;
    }
    const vals: Record<EventBlob, string> = { kind: ev.k, route: beacon.p, device: beacon.d, detail: ev.x ?? "", qid: ev.qid ?? "", session: ev.k === "area" ? "" : session };
    try { ds?.writeDataPoint({ indexes: [ev.k], blobs: EVENT_BLOBS.map((k) => vals[k]), doubles: [1, i] }); } catch { /* dropped */ }
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
