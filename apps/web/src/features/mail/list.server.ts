// The email lists' Durable Object and its endpoints: the signup (POST /api/v1/mail), the
// confirmation link (/mail/confirm) and the unsubscribe link (/mail/unsubscribe, also RFC 8058
// one-click). The links open a page with one button rather than acting on GET, because mail
// scanners open every link in a message and would otherwise confirm or unsubscribe on their own.
import { DurableObject, env } from "cloudflare:workers";
import { alertSignup } from "../alerts/alerts.server";
import { networkKey } from "../../ask/network";
import { sha256 } from "../../lib/hash";
import { isMondayNy, LAST_SEND, look, nextRun, send, type LastSend } from "../watch/run.server";
import { SeenBook } from "../watch/seen";
import { watchReport, watchTest } from "../watch/ops.server";
import { MailBook, nyDay, type Sub } from "./book";
import { takesMail } from "./domain.server";
import { placeOf } from "./place.server";
import { letterAlready, letterConfirm } from "../letter/confirm";
import { shownStories } from "../stories/list";
import { button, emailHtml, esc, FONT, footerText, headline, INK, para } from "./render";
import { mailOn, sendMail, siteOrigin, unsubLink, type MailEnv } from "./send.server";
import {
  checkSignup,
  CONFIRM_PATH,
  MAIL_LANGS,
  UNSUBSCRIBE_PATH,
  type List,
  type MailLang,
  type MailReply,
  type Signup,
} from "./shape";
import { CONFIRM, PAGE, WHAT } from "./words";

/** The salted hash an unsubscribed address is remembered by. */
export const addressHash = (email: string, salt = "") => sha256(`mail|${email}|${salt}`);

/** The one list store ("global"): its books are in book.ts, Pier Watch's in watch/seen.ts. */
export class MailList extends DurableObject<MailEnv> {
  readonly book = new MailBook(this.ctx.storage.sql);
  readonly seen = new SeenBook(this.ctx.storage.sql);
  private hash = (email: string) => addressHash(email, this.env.ANALYTICS_SALT);

  request(s: Signup, who: string) {
    return this.book.request(s, who);
  }
  pending(t: string) {
    return this.book.pending(t);
  }
  sub(email: string, list: List) {
    return this.book.sub(email, list);
  }
  async confirm(t: string) {
    const r = this.book.confirm(t);
    if (!r) return r;
    this.book.welcomeBack(await this.hash(r.sub.email), r.sub.list);
    if (r.sub.list === "watch") {
      // The building's records as they stand now are not news to this watcher.
      await look(this, Date.now(), [r.sub.topic]).catch(() => undefined);
      if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(nextRun(Date.now()));
    }
    return r;
  }
  /** Pier Watch's day (watch/run.server): the morning look, and on Mondays the emails. */
  async alarm() {
    const now = Date.now();
    await this.ctx.storage.setAlarm(nextRun(now));
    const seen = await look(this, now);
    const mailed = isMondayNy(now) ? await send(this, this.env, now) : null;
    if (mailed) await this.ctx.storage.put<LastSend>(LAST_SEND, { day: nyDay(now), failed: 0, ...mailed });
    console.log(JSON.stringify({ watch: { ...seen, ...mailed } }));
  }
  /** The owner's check (watch/ops.server): counts and days only. */
  async watchReport() {
    const last = (await this.ctx.storage.get<LastSend>(LAST_SEND)) ?? null;
    return watchReport(this, { alarm: await this.ctx.storage.getAlarm(), lastSend: last }, this.env);
  }
  /** The owner's test digest for one building, to the owner's own address. */
  watchTest(bbl: string, since: string) {
    const to = (this.env as MailEnv & { ALERT_EMAIL?: string }).ALERT_EMAIL ?? "";
    return watchTest(this.env, { bbl, since, to });
  }
  byUnsub(u: string) {
    return this.book.byUnsub(u);
  }
  async unsubscribe(u: string) {
    const s = this.book.byUnsub(u);
    return s ? this.book.unsubscribe(u, await this.hash(s.email)) : undefined;
  }
  async isGone(email: string, list: List) {
    return this.book.isGone(await this.hash(email), list);
  }
  batch(list: List, after = "", limit = 50) {
    return this.book.batch(list, after, limit);
  }
  markSent(email: string, list: List, day: string) {
    this.book.markSent(email, list, day);
  }
  topics(list: List) {
    return this.book.topics(list);
  }
  stats(list: List) {
    return this.book.stats(list);
  }
}

