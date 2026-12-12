import { describe, expect, test } from "bun:test";
import type { ChainStep } from "@bludhaven/schema";
import { cityRate, linkWord, pickGrain, runChain, shownRows, valueOf, zipBoro, ntaBoro, type ChainArea, type ChainCol, type ChainOut, type ChainRow, type Link } from "../src/lib/chain";
import type { Places } from "../src/lib/data";
import { frameBox } from "../src/lib/chainBox";
import { mapDigits, scatterOf } from "../src/lib/chainScatter";

describe("chain", () => {
  const areas: ChainArea[] = Array.from({ length: 40 }, (_, i) => ({
    id: `z${String(i).padStart(2, "0")}`,
    name: `Area ${i}`,
    boro: i < 20 ? "36047" : "36061",
    pop: i === 0 ? 900 : 10000 + i * 100,
    homes: 4000,
    km2: 2,
  }));
  const rats: ChainCol = {
    label: "Rats",
    unit: "count",
    base: "raw",
    year: 2026,
    dataset: "rodents",
    values: Object.fromEntries(areas.map((a, i) => [a.id, i * 3])),
  };
  const heat: ChainCol = {
    label: "Heat",
    unit: "count",
    base: "res",
    year: 2025,
    dataset: "hpd",
    values: Object.fromEntries(
      areas.map((a, i) => [a.id, (i < 20 ? 1000 + i * 50 : 3000 - (i - 20) * 40) * ((a.pop ?? 0) / 10000)]),
    ),
  };
  /** The value, or a failed test. */
  function must<T>(x: T | undefined | null): T {
    if (x == null) throw new Error("missing");
    return x;
  }
  const run = (steps: ChainStep[], cols: ChainCol[]) =>
    runChain({ grain: "zip", areas, steps: steps.map((step, j) => ({ step, col: must(cols[j]) })) });
  const step = (s: Partial<ChainStep> & Pick<ChainStep, "measure">): ChainStep => ({ norm: "d", keep: "show", ...s });

  describe("the stack's plates", () => {
    test("each area says how many steps it got through, in order", () => {
      const o = run(
        [
          step({ measure: { dataset: "rodents" }, norm: "raw", keep: "ge", value: 60 }),
          step({ measure: { dataset: "hpd" }, keep: "above" }),
        ],
        [rats, heat],
      );
      const by = new Map(o.rows.map((r) => [r.id, r.through]));
      expect(by.get("z05")).toBe(0);
      expect(o.rows.filter((r) => r.through >= 1).length).toBe(must(o.steps[0]).left);
      expect(o.rows.filter((r) => r.through >= 2).length).toBe(o.kept);
      expect(o.rows.every((r) => r.kept === (r.through === 2))).toBe(true);
    });
  });

  describe("chain values", () => {
    test("rates need a big enough base", () => {
      expect(valueOf(must(areas[1]), 50, "res", "zip")).toBeCloseTo((50 * 10000) / 10100);
      expect(valueOf(must(areas[0]), 50, "res", "zip")).toBeNull();
      expect(valueOf(must(areas[0]), 50, "res", "nta")).toBeCloseTo((50 * 10000) / 900);
      expect(valueOf(must(areas[0]), 50, "raw", "zip")).toBe(50);
      expect(valueOf(must(areas[0]), null, "raw", "zip")).toBeNull();
    });
    test("a business district has no rate per resident", () => {
      const a = { ...must(areas[1]), busy: true };
      expect(valueOf(a, 50, "res", "zip")).toBeNull();
      expect(valueOf(a, 50, "homes", "zip")).not.toBeNull();
    });
    test("any and none only read areas that carry a value", () => {
      const parks = areas.map((a, i) => (i < 3 ? { ...a, pop: 0 } : a));
      const col: ChainCol = { ...heat, values: Object.fromEntries(areas.map((a, i) => [a.id, i < 5 ? 0 : 10])) };
      const o = runChain({
        grain: "zip",
        areas: parks,
        steps: [{ step: step({ measure: { dataset: "hpd" }, keep: "none" }), col }],
      });
      expect(o.kept).toBe(2);
    });
    test("the city rate pools records over bases", () => {
      const two = areas.slice(1, 3);
      const col: ChainCol = { ...heat, values: { [must(two[0]).id]: 100, [must(two[1]).id]: 300 } };
      const v = two.map((a) => valueOf(a, col.values[a.id], "res", "zip"));
      expect(cityRate(two, col, "res", v)).toBeCloseTo((400 * 10000) / (10100 + 10200));
      expect(cityRate(two, col, "raw", [100, 300])).toBe(200);
      // A value the source gives for the whole city (the Census's median income) is the city's figure,
      // not a median of the areas' medians (QA-410).
      const income = { ...col, unit: "value" as const, base: "raw" as const, city: 80890 };
      expect(cityRate(two, income, "raw", [90000, 95000])).toBe(80890);
    });
  });

  describe("runChain", () => {
    const steps = [
      step({ measure: { dataset: "rodents", cat: "food-and-beverage-business" }, keep: "ge", value: 90 }),
      step({ measure: { dataset: "hpd" } }),
    ];
    const out = run(steps, [rats, heat]);
    test("keeps the areas that pass and sorts them first", () => {
      expect(out.kept).toBe(10);
      expect(out.rows.slice(0, 10).every((r) => r.kept)).toBe(true);
      expect(must(out.rows[0]).id).toBe("z39");
      expect(must(out.steps[0]).left).toBe(10);
    });
    test("the link reads every area, not only the set", () => {
      const l = must(out.links[0]);
      expect(l.n).toBe(39);
      expect(l.boros.map((b) => b.boro)).toEqual(["36047", "36061"]);
      expect(must(l.boros[0]).rho).toBeGreaterThan(0.9);
      expect(must(l.boros[1]).rho).toBeLessThan(-0.9);
      expect(must(out.steps[1]).small).toBe(1);
    });
    test("an any that keeps every area runs as above the city rate", () => {
      const first = step({ measure: { dataset: "rodents" }, keep: "ge", value: 30 });
      const o = run([first, step({ measure: { dataset: "hpd" }, keep: "any" })], [rats, heat]);
      expect(must(o.steps[1]).upgraded).toBe("any");
      expect(must(o.steps[1]).keep).toBe("above");
      expect(must(o.steps[0]).left).toBe(30);
      expect(o.kept).toBe(20);
    });
    test("top keeps n by rank", () => {
      const o = run([step({ measure: { dataset: "hpd" }, keep: "top", value: 5 })], [heat]);
      expect(o.kept).toBe(5);
      expect(o.links).toEqual([]);
    });
    test("a step is never compared with the areas it picked itself", () => {
      const first = step({ measure: { dataset: "rodents" }, keep: "ge", value: 90 });
      const o = run([first, step({ measure: { dataset: "hpd" }, keep: "above" })], [rats, heat]);
      expect(must(o.links[0]).of).toBe(10);
      expect(must(o.links[0]).ratio).toBeGreaterThan(1);
    });
    test("with no rule set there is no rest to compare, so no ratio (QA-498)", () => {
      // One area has no rat number: out from the start, it never counts as the rest.
      const gap: ChainCol = { ...rats, values: { ...rats.values, z39: null } };
      const o = run([step({ measure: { dataset: "rodents" } }), step({ measure: { dataset: "hpd" } })], [gap, heat]);
      expect(must(o.links[0]).of).toBe(o.eligible);
      expect(must(o.links[0]).ratio).toBeNull();
    });
    test("same source is flagged", () => {
      const o = run([must(steps[1]), step({ measure: { dataset: "hpd", cat: "heat" } })], [heat, heat]);
      expect(o.sameSource).toBe(true);
    });
  });

  describe("words and levels", () => {
    test("link words", () => {
      expect(linkWord(0.9, 10)).toBe("too_few");
      expect(linkWord(0.15, 100, [0.01, 0.3])).toBe("none");
      expect(linkWord(0.3, 30, [-0.05, 0.6])).toBe("none");
      expect(linkWord(0.31, 174, [0.16, 0.45])).toBe("weak");
      expect(linkWord(-0.5, 174, [-0.6, -0.38])).toBe("moderate");
      expect(linkWord(0.7, 174, [0.6, 0.78])).toBe("strong");
    });
    test("pickGrain", () => {
      const s = (...g: ("tract" | "nta" | "zip")[]) => new Set(g);
      expect(pickGrain([s("tract"), s("nta", "tract")])).toBe("nta");
      expect(pickGrain([s("zip"), s("tract", "nta", "zip")])).toBe("zip");
      expect(pickGrain([s("zip"), s("tract")])).toBeUndefined();
      expect(pickGrain([s("tract", "zip"), s("tract")], "tract")).toBe("tract");
      expect(pickGrain([s("zip"), s("zip", "nta")], "nta")).toBe("zip");
    });
    test("boroughs", () => {
      expect(zipBoro("11211")).toBe("36047");
      expect(zipBoro("10001")).toBe("36061");
      expect(zipBoro("11375")).toBe("36081");
      expect(zipBoro("10301")).toBe("36085");
      expect(zipBoro("10451")).toBe("36005");
      expect(ntaBoro("QN0101")).toBe("36081");
    });
  });

  describe("a borough's stack against the city", () => {
    test("above the city median reads the whole city, not the borough's own areas", () => {
      const rent: ChainCol = {
        label: "Rent",
        unit: "value",
        base: "raw",
        year: 2024,
        dataset: "rent",
        values: Object.fromEntries(areas.map((a, i) => [a.id, i < 20 ? 1000 + i * 10 : 3000 + i * 10])),
      };
      const second = areas.filter((a) => a.boro === "36061");
      const steps = [{ step: step({ measure: { dataset: "rent" }, keep: "above" }), col: rent }];
      const own = runChain({ grain: "zip", areas: second, steps });
      const city = runChain({ grain: "zip", areas: second, steps, cityAreas: areas });
      // Against its own median half the borough is "above"; against the city all of it is.
      expect(own.kept).toBe(10);
      expect(city.kept).toBe(20);
    });
  });

  describe("one layer that keeps none (QA-463)", () => {
    test("every area is listed by it instead of an empty map", () => {
      const col: ChainCol = { ...heat, values: Object.fromEntries(areas.map((a) => [a.id, 0])) };
      const one = runChain({ grain: "zip", areas, steps: [{ step: step({ measure: { dataset: "hpd" }, keep: "above" }), col }] });
      expect(one.kept).toBe(0);
      expect(shownRows(one, 0)).toHaveLength(one.eligible);
      expect(one.eligible).toBe(39);
      const two = runChain({
        grain: "zip",
        areas,
        steps: [
          { step: step({ measure: { dataset: "hpd" }, keep: "above" }), col },
          { step: step({ measure: { dataset: "rodents" } }), col: rats },
        ],
      });
      expect(shownRows(two, 0)).toHaveLength(0);
    });
  });
});

