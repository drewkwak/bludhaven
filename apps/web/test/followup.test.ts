import { describe, expect, test } from "bun:test";
import { followUp, placeOf } from "../src/lib/followup";
import type { Places } from "../src/lib/data";

const places = {
  tract: {},
  borough: { "3": ["Brooklyn", -73.95, 40.65] },
  nta: {
    BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.94, 40.68],
    BK0302: ["Bedford-Stuyvesant (East)", "Brooklyn", -73.92, 40.685],
    BK0401: ["Bushwick (West)", "Brooklyn", -73.92, 40.7],
    BK0402: ["Bushwick (East)", "Brooklyn", -73.91, 40.69],
  },
  zip: {},
} as unknown as Places;

describe("a follow-up is read against the question before it", () => {
  const first = "is crime going up in bed stuy";
  const ctx = { q: first, place: placeOf(first, places) };
  test("the last question's place, by name", () => {
    expect(ctx.place).toMatch(/^Bedford-Stuyvesant/);
  });
  test("a follow-up with no place is about that place, and says so", () => {
    const f = followUp("what sort of crimes?", ctx, places);
    expect(f.q).toBe(`what sort of crimes in ${ctx.place}`);
    expect(f.about).toBe(ctx.place);
    expect(followUp("where did the murders happen", ctx, places).q).toBe(
      `where did the murders happen in ${ctx.place}`,
    );
  });
  test("a follow-up that names its own place is left as typed", () => {
    expect(followUp("rats in Bushwick", ctx, places)).toEqual({ q: "rats in Bushwick" });
    expect(followUp("noise near 350 5th Ave", ctx, places)).toEqual({ q: "noise near 350 5th Ave" });
  });
  test('"what about Bushwick" asks the last question for Bushwick', () => {
    expect(followUp("what about Bushwick?", ctx, places).q).toBe("is crime going up in Bushwick");
    expect(followUp("and bushwick", ctx, places).q).toBe("is crime going up in bushwick");
  });
  test("with no place before, the follow-up is the question as typed", () => {
    expect(followUp("what sort of crimes", { q: "is crime going up" }, places)).toEqual({ q: "what sort of crimes" });
  });
});
