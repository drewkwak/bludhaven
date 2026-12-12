// POST /api/v1/donate (ADR 0030): the donate page's amount and frequency in, a Stripe Checkout link
// out. The Worker holds STRIPE_SECRET_KEY (a Worker secret, ideally a restricted key that can only
// write Checkout Sessions); the visitor's browser then goes to Stripe's page, which takes the card.
// No Stripe SDK: one form-encoded fetch.
import { env } from "cloudflare:workers";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { checkoutForm, giftOf, stripeCheckoutUrl } from "./gift";

const API = "https://api.stripe.com/v1/checkout/sessions";

const problem = (status: number, detail: string) =>
  Response.json({ detail }, { status, headers: { "cache-control": "no-store" } });

/** Per page language: its path prefix, Stripe Checkout's language, and the line item's name. */
const CHECKOUT = {
  en: ["", "en", `Donation to ${BRAND_NAME}`],
  es: ["/es", "es", `Donación a ${BRAND_NAME}`],
  "zh-hans": ["/zh-hans", "zh", `捐款给${BRAND_NAME}`],
  "zh-hant": ["/zh-hant", "zh-TW", `捐款給${BRAND_NAME}`],
} as const;
const isCheckoutLang = (x: unknown): x is keyof typeof CHECKOUT => typeof x === "string" && Object.hasOwn(CHECKOUT, x);

export async function donateResponse(req: Request, url: URL): Promise<Response> {
  const key = (env as { STRIPE_SECRET_KEY?: string }).STRIPE_SECRET_KEY;
  if (!key) return problem(404, "Donations through this site aren't set up on this server");
  // Only this site's own page starts a checkout.
  const from = req.headers.get("origin");
  if (from !== url.origin) return problem(403, "Wrong origin");
  const raw = await req.text();
  if (raw.length > 1024) return problem(413, "Too long");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return problem(400, "Body must be JSON");
  }
  const gift = giftOf(body);
  if (!gift) return problem(400, "Pick an amount from $1 to $5,000");
  const lang = (body as { lang?: unknown }).lang;
  const [prefix, locale, name] = isCheckoutLang(lang) ? CHECKOUT[lang] : CHECKOUT.en;
  let res: Response;
  try {
    res = await fetch(API, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" },
      body: checkoutForm(gift, { origin: url.origin, prefix, locale, name }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return problem(502, "Stripe didn't answer");
  }
  const out = (await res.json().catch(() => null)) as { url?: unknown; error?: { message?: string } } | null;
  const go = res.ok ? stripeCheckoutUrl(out?.url) : undefined;
  if (!go) {
    // Stripe's message names the problem (a key without the right permission, say); never the key.
    console.log(`donate: Stripe answered ${res.status}: ${out?.error?.message ?? "no checkout link"}`);
    return problem(502, "Stripe couldn't start the payment");
  }
  return Response.json({ url: go }, { headers: { "cache-control": "no-store" } });
}