describe("chain-box", () => {
  const places: Pick<Places, "bbox"> = {
    bbox: { "nta:A": [-74, 40.6, -73.9, 40.7], "nta:B": [-73.8, 40.8, -73.7, 40.9] },
  };
  const scope: [number, number, number, number] = [-74.3, 40.5, -73.7, 40.9];

  describe("the box a stack frames", () => {
    test("the matches together, never the whole scope (QA-501)", () => {
      expect(frameBox(scope, places, ["nta:A", "nta:B"])).toEqual([-74, 40.6, -73.7, 40.9]);
    });
    test("one area picked (QA-500)", () => {
      expect(frameBox(scope, places, ["nta:A"])).toEqual([-74, 40.6, -73.9, 40.7]);
    });
    test("areas with no box on file keep the scope", () => {
      expect(frameBox(scope, places, ["tract:1"])).toEqual(scope);
      expect(frameBox(scope, places, [])).toEqual(scope);
    });
  });
});

describe("chain-scatter", () => {
  const row = (id: string, a: number, b: number, kept: boolean): ChainRow => ({
    id,
    name: id,
    boro: "1",
    vals: [a, b],
    kept,
    through: kept ? 2 : 0,
  });
  const out = (rows: ChainRow[]): ChainOut => ({
    grain: "zip",
    steps: [],
    rows,
    kept: rows.filter((r) => r.kept).length,
    eligible: rows.length,
    links: [],
    sameSource: false,
  });
  const link: Link = { step: 1, rho: 0.5, n: 3, word: "moderate", boros: [], of: 1, above: 1, ratio: null };

  describe("scatterOf", () => {
    test("marks the areas that pass every layer when the layers cut some", () => {
      const d = scatterOf(
        {
          grain: "zip",
          out: out([row("a", 1, 2, true), row("b", 3, 1, false), row("c", 2, 3, false)]),
          labels: ["Rats", "Heat"],
        },
        link,
      );
      expect(d?.points.filter((p) => p.on === true).map((p) => p.id)).toEqual(["a"]);
    });
    test("marks none when every area passes", () => {
      const d = scatterOf(
        { grain: "zip", out: out([row("a", 1, 2, true), row("b", 3, 1, true)]), labels: ["Rats", "Heat"] },
        link,
      );
      expect(d?.points.some((p) => p.on === true)).toBe(false);
    });
  });

  describe("mapDigits", () => {
    test("rates in the hundreds read whole; small rates keep a decimal; counts are whole", () => {
      expect(mapDigits(false, [185, 332.4, 443.9, 12])).toBe(0);
      expect(mapDigits(false, [1.4, 3.2, 150])).toBe(1);
      expect(mapDigits(true, [1.4, 3.2])).toBe(0);
    });
  });
});
