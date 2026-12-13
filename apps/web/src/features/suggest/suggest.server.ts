// POST /api/v1/suggest: a visitor's suggestion goes into the inbox (inbox.ts). A bot gets the same
// "ok" as a person, so it learns nothing.
import { DurableObject, env } from "cloudflare:workers";
import { networkKey } from "../../ask/network";
import { alertSuggestion } from "../alerts/alerts.server";
import { Inbox, nyDay } from "./inbox";
import { check, type Draft, type Reply, type Status } from "./shape";

/** The one inbox ("global"): its books are in inbox.ts. */
export class SuggestionInbox extends DurableObject {
  private book = new Inbox(this.ctx.storage.sql);
  add(d: Draft, who: string) {
    return this.book.add(d, who);
  }
  list(status: Status | "open") {
    return this.book.list(status);
  }
  counts() {
    return this.book.counts();
  }
  update(id: string, status: unknown, note: string) {
    this.book.update(id, status, note);
  }
}

export interface SuggestEnv {
  SUGGESTIONS?: DurableObjectNamespace<SuggestionInbox>;
  ANALYTICS_SALT?: string;
}

export const inboxOf = (e: SuggestEnv) => e.SUGGESTIONS?.get(e.SUGGESTIONS.idFromName("global"));

const reply = (r: Reply, status = r.ok ? 200 : 400) =>
  Response.json(r, { status, headers: { "cache-control": "no-store" } });

export async function suggestResponse(req: Request, e = env as SuggestEnv): Promise<Response> {
  const inbox = inboxOf(e);
  if (!inbox) return reply({ ok: false, reason: "off" }, 503);
  // Browsers send Origin on every cross-site POST, so a form on another site can't post here.
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return reply({ ok: false, reason: "off" }, 403);
  const raw = await req.text();
  if (raw.length > 16_384) return reply({ ok: false, reason: "long" }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {}
  const c = check(body);
  if (!c.ok) return c.reason === "bot" ? reply({ ok: true }) : reply({ ok: false, reason: c.reason });
  const who = await networkKey(req.headers.get("cf-connecting-ip"), nyDay(Date.now()), e.ANALYTICS_SALT);
  if (!(await inbox.add(c.draft, who))) return reply({ ok: false, reason: "limit" }, 429);
  alertSuggestion(c.draft);
  return reply({ ok: true });
}
