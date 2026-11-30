import { describe, expect, test } from "bun:test";
import { httpsLink, insuranceReason, lineFromDecision, moneyFrom, plainText } from "../src/features/money/config";

describe("money config (ADR 0030)", () => {
  test("everything is off until set", () => {
    expect(moneyFrom({})).toEqual({});
    expect(moneyFrom({ SPONSOR_TEXT: "Movers", SPONSOR_URL: "" })).toEqual({});
    expect(moneyFrom({ INSURANCE_NAME: "Acme" })).toEqual({});
  });

  test("a direct sponsor wins over the network; the network needs a real slug", () => {
    expect(
      moneyFrom({
        SPONSOR_TEXT: "Union movers in Brooklyn",
        SPONSOR_URL: "https://movers.example/",
        ETHICALADS_PUBLISHER: "bludhaven",
      }).sponsor,
    ).toEqual({ kind: "direct", text: "Union movers in Brooklyn", url: "https://movers.example/" });
    expect(moneyFrom({ ETHICALADS_PUBLISHER: "bludhaven" }).sponsor).toEqual({ kind: "network" });
    expect(moneyFrom({ ETHICALADS_PUBLISHER: "bad slug!" }).sponsor).toBeUndefined();
  });

  test("Chip in and the insurance referral take https links only", () => {
    const m = moneyFrom({
      ASK_SUPPORT_URL: "https://pay.example/x",
      INSURANCE_NAME: "Acme Insurance",
      INSURANCE_URL: "https://ins.example/?ref=1",
    });
    expect(m.chipIn).toBe("https://pay.example/x");
    expect(m.insurance).toEqual({ name: "Acme Insurance", url: "https://ins.example/?ref=1" });
    expect(moneyFrom({ ASK_SUPPORT_URL: "http://pay.example/x" }).chipIn).toBeUndefined();
    expect(httpsLink("javascript:alert(1)")).toBeUndefined();
    expect(httpsLink('https://x.example/"><b>')).toBeUndefined();
  });

  test("sponsor words are one short plain line", () => {
    expect(plainText("  <b>Big</b>\n  sale ", 90)).toBe("bBig/b sale");
    expect(plainText("x".repeat(91), 90)).toBeUndefined();
  });

  test("the network's answer becomes one plain line; its HTML and images are dropped", () => {
    const d = {
      id: "x",
      body: "Ignored when copy is there",
      copy: { headline: "Open data, fast.", content: "Query NYC in SQL." },
      html: "<img src=x>",
      image: "https://media.example/a.png",
      link: "https://server.example/click/abc",
      view_url: "https://server.example/view/abc",
    };
    expect(lineFromDecision(d)).toEqual({
      text: "Open data, fast. Query NYC in SQL.",
      url: "https://server.example/click/abc",
      via: "EthicalAds",
      viewUrl: "https://server.example/view/abc",
    });
    expect(lineFromDecision({ body: "Only a body", link: "https://server.example/c" })?.text).toBe("Only a body");
    expect(lineFromDecision({ body: "No link" })).toBeUndefined();
    expect(lineFromDecision({ body: "Bad link", link: "javascript:x" })).toBeUndefined();
    expect(lineFromDecision(null)).toBeUndefined();
  });

  test("the insurance line says what the report found, and never that renters insurance covers floods", () => {
    expect(
      insuranceReason([
        { key: "hazard", title: "An immediately hazardous violation is open here: a fire safety hazard." },
      ]),
    ).toMatch(/after a fire/);
    const flood = insuranceReason([{ key: "flood", title: "This building is in the 100-year floodplain." }]);
    expect(flood).toMatch(/doesn't cover floods/);
    expect(insuranceReason([])).toMatch(/many leases ask for it/);
  });
});