export const listOf = (e: MailEnv) => e.MAIL?.get(e.MAIL.idFromName("global"));

const reply = (r: MailReply, status = r.ok ? 200 : 400) =>
  Response.json(r, { status, headers: { "cache-control": "no-store" } });

/** What a subscription is about, in its language: "new city records at 1 Stuyvesant Oval". */
async function whatOf(list: List, topic: string, lang: MailLang) {
  return WHAT[lang](list, list === "watch" ? ((await placeOf(topic)) ?? topic) : "");
}

/** The letter's email for a signup: confirm, or "already subscribed" for an address that is. */
async function letterMail(e: MailEnv, s: Signup, at: { origin: string; link: string }) {
  const site = { origin: at.origin, stories: shownStories() };
  const sub = await listOf(e)?.sub(s.email, s.list);
  return sub ? letterAlready(s.lang, unsubLink(at.origin, sub.unsub), site) : letterConfirm(s.lang, at.link, site);
}

/** The confirmation email: one button to the confirm page. */
async function confirmEmail(e: MailEnv, origin: string, s: Signup, t: string): Promise<boolean> {
  const link = `${origin}${CONFIRM_PATH}?t=${encodeURIComponent(t)}`;
  // A confirmation goes even to an address that unsubscribed before: it asked again.
  const base = { to: s.email, list: s.list, transactional: true };
  if (s.list === "letter") return sendMail(e, { ...base, ...(await letterMail(e, s, { origin, link })) });
  const w = CONFIRM[s.lang];
  const what = await whatOf(s.list, s.topic, s.lang);
  const before = await listOf(e)?.sub(s.email, s.list);
  const replaced = before && before.topic !== s.topic ? w.replaces((await placeOf(before.topic)) ?? before.topic) : "";
  const body = `${headline(w.subject(what))}${para(esc(w.lead(what)))}${button(link, w.button)}<div style="height:22px"></div>${replaced ? para(esc(replaced)) : ""}${para(esc(w.ignore), `font-size:13px;color:${INK.fg3}`)}`;
  const foot = { lines: [], links: [], home: origin };
  return sendMail(e, {
    ...base,
    subject: w.subject(what),
    html: emailHtml(s.lang, w.subject(what), body, foot),
    text: [w.lead(what), link, replaced, w.ignore].filter(Boolean).join("\n\n") + footerText(foot),
  });
}

