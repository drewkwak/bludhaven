import { describe, expect, test } from "bun:test";
import { centsOf, checkoutForm, giftOf, stripeCheckoutUrl, usdLabel } from "../src/features/money/gift";
import { moneyFrom } from "../src/features/money/config";
import { donateAsked } from "../src/lib/donateAsked";

describe("donate amounts", () => {
  test("typed dollars become whole cents in range", () => {
    expect(centsOf("25")).toBe(2500);
    expect(centsOf("$12.50")).toBe(1250);
    expect(centsOf("1,000")).toBe(100000);
    expect(centsOf("0.50")).toBeUndefined();
    expect(centsOf("5001")).toBeUndefined();
    expect(centsOf("12.345")).toBeUndefined();
    expect(centsOf("ten")).toBeUndefined();
    expect(centsOf("")).toBeUndefined();
  });
  test("a request body is checked", () => {
    expect(giftOf({ cents: 2500, every: "once" })).toEqual({ cents: 2500, every: "once" });
    expect(giftOf({ cents: 2500, every: "month" })).toEqual({ cents: 2500, every: "month" });
    expect(giftOf({ cents: 25.5, every: "once" })).toBeUndefined();
    expect(giftOf({ cents: 50, every: "once" })).toBeUndefined();
    expect(giftOf({ cents: 2500, every: "year" })).toBeUndefined();
    expect(giftOf(null)).toBeUndefined();
    expect(giftOf("2500")).toBeUndefined();
  });
  test("labels", () => {
    expect(usdLabel(2500)).toBe("$25");
    expect(usdLabel(1250)).toBe("$12.50");
    expect(usdLabel(100000)).toBe("$1,000");
  });
});

describe("the Checkout Session request", () => {
  const o = { origin: "https://example.org", prefix: "", locale: "en" as const, name: "Donation to Site" };
  test("one time: a payment with Stripe's Donate button", () => {
    const f = checkoutForm({ cents: 2500, every: "once" }, o);
    expect(f.get("mode")).toBe("payment");
    expect(f.get("submit_type")).toBe("donate");
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe("2500");
    expect(f.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(f.has("line_items[0][price_data][recurring][interval]")).toBe(false);
    expect(f.get("success_url")).toBe("https://example.org/donate?thanks=once");
    expect(f.get("cancel_url")).toBe("https://example.org/donate");
  });
  test("monthly: a subscription, without submit_type (Stripe refuses it there)", () => {
    const f = checkoutForm({ cents: 1000, every: "month" }, { ...o, prefix: "/es", locale: "es" });
    expect(f.get("mode")).toBe("subscription");
    expect(f.has("submit_type")).toBe(false);
    expect(f.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect(f.get("locale")).toBe("es");
    expect(f.get("success_url")).toBe("https://example.org/es/donate?thanks=month");
  });
  test("only Stripe's Checkout host is followed", () => {
    expect(stripeCheckoutUrl("https://checkout.stripe.com/c/pay/cs_test_a1")).toBe(
      "https://checkout.stripe.com/c/pay/cs_test_a1",
    );
    expect(stripeCheckoutUrl("https://evil.example/c/pay")).toBeUndefined();
    expect(stripeCheckoutUrl("https://checkout.stripe.com.evil.example/x")).toBeUndefined();
    expect(stripeCheckoutUrl(undefined)).toBeUndefined();
  });
});

describe("which way the page takes a gift", () => {
  test("a Stripe key wins; a payment link alone falls back to it; neither hides Donate", () => {
    expect(moneyFrom({ STRIPE_SECRET_KEY: "k", ASK_SUPPORT_URL: "https://pay.example/x" }).donate).toBe("checkout");
    expect(moneyFrom({ ASK_SUPPORT_URL: "https://pay.example/x" }).donate).toBe("link");
    expect(moneyFrom({}).donate).toBeUndefined();
  });
  test("the key itself never reaches the page", () => {
    expect(JSON.stringify(moneyFrom({ STRIPE_SECRET_KEY: "sk_live_secret" }))).not.toContain("sk_");
  });
});

describe("searches for the donate page", () => {
  test.each([
    "donate",
    "Donate?",
    "how do I donate to Pier",
    "support this site",
    "donations",
    "donar",
    "¿Cómo puedo donar a Pier?",
    "hacer una donación",
  ])("%s", (q) => expect(donateAsked(q)).toBe(true));
  test.each([
    "donate clothes near me",
    "where to donate furniture",
    "donate blood brooklyn",
    "tech support",
    "child support office",
    "donde donar ropa",
  ])("not %s", (q) => expect(donateAsked(q)).toBe(false));
});

describe("what the donate page says about the site", () => {
  test("counts named, live datasets and lists the newest first", async () => {
    const { factsOf } = await import("../src/features/money/gift");
    const names: Record<string, string> = { hpd: "HPD violations", "311": "311 complaints", old: "Old one" };
    const f = factsOf(
      {
        hpd: { refreshed_at: "2026-12-03T10:00:00Z" },
        "311": { refreshed_at: "2026-12-03T12:00:00Z" },
        old: { refreshed_at: "2026-12-01T12:00:00Z", paused: true },
        footprints: { refreshed_at: "2026-12-03T13:00:00Z" },
        geo: { refreshed_at: "2026-12-03T14:00:00Z" },
      },
      (id) => names[id],
    );
    expect(f.datasets).toBe(2);
    expect(f.latest).toBe("2026-12-03T12:00:00Z");
    expect(f.recent.map((r) => r.name)).toEqual(["311 complaints", "HPD violations"]);
  });
});

describe("the city as dots", () => {
  test("one cell per grid square, named by neighborhood, nearest the Battery first", async () => {
    const { cityDots } = await import("../src/features/money/gift");
    const d = cityDots(
      {
        a: ["1", "MN01", "Manhattan", -74.013, 40.704],
        b: ["2", "MN01", "Manhattan", -74.0131, 40.7041], // same square as a
        c: ["3", "BK09", "Brooklyn", -73.95, 40.68],
        bad: ["4", "BK09", "Brooklyn", "x", 40.6],
      },
      { MN01: ["Financial District"], BK09: ["Crown Heights"] },
    );
    const cells = d.cells.split(" ");
    expect(cells).toHaveLength(2);
    expect(d.ntas).toEqual(["Financial District", "Crown Heights"]);
    expect(cells[0]!.endsWith(".0")).toBe(true);
    expect(cells[1]!.endsWith(".1")).toBe(true);
    const [c, r] = cells[1]!.split(".").map(Number);
    expect(d.w).toBeGreaterThan(c!);
    expect(d.h).toBeGreaterThan(r!);
  });

  test("the lit share grows with the amount and stops at all of it", async () => {
    const { litShare } = await import("../src/features/money/gift");
    expect(litShare(0)).toBe(0);
    expect(litShare(500)).toBeGreaterThan(0.2);
    expect(litShare(2500)).toBe(0.5);
    expect(litShare(10000)).toBe(1);
    expect(litShare(500000)).toBe(1);
  });
});
