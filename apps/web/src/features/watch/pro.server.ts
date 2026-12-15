// Watch Pro's endpoints and its daily check with Stripe (watch/pro.ts has the rules).
//   GET /watch/pro?u=<token>: the link in a Watch email. Starts a Stripe Checkout for that Watch and
//     sends the browser there. Nothing is charged until the subscriber pays on Stripe's page.
//   GET /watch/pro/done?s=<session>: where Stripe returns. Asks Stripe whether the session was paid
//     and, if so, marks the Watch as Pro.
// No webhook to set up: the return page and the morning check read Stripe directly.
import { env } from "cloudflare:workers";
import { alertPaid } from "../alerts/alerts.server";
import type { MailBook } from "../mail/book";
import { listOf, page } from "../mail/list.server";
import { mailOn, siteOrigin, type MailEnv } from "../mail/send.server";
import type { MailLang } from "../mail/shape";
import { field, paidSession, proCheckoutForm, proOn, stripeCheckout, subscriptionEnded } from "./pro";

const STRIPE = "https://api.stripe.com/v1";
const PATH_LANG: Record<MailLang, string> = { en: "", es: "/es", "zh-hans": "/zh-hans", "zh-hant": "/zh-hant" };

const WORDS: Record<MailLang, { title: string; gone: string; failed: string; on: string; onLead: string }> = {
  en: {
    title: "Pier Watch Pro",
    gone: "This link is no longer active. Watch the building again from its page on Pier.",
    failed: "Stripe couldn’t start the payment. Nothing was charged. Try the link again in a few minutes.",
    on: "Pro is on",
    onLead:
      "From tomorrow morning Pier emails you the day new city records appear for your building, and again a week before and the day before each hearing.",
  },
  es: {
    title: "Pier Watch Pro",
    gone: "Este enlace ya no funciona. Vuelve a seguir el edificio desde su página en Pier.",
    failed: "Stripe no pudo iniciar el pago. No se cobró nada. Prueba el enlace de nuevo en unos minutos.",
    on: "Pro está activo",
    onLead:
      "Desde mañana Pier te escribe el día en que aparecen registros nuevos de tu edificio, y también una semana antes y el día antes de cada audiencia.",
  },
  "zh-hans": {
    title: "Pier Watch Pro",
    gone: "此链接已失效。请在Pier的楼宇页面重新关注。",
    failed: "Stripe暂时无法开始付款，未收取任何费用。请几分钟后再试。",
    on: "Pro已开通",
    onLead: "从明天早上起，您的楼宇一有新的市政府记录，Pier当天就会发邮件给您；每次听证前一周和前一天也会提醒您。",
  },
  "zh-hant": {
    title: "Pier Watch Pro",
    gone: "此鏈接已失效。請在Pier的樓宇頁面重新關注。",
    failed: "Stripe暫時無法開始付款，未收取任何費用。請幾分鐘後再試。",
    on: "Pro已開通",
    onLead: "從明天早上起，您的樓宇一有新的市政府記錄，Pier當天就會發郵件給您；每次聽證前一週和前一天也會提醒您。",
  },
};

async function stripe(
  key: string,
  path: string,
  body?: URLSearchParams,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const res = await fetch(`${STRIPE}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${key}`,
      ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(body ? { body } : {}),
    signal: AbortSignal.timeout(8000),
  });
  return { ok: res.ok, status: res.status, json: await res.json().catch(() => null) };
}
const stripeError = (j: unknown) => {
  const m = field(field(j, "error"), "message");
  return typeof m === "string" ? m : "no detail";
};

const off = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/** The list store and Stripe key, when Pro is offered here. */
function proReady(e: MailEnv) {
  const list = listOf(e);
  const key = e.STRIPE_SECRET_KEY;
  return list && mailOn(e) && proOn(e) && key !== undefined ? { list, key } : undefined;
}

/** GET /watch/pro?u=: to Stripe's Checkout for this Watch. */
export async function proResponse(url: URL, e = env as MailEnv): Promise<Response> {
  const ready = proReady(e);
  if (!ready) return off();
  const u = url.searchParams.get("u") ?? "";
  const s = u === "" ? undefined : await ready.list.byUnsub(u);
  if (s?.list !== "watch") return page("en", WORDS.en.title, WORDS.en.gone, { status: 410 });
  const w = WORDS[s.lang];
  const origin = siteOrigin(e, url.origin);
  const form = proCheckoutForm({
    u,
    email: s.email,
    lang: s.lang,
    origin,
    back: `${origin}${PATH_LANG[s.lang]}/b/${s.topic}`,
  });
  const r = await stripe(ready.key, "/checkout/sessions", form).catch(() => null);
  const go = r?.ok === true ? stripeCheckout(field(r.json, "url")) : undefined;
  if (go === undefined) {
    // Stripe's message names the problem (a key without the right permission, say); never the key.
    console.log(`watch pro: Stripe answered ${r?.status ?? "nothing"}: ${stripeError(r?.json)}`);
    return page(s.lang, w.title, w.failed, { status: 502 });
  }
  return new Response(null, { status: 303, headers: { location: go, "cache-control": "no-store" } });
}

/** GET /watch/pro/done?s=: Stripe's return. Marks the Watch as Pro once Stripe says it was paid. */
export async function proDoneResponse(url: URL, e = env as MailEnv): Promise<Response> {
  const ready = proReady(e);
  if (!ready) return off();
  const { list } = ready;
  const id = url.searchParams.get("s") ?? "";
  if (!/^cs_[A-Za-z0-9_]{8,200}$/.test(id)) return page("en", WORDS.en.title, WORDS.en.failed, { status: 400 });
  const r = await stripe(ready.key, `/checkout/sessions/${id}`).catch(() => null);
  const paid = r?.ok === true ? paidSession(r.json) : undefined;
  if (!paid) {
    console.log(`watch pro: session not paid (${r?.status ?? "no answer"})`);
    return page("en", WORDS.en.title, WORDS.en.failed, { status: 402 });
  }
  const r2 = await list.setPaid(paid.u, paid.subscription);
  if (!r2) return page("en", WORDS.en.title, WORDS.en.gone, { status: 410 });
  const s = r2.sub;
  // A reload of this page is not a new subscriber.
  if (r2.fresh) alertPaid(s.lang, () => list.stats("watch"));
  const w = WORDS[s.lang];
  return page(s.lang, w.on, w.onLead);
}

/**
 * The morning check: asks Stripe about each paying subscription and ends Pro for those that ended.
 * A failed check keeps Pro (a subscriber who paid is never cut off because Stripe didn't answer).
 */
export async function checkPaid(book: MailBook, e: MailEnv): Promise<{ paying: number; ended: number }> {
  const subs = book.paidSubs("watch");
  const key = e.STRIPE_SECRET_KEY;
  if (key === undefined || key === "") return { paying: subs.length, ended: 0 };
  let ended = 0;
  for (const sub of subs) {
    if (!/^sub_[A-Za-z0-9]+$/.test(sub)) continue;
    const r = await stripe(key, `/subscriptions/${sub}`).catch(() => null);
    if (r?.ok === true && subscriptionEnded(r.json)) {
      book.unpaid(sub);
      ended++;
    } else if (r?.ok !== true)
      console.log(`watch pro: couldn't check a subscription (${r?.status ?? "no answer"}): ${stripeError(r?.json)}`);
  }
  return { paying: subs.length - ended, ended };
}
