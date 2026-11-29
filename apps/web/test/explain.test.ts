import { describe, expect, test } from "bun:test";
import { factsOf, plain, WHY_Q } from "../src/ask/explainFacts";
import type { PlaceView } from "../src/features/dossier/types";
import { asksWhy } from "../src/lib/askLocal";

const view = (over: Partial<PlaceView> = {}): PlaceView => ({
  kind: "nta",
  id: "QN0161",
  name: "Sunnyside Yards (North)",
  parents: [],
  children: [{ kind: "tract", id: "36081017901", name: "Census tract 179.01", rent: { v: 3100, m: 2400, top: false } }],
  rent: {
    level: "nta",
    baseYear: 2010,
    points: [{ year: 2024, period: "2020–24", v: 3100, m: 2400, top: false }],
    source: "ACS",
    refreshed: null,
    compare: [{ key: "typical", label: "Typical", values: [1650] }],
  },
  events: [],
  lots: null,
  buildingsRefreshed: null,
  ...over,
});

describe("why a place stands where it does", () => {
  test("why-questions, and only those", () => {
    for (const q of [
      "why is sunnyside yard (north) so expensive?",
      "How come rents are high in Tribeca?",
      "what makes Astoria so noisy",
      "Why does Bushwick have so many rats?",
    ]) {
      expect(WHY_Q.test(q), q).toBe(true);
      expect(asksWhy(q), q).toBe(true);
    }
    for (const q of ["top 10 most expensive neighborhoods", "rent in Astoria", "which neighborhoods are gentrifying"])
      expect(WHY_Q.test(q), q).toBe(false);
  });

  test("a non-residential area with a wide margin says so before any cause", () => {
    const f = factsOf(view(), {
      pop: { e: 41, m: 60 },
      homes: { e: 12, m: 15 },
      renters: { e: 9, m: 12 },
      income: { e: null, m: null },
    });
    expect(f[0]).toContain("non-residential");
    expect(f.join("\n")).toContain("±$2,400");
    expect(f.join("\n")).toContain("unreliable");
    expect(f.join("\n")).toContain("Renter households (ACS): 9 ±12");
    expect(f.join("\n")).toContain("typical neighborhood in the city: $1,650");
  });

  test("a residential place with a tight margin carries no warning", () => {
    const f = factsOf(
      view({
        id: "QN0101",
        name: "Astoria (North)",
        rent: {
          level: "nta",
          baseYear: 2010,
          points: [{ year: 2024, period: "2020–24", v: 2100, m: 80, top: false }],
          source: "ACS",
          refreshed: null,
        },
      }),
      null,
    );
    expect(f.join("\n")).not.toMatch(/non-residential|unreliable/);
  });

  test("a model reply loses links and markup", () => {
    expect(plain("**Few homes.** See https://example.com <b>now</b>")).toBe("Few homes. See now");
  });
});
