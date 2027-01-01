import { describe, expect, test } from "bun:test";
import { checkHeadline, fillHeadline } from "@bludhaven/schema";
import { admit, costOf, dayShare, LIMITS, nyDay, POOL, split, unitsFor } from "../src/ask/budget";
import { metered, OverBudget, replyCost, worstCost } from "../src/ask/meter";
import { paidOf, sign, verify } from "../src/ask/stripe";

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
    expect(admit(LIMITS, { ...base, session: { spent: 0, questions: LIMITS.sessionQuestions } }, 30)).toEqual({ ok: false, reason: "session" });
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

describe("shared question pool", () => {
  const base = { month: 0, monthBeforeToday: 0, day: 0, session: { spent: 0, questions: 0 }, ip: { spent: 0, questions: 0 } };
  test("an empty pool turns every model question away, before any other cap", () => {
    expect(admit(LIMITS, { ...base, pool: 0 }, 30)).toEqual({ ok: false, reason: "empty" });
    expect(admit(LIMITS, { ...base, month: 15, pool: 0 }, 30)).toEqual({ ok: false, reason: "empty" });
    expect(admit(LIMITS, { ...base, pool: unitsFor(LIMITS.ceiling) }, 30)).toEqual({ ok: true });
  });
  // Model check (TLA-ts): two questions each held one pool question and then drew their real
  // cost, which took the pool below zero. A question now needs the pool to cover its worst case.
  test("the pool must cover a question's worst case, so questions at once can't overdraw it", () => {
    expect(admit(LIMITS, { ...base, pool: unitsFor(LIMITS.ceiling) - 1 }, 30)).toEqual({ ok: false, reason: "empty" });
    expect(admit(LIMITS, { ...base, pool: unitsFor(LIMITS.deepCeiling) - 1 }, 30, LIMITS.deepCeiling)).toEqual({ ok: false, reason: "empty" });
  });
  test("free answers draw nothing; a model answer draws at least one; a long one draws its cost", () => {
    expect(unitsFor(0)).toBe(0);
    expect(unitsFor(0.00008)).toBe(1);
    expect(unitsFor(POOL.question)).toBe(1);
    expect(unitsFor(0.0026)).toBe(6);
  });
  test("a contribution shows its split, and the parts add up", () => {
    const x = split(5);
    expect(x.fee).toBe(0.45);
    expect(x.site).toBe(1.14);
    expect(x.questionsUsd).toBe(3.41);
    expect(x.questions).toBe(6820);
    expect(x.fee + x.site + x.questionsUsd).toBeCloseTo(5, 2);
    expect(split(0.2).questions).toBe(0);
  });
});

describe("Stripe webhook", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_1", object: "checkout.session", payment_status: "paid", amount_total: 500, currency: "usd" } } });
  test("accepts Stripe's signature and nothing else", async () => {
    const t = 1_764_000_000;
    const v1 = await sign(secret, t, body);
    expect(await verify(`t=${t},v1=${v1}`, body, secret, t * 1000)).toBe(true);
    expect(await verify(`t=${t},v0=bad,v1=${v1}`, body, secret, t * 1000)).toBe(true);
    expect(await verify(`t=${t},v1=${v1}`, body.replace("500", "50000"), secret, t * 1000)).toBe(false);
    expect(await verify(`t=${t},v1=${v1}`, body, "whsec_other", t * 1000)).toBe(false);
    expect(await verify(`t=${t},v1=${v1}`, body, secret, (t + 301) * 1000)).toBe(false);
    expect(await verify(null, body, secret)).toBe(false);
  });
  test("credits only paid US dollar sessions", () => {
    expect(paidOf(JSON.parse(body))).toEqual({ id: "cs_1", cents: 500 });
    const o = (patch: object) => ({ type: "checkout.session.completed", data: { object: { ...JSON.parse(body).data.object, ...patch } } });
    expect(paidOf(o({ payment_status: "unpaid" }))).toBeUndefined();
    expect(paidOf(o({ currency: "eur" }))).toBeUndefined();
    expect(paidOf({ type: "charge.refunded", data: { object: {} } })).toBeUndefined();
  });
});

// Model check (TLA-ts): a deep question's real cost passed what it reserved and took the month over
// its cap, and a loop that failed part way settled at less than it spent. The meter holds each
// question's calls to its reservation and counts every call that ran.
describe("spend meter", () => {
  const model = "meta/muse-ember-1.0";
  const reply = (inTokens: number, out: number) => ({ choices: [], usage: { prompt_tokens: inTokens, completion_tokens: out } });
  const input = { messages: [{ role: "user", content: "x".repeat(400) }], max_completion_tokens: 1500 };
  test("counts what each call cost", async () => {
    const m = metered(async () => reply(1000, 200), 0.01);
    await m.run(model, input);
    await m.run(model, input);
    expect(m.spent()).toBeCloseTo(2 * costOf(model, { in: 1000, out: 200 }), 12);
  });
  test("refuses a call whose worst case could pass the reservation", async () => {
    const budget = worstCost(model, input) * 1.5;
    const m = metered(async () => reply(1000, 1500), budget);
    await m.run(model, input);
    const err = await m.run(model, input).then(() => undefined, (e: unknown) => e);
    expect(err).toBeInstanceOf(OverBudget);
    expect(m.spent()).toBeLessThanOrEqual(budget);
  });
  test("a call that fails is booked at its worst case", async () => {
    const m = metered(async () => { throw new Error("gateway timeout"); }, 0.01);
    await m.run(model, input).catch(() => undefined);
    expect(m.spent()).toBe(worstCost(model, input));
  });
  test("a reused reply carries no token counts and costs nothing", () => {
    expect(replyCost(model, { choices: [] })).toBe(0);
  });
});
