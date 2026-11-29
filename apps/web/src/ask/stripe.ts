// Contributions to the question pool arrive as Stripe webhooks (ADR 0016). Only the webhook's
// signing secret lives on the Worker; no Stripe API key is needed, because the Payment Link is
// made in Stripe's dashboard and the event carries the amount paid. The signature check is
// Stripe's documented scheme (HMAC-SHA256 over "timestamp.body"), done with WebCrypto so there is
// no SDK in the bundle.

/** Stripe's default tolerance for a signed timestamp, in seconds. */
const TOLERANCE = 300;

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Compare two hex strings in time that does not depend on where they differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function sign(
  secret: string,
  t: number,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${t}.${body}`),
    ),
  );
}

/** True when the Stripe-Signature header signs this exact body with the secret, recently. */
export async function verify(
  header: string | null,
  body: string,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header
    .split(",")
    .map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (
    !Number.isFinite(t) ||
    !sigs.length ||
    Math.abs(now / 1000 - t) > TOLERANCE
  )
    return false;
  const want = await sign(secret, t, body);
  return sigs.some((s) => same(s, want));
}

export interface Paid {
  /** The Checkout Session id: one credit per session, however often Stripe retries the event. */
  id: string;
  cents: number;
}

/** The paid contribution an event carries, if any. Other events (and unpaid sessions) are ignored. */
export function paidOf(event: unknown): Paid | undefined {
  const e = event as {
    type?: string;
    data?: {
      object?: {
        id?: string;
        object?: string;
        payment_status?: string;
        amount_total?: number;
        currency?: string;
      };
    };
  };
  if (
    e.type !== "checkout.session.completed" &&
    e.type !== "checkout.session.async_payment_succeeded"
  )
    return undefined;
  const o = e.data?.object;
  if (
    !o ||
    o.object !== "checkout.session" ||
    o.payment_status !== "paid" ||
    o.currency !== "usd"
  )
    return undefined;
  if (
    typeof o.id !== "string" ||
    !Number.isInteger(o.amount_total) ||
    o.amount_total! <= 0
  )
    return undefined;
  return { id: o.id, cents: o.amount_total! };
}
