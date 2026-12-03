// The donate page's rules (ADR 0030), pure so they are tested without Stripe: the amounts offered,
// what counts as a valid amount, and the Checkout Session request the Worker sends. The page only
// picks an amount and a frequency; Stripe's own Checkout page takes the card, so card details never
// reach this site's code or servers.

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

/** What the donate page says about the site: live datasets, the newest refresh, the latest few. */
export interface DonateFacts {
  datasets: number;
  /** The city as dots, when the geo files are published. */
  dots?: CityDots;
  /** ISO time of the newest refresh, if any. */
  latest?: string;
  /** The most recently refreshed datasets, newest first. */
  recent: { name: string; at: string }[];
}

/** Datasets that are part of the site's plumbing, not data a reader looks up. Unnamed ones (building
 * footprints, lot polygons) are left out too: only what the catalog lists counts. */
const PLUMBING = new Set(["geo", "around"]);

export function factsOf(datasets: Readonly<Record<string, { refreshed_at: string; paused?: boolean }>>, nameOf: (id: string) => string | undefined, n = 6): DonateFacts {
  const live = Object.entries(datasets)
    .filter(([k, e]) => !PLUMBING.has(k) && !e.paused && !!nameOf(k) && Number.isFinite(Date.parse(e.refreshed_at)))
    .map(([k, e]) => ({ name: nameOf(k)!, at: e.refreshed_at, t: Date.parse(e.refreshed_at) }))
    .sort((a, b) => b.t - a.t);
  return {
    datasets: live.length,
    ...(live[0] ? { latest: live[0].at } : {}),
    recent: live.slice(0, n).map(({ name, at }) => ({ name, at })),
  };
}

/** The city as a dot matrix for the donate page: one cell per grid square holding a census tract. */
export interface CityDots {
  /** Grid width and height in cells. */
  w: number;
  h: number;
  /** "col.row.nta" for each lit cell, space separated, nearest Lower Manhattan first. */
  cells: string;
  /** Neighborhood names, indexed by the third number of a cell. */
  ntas: string[];
}

/** Grid step in degrees of longitude scaled to the city's latitude (about 380 m). */
const STEP = 0.0045;
const WEST = -74.26;
const NORTH = 40.92;
const COS = Math.cos((40.7 * Math.PI) / 180);
/** Where the light starts as the amount grows: the Battery. */
const START = [-74.014, 40.703] as const;

/**
 * Tract centroids (places file: id -> [name, nta code, borough, lon, lat]) to grid cells, one per
 * square, each named by the neighborhood of the first tract in it, ordered by distance from START.
 */
export function cityDots(tracts: Record<string, readonly unknown[]>, ntaNames: Record<string, readonly unknown[]>): CityDots {
  const at = (lon: number, lat: number) => [Math.round(((lon - WEST) * COS) / STEP), Math.round((NORTH - lat) / STEP)] as const;
  const [sc, sr] = at(START[0], START[1]);
  const seen = new Map<string, { c: number; r: number; nta: string }>();
  for (const v of Object.values(tracts)) {
    const lon = v[3], lat = v[4], nta = v[1];
    if (typeof lon !== "number" || typeof lat !== "number" || typeof nta !== "string") continue;
    const [c, r] = at(lon, lat);
    const k = `${c}.${r}`;
    if (!seen.has(k)) seen.set(k, { c, r, nta });
  }
  const list = [...seen.values()].sort((a, b) => Math.hypot(a.c - sc, a.r - sr) - Math.hypot(b.c - sc, b.r - sr));
  const ntas: string[] = [];
  const idx = new Map<string, number>();
  const cells = list.map(({ c, r, nta }) => {
    if (!idx.has(nta)) {
      idx.set(nta, ntas.length);
      const n = ntaNames[nta]?.[0];
      ntas.push(typeof n === "string" ? n : nta);
    }
    return `${c}.${r}.${idx.get(nta)}`;
  });
  return {
    w: list.reduce((m, x) => Math.max(m, x.c), 0) + 1,
    h: list.reduce((m, x) => Math.max(m, x.r), 0) + 1,
    cells: cells.join(" "),
    ntas,
  };
}

/** How much of the city lights up for an amount: a square root, so $5 already shows. */
export const litShare = (cents: number) => Math.min(1, Math.sqrt(Math.max(0, cents) / 10000));
