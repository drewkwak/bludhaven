// Pier Watch Pro, the paid tier: the same building's records emailed the morning after they reach
// open data (instead of on Mondays), with hearing reminders. Pure rules, tested without Stripe: when
// Pro is offered, the Checkout Session request, and what Stripe's answers mean. Stripe's own page
// takes the card, so card details never reach this site.
import type { MailLang } from "../mail/shape";

/** $12 a month. */
export const PRO_CENTS = 1200;
export const PRO_PATH = "/watch/pro";
export const PRO_DONE_PATH = "/watch/pro/done";

export interface ProEnv {
  STRIPE_SECRET_KEY?: string;
  /** Stripe's customer portal login link, where a subscriber cancels. Unset: Pro is not offered. */
  WATCH_PRO_MANAGE?: string;
  /** Selling by email needs a postal address in the footer (CAN-SPAM). Unset: Pro is not offered. */
  MAIL_POSTAL?: string;
}

const set = (v: string | undefined) => v !== undefined && v.trim() !== "";
/**
 * Pro is offered only with a Stripe key, a page to cancel on and a postal address for the emails
 * that sell it; mail itself must be on too (the caller checks mailOn).
 */
export const proOn = (e: ProEnv) =>
  set(e.STRIPE_SECRET_KEY) &&
  set(e.MAIL_POSTAL) &&
  /^https:\/\/billing\.stripe\.com\/\S+$/.test(e.WATCH_PRO_MANAGE ?? "");

const LOCALE: Record<MailLang, string> = { en: "en", es: "es", "zh-hans": "zh", "zh-hant": "zh-TW" };
/** The product's name on Stripe's page and receipt: a name, so the same in every language. */
const NAME = "Pier Watch Pro";

export interface ProCheckout {
  /** The subscriber's unsubscribe token: it names their Watch without naming their address in a URL. */
  u: string;
  email: string;
  lang: MailLang;
  origin: string;
  /** Where Back on Stripe's page returns to: the watched building's page. */
  back: string;
}

/** The form body for POST https://api.stripe.com/v1/checkout/sessions: a $12 monthly subscription. */
export function proCheckoutForm(c: ProCheckout): URLSearchParams {
  return new URLSearchParams({
    mode: "subscription",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(PRO_CENTS),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": NAME,
    client_reference_id: c.u,
    customer_email: c.email,
    // Stripe fills in the session id, so the return page can ask Stripe whether it was paid.
    success_url: `${c.origin}${PRO_DONE_PATH}?s={CHECKOUT_SESSION_ID}`,
    cancel_url: c.back,
    locale: LOCALE[c.lang],
    "metadata[source]": "watch-pro",
    "subscription_data[metadata][source]": "watch-pro",
  });
}

/** One field of a parsed JSON object, or undefined. */
export const field = (o: unknown, k: string): unknown =>
  typeof o === "object" && o !== null && Object.hasOwn(o, k) ? (Reflect.get(o, k) as unknown) : undefined;

/** A finished Checkout Session, as Stripe returns it: the Watch it pays for and its subscription. */
export function paidSession(s: unknown): { u: string; subscription: string } | undefined {
  const is = (k: string, v: string) => field(s, k) === v;
  if (!is("object", "checkout.session") || !is("mode", "subscription") || !is("status", "complete")) return undefined;
  if (!is("payment_status", "paid") || field(field(s, "metadata"), "source") !== "watch-pro") return undefined;
  const raw = field(s, "subscription");
  const sub = typeof raw === "string" ? raw : field(raw, "id");
  const u = field(s, "client_reference_id");
  if (typeof u !== "string" || u === "" || typeof sub !== "string") return undefined;
  return { u, subscription: sub };
}

/** Statuses after which a subscription no longer pays: Pro stops. Anything else keeps it. */
const ENDED = new Set(["canceled", "unpaid", "incomplete_expired"]);
export const subscriptionEnded = (s: unknown) => {
  const st = field(s, "status");
  return typeof st === "string" && ENDED.has(st);
};

/** Only ever send the visitor to Stripe's own Checkout host. */
export const stripeCheckout = (u: unknown): string | undefined =>
  typeof u === "string" && /^https:\/\/checkout\.stripe\.com\/[^\s"'<>]+$/.test(u) ? u : undefined;