/** POST /api/v1/mail: a signup, then the confirmation email. A bot is told "sent" and nothing happens. */
export async function signupResponse(req: Request, e = env as MailEnv): Promise<Response> {
  const list = listOf(e);
  if (!list || !mailOn(e)) return reply({ ok: false, reason: "off" }, 503);
  const url = new URL(req.url);
  // Browsers send Origin on every cross-site POST, so a form on another site can't post here.
  const origin = req.headers.get("origin");
  if (origin && origin !== url.origin) return reply({ ok: false, reason: "off" }, 403);
  const raw = await req.text();
  if (raw.length > 4096) return reply({ ok: false, reason: "email" }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {}
  const c = checkSignup(body);
  if (!c.ok) return c.reason === "bot" ? reply({ ok: true, state: "sent" }) : reply({ ok: false, reason: c.reason });
  if (c.signup.list === "watch" && !(await placeOf(c.signup.topic))) return reply({ ok: false, reason: "topic" });
  if (!(await takesMail(c.signup.email, e.MAIL_DNS))) return reply({ ok: false, reason: "domain" });
  const who = await networkKey(req.headers.get("cf-connecting-ip"), nyDay(Date.now()), e.ANALYTICS_SALT);
  const t = await list.request(c.signup, who);
  if (!t) return reply({ ok: false, reason: "limit" }, 429);
  const sent = await confirmEmail(e, siteOrigin(e, url.origin), c.signup, t).catch(() => false);
  return sent ? reply({ ok: true, state: "sent" }) : reply({ ok: false, reason: "off" }, 503);
}

// The two link pages: static, one form, an inline style sheet and no script, so their own policy.
const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "same-origin",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const langOf = (v: string | null): MailLang => MAIL_LANGS.find((l) => l === v) ?? "en";

interface PageOpts {
  form?: { action: string; label: string };
  status?: number;
}
function page(lang: MailLang, title: string, lead: string, { form, status = 200 }: PageOpts = {}): Response {
  const back = `<a href="/" style="color:${INK.fg3}">${esc(PAGE[lang].back)}</a>`;
  const f = form
    ? `<form method="post" action="${esc(form.action)}"><button style="width:100%;height:48px;border:0;border-radius:24px;background:${INK.solid};color:${INK.onSolid};font:inherit;font-size:16px;font-weight:600">${esc(form.label)}</button></form>`
    : "";
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Pier</title></head>
<body style="margin:0;background:${INK.well};color:${INK.fg};font-family:${FONT}"><main style="max-width:420px;margin:12vh auto 0;padding:28px 24px;background:${INK.page};border-radius:16px">
<p style="font-weight:700;letter-spacing:0.08em;font-size:14px;margin:0 0 20px">PIER</p><h1 style="font-size:22px;margin:0 0 8px">${esc(title)}</h1>
<p style="font-size:15px;line-height:1.5;color:${INK.fg2};margin:0 0 22px">${esc(lead)}</p>${f}<p style="font-size:14px;margin:22px 0 0">${back}</p></main></body></html>`;
  return new Response(html, { status, headers: PAGE_HEADERS });
}

/** Where a confirmed subscriber lands: the page they signed up on, marked so it says so. */
export function landing(s: Sub): string {
  const u = new URL(s.page || "/", "https://x");
  u.searchParams.set("mail", s.list);
  return u.pathname + u.search;
}

/** GET: the button. POST: confirm, then back to the page signed up on. */
export async function confirmResponse(req: Request, url: URL, e = env as MailEnv): Promise<Response> {
  const list = listOf(e);
  const t = url.searchParams.get("t") ?? "";
  const p = list && t ? await list.pending(t) : undefined;
  const lang = langOf(p?.lang ?? url.searchParams.get("lang"));
  const w = PAGE[lang];
  if (!list || !p) return page(lang, w.confirmTitle, w.expired, { status: 410 });
  if (req.method === "POST") {
    const r = await list.confirm(t);
    if (!r) return page(lang, w.confirmTitle, w.expired, { status: 410 });
    alertSignup(r.sub, () => list.stats(r.sub.list));
    return new Response(null, { status: 303, headers: { location: landing(r.sub), "cache-control": "no-store" } });
  }
  return page(lang, w.confirmTitle, w.confirmLead(await whatOf(p.list, p.topic, p.lang)), {
    form: { action: `${CONFIRM_PATH}?t=${encodeURIComponent(t)}`, label: w.confirmButton },
  });
}

/**
 * GET: the button. POST: unsubscribe. A POST whose body is RFC 8058's "List-Unsubscribe=One-Click"
 * comes from the mail app itself and gets a bare 200.
 */
export async function unsubscribeResponse(req: Request, url: URL, e = env as MailEnv): Promise<Response> {
  const list = listOf(e);
  const u = url.searchParams.get("u") ?? "";
  const s = list && u ? await list.byUnsub(u) : undefined;
  const lang = langOf(s?.lang ?? url.searchParams.get("lang"));
  const w = PAGE[lang];
  if (req.method === "POST") {
    const oneClick = (await req.text()).includes("List-Unsubscribe=One-Click");
    if (list && s) await list.unsubscribe(u);
    if (oneClick) return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
    return page(lang, w.unsubTitle, w.unsubDone);
  }
  // An unknown token was already used: the address is off the list either way.
  if (!s) return page(lang, w.unsubTitle, w.unsubDone);
  return page(lang, w.unsubTitle, w.unsubLead(await whatOf(s.list, s.topic, s.lang)), {
    form: { action: `${UNSUBSCRIBE_PATH}?u=${encodeURIComponent(u)}`, label: w.unsubButton },
  });
}
