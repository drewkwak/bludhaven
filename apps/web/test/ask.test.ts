import { describe, expect, test } from "bun:test";
import { checkHeadline, fillHeadline } from "@bludhaven/schema";
import { admit, costOf, dayShare, LIMITS, nyDay } from "../src/ask/budget";

describe("headline templates", () => {
  test("slots only, no numbers", () => {
    expect(checkHeadline("{value} median rent in {place}, {period}.")).toBeUndefined();
    expect(checkHeadline("About 48 shops in {place}.")).toContain("number");
    expect(checkHeadline("Rent doubled in {place}.")).toContain("number word");
    expect(checkHeadline("{value} complaints in {place} in 2023.", [2023])).toBeUndefined();
    expect(checkHeadline("{secret} in {place}")).toContain("unknown slot");
    expect(fillHeadline("{value} in {place}", { value: "$1,850", place: "Bushwick" })).toBe("$1,850 in Bushwick");
  });
});

describe("spend cap", () => {
  const base = { month: 0, monthBeforeToday: 0, day: 0, session: { spent: 0, questions: 0 }, ip: { spent: 0, questions: 0 } };
  test("day share spreads what is left", () => {
    expect(dayShare(LIMITS, 5, 10)).toBe(1);
  });
  test("month cap is hard", () => {
    expect(admit(LIMITS, { ...base, month: 14.995 }, 3)).toEqual({ ok: false, reason: "month" });
  });
  test("one session cannot take the day", () => {
    expect(admit(LIMITS, { ...base, session: { spent: 0, questions: 20 } }, 30)).toEqual({ ok: false, reason: "session" });
    expect(admit(LIMITS, { ...base, ip: { spent: 0.2, questions: 3 } }, 30)).toEqual({ ok: false, reason: "ip" });
    expect(admit(LIMITS, base, 30)).toEqual({ ok: true });
  });
  test("costs", () => {
    expect(costOf("@cf/cloudflare/clef-flash", { in: 2000, out: 0 })).toBeCloseTo(0.000076, 8);
    expect(costOf("meta/muse-ember-1.0", { in: 6000, cached: 4000, out: 1000 })).toBeCloseTo(0.000716, 8);
  });
  test("New York days", () => {
    expect(nyDay(Date.UTC(2026, 11, 1, 3)).day).toBe("2026-11-30");
  });
});
