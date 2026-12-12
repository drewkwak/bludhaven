// The donate page's rules (ADR 0030), pure so they are tested without Stripe: the amounts offered,
// what counts as a valid amount, and the Checkout Session request the Worker sends. The page only
// picks an amount and a frequency; Stripe's own Checkout page takes the card, so card details never
// reach this site's code or servers.
import { getLocale, localHref } from "../../lib/i18n";
import { listedDatasets } from "../../lib/listed";

/** The amounts offered on the page, in dollars. The middle one starts selected. */
export const PRESETS = [5, 10, 25, 50, 100] as const;
export const DEFAULT_PRESET = 25;
/** The smallest and largest gift, in dollars. Stripe's own floor is 50 cents; a dollar keeps fees sane. */
export const MIN_USD = 1;
export const MAX_USD = 5000;

export type Every = "once" | "month";

export interface Gift {
  cents: number;
  every: Every;
}

/** Dollars as typed ("25", "$25", "25.50", "1,000") to whole cents, or undefined when it isn't an amount. */
export function centsOf(typed: string): number | undefined {
  const x = typed.replace(/[$,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(x)) return undefined;
  const cents = Math.round(Number(x) * 100);
  return cents >= MIN_USD * 100 && cents <= MAX_USD * 100 ? cents : undefined;
}

/** A request body from the page, checked: whole cents in range and a known frequency. */
export function giftOf(body: unknown): Gift | undefined {
  const b = body as { cents?: unknown; every?: unknown } | null;
  if (!b || typeof b !== "object") return undefined;
  const { cents, every } = b;
  if (typeof cents !== "number" || !Number.isInteger(cents) || cents < MIN_USD * 100 || cents > MAX_USD * 100)
    return undefined;
  if (every !== "once" && every !== "month") return undefined;
  return { cents, every };
}

/** "$25", "$12.50": whole dollars without cents. */
export const usdLabel = (cents: number) =>
  cents % 100 === 0
    ? `$${(cents / 100).toLocaleString("en-US")}`
    : `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface CheckoutOpts {
  /** The site's origin, for the return links: https://pier.nyc, or a preview's. */
  origin: string;
  /** The page's path prefix for its language: "" for English, "/es" for Spanish. */
  prefix: string;
  /** Stripe Checkout's language. */
  locale: "en" | "es";
  /** The line item's name on Stripe's page and receipt. */
  name: string;
}

/**
 * The form body for POST https://api.stripe.com/v1/checkout/sessions. One line item priced inline,
 * so nothing needs creating in Stripe's dashboard first: a one-time payment, or a monthly
 * subscription for the same amount. Stripe sends the receipt; the address and card stay with Stripe.
 */
export function checkoutForm(g: Gift, o: CheckoutOpts): URLSearchParams {
  const back = `${o.origin}${o.prefix}/donate`;
  const f = new URLSearchParams({
    mode: g.every === "month" ? "subscription" : "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(g.cents),
    "line_items[0][price_data][product_data][name]": o.name,
    success_url: `${back}?thanks=${g.every}`,
    cancel_url: back,
    locale: o.locale,
    billing_address_collection: "auto",
    "metadata[source]": "donate-page",
  });
  if (g.every === "month") {
    f.set("line_items[0][price_data][recurring][interval]", "month");
    f.set("subscription_data[metadata][source]", "donate-page");
  } else {
    // "Donate" on Stripe's button instead of "Pay". Only one-time payments take it.
    f.set("submit_type", "donate");
    f.set("payment_intent_data[metadata][source]", "donate-page");
  }
  return f;
}

/** Only ever send the visitor to Stripe's own Checkout host. */
export const stripeCheckoutUrl = (u: unknown): string | undefined =>
  typeof u === "string" && /^https:\/\/checkout\.stripe\.com\/[^\s"'<>]+$/.test(u) ? u : undefined;

/** Goes to Stripe's page for the gift; resolves false when the Worker could not start one. */
export async function startCheckout(cents: number, every: Every): Promise<boolean> {
  try {
    const r = await fetch("/api/v1/donate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cents, every, lang: getLocale() }),
    });
    const x: unknown = await r.json().catch(() => null);
    const url: unknown = typeof x === "object" && x !== null ? Reflect.get(x, "url") : undefined;
    if (r.ok && typeof url === "string" && url.startsWith("https://checkout.stripe.com/")) {
      location.assign(localHref(url));
      return true;
    }
  } catch { /* caller shows its own note */ }
  return false;
}

/** What the donate page says about the site: live datasets, the newest refresh, the latest few. */
export interface DonateFacts {
  datasets: number;
  /** ISO time of the newest refresh, if any. */
  latest?: string;
  /** The most recently refreshed datasets, newest first. */
  recent: { name: string; at: string }[];
}

export function factsOf(datasets: Readonly<Record<string, { refreshed_at: string; paused?: boolean }>>, nameOf: (id: string) => string | undefined, n = 6): DonateFacts {
  // Counted with the catalog's rule (lib/listed), so this matches the home page and /catalog.
  const listed = listedDatasets(datasets, (k) => !!nameOf(k));
  const live = listed
    .map(([k, e]) => ({ name: nameOf(k) ?? k, at: e.refreshed_at, t: Date.parse(e.refreshed_at) }))
    .filter((e) => Number.isFinite(e.t))
    .sort((a, b) => b.t - a.t);
  return {
    datasets: listed.length,
    ...(live[0] ? { latest: live[0].at } : {}),
    recent: live.slice(0, n).map(({ name, at }) => ({ name, at })),
  };
}
