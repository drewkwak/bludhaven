import { describe, expect, test } from "bun:test";
import { digest, PRO_REMIND, watchFooter, type DigestInput } from "../src/features/watch/digest";
import {
  paidSession,
  PRO_CENTS,
  proCheckoutForm,
  proOn,
  stripeCheckout,
  subscriptionEnded,
} from "../src/features/watch/pro";

const MANAGE = "https://billing.stripe.com/p/login/test_abc";

describe("Watch Pro", () => {
  test("is offered only with a key, a cancel page and a postal address", () => {
    const all = { STRIPE_SECRET_KEY: "rk_x", WATCH_PRO_MANAGE: MANAGE, MAIL_POSTAL: "PO Box 1, New York, NY" };
    expect(proOn(all)).toBe(true);
    expect(proOn({ ...all, STRIPE_SECRET_KEY: "" })).toBe(false);
    expect(proOn({ ...all, MAIL_POSTAL: " " })).toBe(false);
    expect(proOn({ ...all, WATCH_PRO_MANAGE: "https://example.com/cancel" })).toBe(false);
    expect(proOn({ ...all, WATCH_PRO_MANAGE: undefined })).toBe(false);
  });

  test("checkout is a $12 monthly subscription tied to the Watch, not the address in a URL", () => {
    const f = proCheckoutForm({
      u: "tok_1",
      email: "a@example.com",
      lang: "zh-hans",
      origin: "https://pier.nyc",
      back: "https://pier.nyc/zh-hans/b/1009720001",
    });
    expect(f.get("mode")).toBe("subscription");
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe(String(PRO_CENTS));
    expect(PRO_CENTS).toBe(1200);
    expect(f.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect(f.get("client_reference_id")).toBe("tok_1");
    expect(f.get("locale")).toBe("zh");
    expect(f.get("success_url")).toBe("https://pier.nyc/watch/pro/done?s={CHECKOUT_SESSION_ID}");
    expect(f.get("cancel_url")).toBe("https://pier.nyc/zh-hans/b/1009720001");
    expect(f.get("metadata[source]")).toBe("watch-pro");
  });

  test("only a complete, paid Watch Pro session counts", () => {
    const ok = {
      object: "checkout.session",
      mode: "subscription",
      status: "complete",
      payment_status: "paid",
      client_reference_id: "tok_1",
      subscription: "sub_9",
      metadata: { source: "watch-pro" },
    };
    expect(paidSession(ok)).toEqual({ u: "tok_1", subscription: "sub_9" });
    expect(paidSession({ ...ok, subscription: { id: "sub_9" } })).toEqual({ u: "tok_1", subscription: "sub_9" });
    expect(paidSession({ ...ok, status: "open" })).toBeUndefined();
    expect(paidSession({ ...ok, payment_status: "unpaid" })).toBeUndefined();
    expect(paidSession({ ...ok, metadata: { source: "donate-page" } })).toBeUndefined();
    expect(paidSession({ ...ok, client_reference_id: null })).toBeUndefined();
    expect(paidSession(null)).toBeUndefined();
  });

  test("Pro ends only on a final subscription status", () => {
    expect(subscriptionEnded({ status: "canceled" })).toBe(true);
    expect(subscriptionEnded({ status: "unpaid" })).toBe(true);
    expect(subscriptionEnded({ status: "active" })).toBe(false);
    expect(subscriptionEnded({ status: "past_due" })).toBe(false);
    expect(subscriptionEnded(null)).toBe(false);
  });

  test("only Stripe's own checkout host is followed", () => {
    expect(stripeCheckout("https://checkout.stripe.com/c/pay/cs_1")).toBe("https://checkout.stripe.com/c/pay/cs_1");
    expect(stripeCheckout("https://evil.example/c")).toBeUndefined();
  });
});

describe("Watch emails with Pro", () => {
  const base = {
    lang: "en" as const,
    place: "1 Main St",
    stop: "https://pier.nyc/mail/unsubscribe?u=t",
    page: "https://pier.nyc/b/1",
  };
  test("the free footer offers Pro; the paid one has a manage link instead", () => {
    const free = watchFooter({ ...base, pro: "https://pier.nyc/watch/pro?u=t" });
    expect(free.links[0]).toEqual([
      "Get them the next morning with Pro, $12 a month",
      "https://pier.nyc/watch/pro?u=t",
    ]);
    const paid = watchFooter({ ...base, manage: MANAGE });
    expect(paid.links.map(([l]) => l)).toEqual(["Stop watching", "Change building", "Manage Pro"]);
    expect(paid.lines[0]).toContain("With Pro");
    expect(watchFooter(base).links.map(([l]) => l)).toEqual(["Stop watching", "Change building"]);
  });

  test("a daily email for a hearing alone goes a week before and the day before, not every day", () => {
    const input = (today: string): DigestInput => ({
      lang: "en",
      place: "1 Main St",
      page: base.page,
      today,
      records: [],
      hearings: [{ date: "2026-12-20", id: "123", detail: null }],
      open: null,
      footer: watchFooter(base),
      remind: PRO_REMIND,
    });
    expect(digest(input("2026-12-13"))).toBeDefined();
    expect(digest(input("2026-12-14"))).toBeUndefined();
    expect(digest(input("2026-12-19"))).toBeDefined();
    // Weekly emails keep the two-week rule.
    const { remind: _r, ...weekly } = input("2026-12-14");
    expect(digest(weekly)).toBeDefined();
  });
});
