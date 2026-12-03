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

describe("the donate page's hologram", () => {
  test("the statue stands 93 m from the ground to the torch's flame", async () => {
    const { figureOf, pedestal } = await import("../src/features/money/liberty");
    const { readFileSync } = await import("node:fs");
    const bin = readFileSync(new URL("../src/features/money/statue.bin", import.meta.url));
    const figure = figureOf(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const base = pedestal();
    expect(figure.length % 6).toBe(0);
    expect(figure.length / 6).toBeGreaterThan(5000);
    expect(base.length % 6).toBe(0);
    const zs = (s: number[]) => s.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs(figure))).toBeCloseTo(93, 0);
    expect(Math.min(...zs(figure))).toBeGreaterThanOrEqual(47);
    expect(Math.min(...zs(base))).toBe(0);
    expect(Math.max(...zs(base))).toBeCloseTo(47, 5);
  });

  test("the skyline keeps downtown's towers, tallest first, in metres from the statue", async () => {
    const { skylineOf, downtownCells, LIBERTY } = await import("../src/features/money/liberty");
    const { footXY, FOOT_CELL_M, encodeRing } = await import("@bludhaven/schema/footprints");
    const [ix, iy] = downtownCells()[Math.floor(downtownCells().length / 2)]!;
    const corner = [ix * FOOT_CELL_M, iy * FOOT_CELL_M];
    const box = (x: number, y: number, s: number) => encodeRing([[x, y], [x + s, y], [x + s, y + s], [x, y + s]], [ix, iy]);
    const cell = {
      v: 1 as const,
      c: [ix, iy] as [number, number],
      b: [
        ["1", 1200, 0, [box(corner[0]! + 10, corner[1]! + 10, 30)]],
        ["2", 3000, 0, [box(corner[0]! + 100, corner[1]! + 100, 40)]],
        ["3", 150, 0, [box(corner[0]! + 200, corner[1]! + 200, 20)]],
      ] as [string, number, number, number[][]][],
    };
    const sky = skylineOf([cell]);
    expect(sky.map((t) => t[0])).toEqual([300, 120]);
    const [lx, ly] = footXY(LIBERTY.lon, LIBERTY.lat);
    expect(sky[0]![1]).toBe(Math.round(corner[0]! + 100 - lx));
    expect(sky[0]![2]).toBe(Math.round(corner[1]! + 100 - ly));
    expect(sky[0]!.length).toBe(9);
  });
});
