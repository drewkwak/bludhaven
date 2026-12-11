// Starts a Stripe Checkout for a gift (ADR 0030): POST /api/v1/donate answers with Checkout's link,
// and the browser goes there, so the card is typed on Stripe's page, never this site's.
import { useEffect } from "react";
import { getLocale, localHref } from "../../lib/i18n";
import type { Every } from "./gift";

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
  } catch {
    // The caller shows its own note.
  }
  return false;
}

/**
 * Calls `reset` when the page comes back from Stripe through the back button. Browsers restore such
 * a page from the back/forward cache exactly as it was left, "Opening Stripe…" and all, without
 * running React again, so only the pageshow event says it is showing again.
 */
export function useBackFromStripe(reset: () => void) {
  useEffect(() => {
    const on = (e: PageTransitionEvent) => {
      if (e.persisted) reset();
    };
    addEventListener("pageshow", on);
    return () => removeEventListener("pageshow", on);
  }, [reset]);
}
