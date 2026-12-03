import { describe, expect, test } from "bun:test";
import {
  commonAsked,
  countStanding,
  measureTopic,
  readCount,
  PLACE_TOPICS,
  placeCall,
  placeReasons,
  placeTopicOf,
  placeVerdictOf,
  boroughNtas,
  readMeasure,
  standing,
  rentSide,
  versusCity,
} from "../src/lib/placeVerdict";
import { placeVerdictQuestion } from "../src/lib/askLocal";

// Twenty neighborhoods of 10,000 residents, 10 to 29 felonies each per 1,000, and one place at 40.
const rows = [...Array(20)]
  .map((_, i) => ({ id: `N${i}`, n: (10 + i) * 10, den: 10000 }))
  .concat([{ id: "BK0401", n: 400, den: 10000 }]);

test("a neighborhood judgment is read; ranks, buildings and trends are not (QA-48)", () => {
  expect(placeTopicOf("is bushwick safe")?.key).toBe("safety");
  expect(placeTopicOf("how safe is Astoria?")?.key).toBe("safety");
  expect(placeTopicOf("is mott haven dangerous")?.key).toBe("safety");
  expect(placeTopicOf("is it safe to walk in bed-stuy at night")?.key).toBe("safety");
  expect(placeTopicOf("is astoria noisy")?.key).toBe("noise");
  expect(placeTopicOf("is bushwick loud at night")).toBeUndefined();
  expect(placeTopicOf("does bed-stuy have rats")?.key).toBe("rats");
  expect(placeTopicOf("are there rats in astoria")?.key).toBe("rats");
  expect(placeTopicOf("restaurants with rats in bushwick")).toBeUndefined();
  // "Rats in X" is the rats verdict, not every inspection (place audit, cause G).
  expect(placeTopicOf("rats in mott haven")?.key).toBe("rats");
  expect(placeTopicOf("rat inspections in mott haven")).toBeUndefined();
  expect(placeTopicOf("mice in bay ridge")?.key).toBe("rats");
  expect(placeTopicOf("is bushwick expensive")?.key).toBe("rent");
  expect(placeTopicOf("how affordable is astoria?")?.key).toBe("rent");
  expect(placeTopicOf("most affordable neighborhoods")).toBeUndefined();
  expect(placeTopicOf("is it rent stabilized and affordable")).toBeUndefined();
  expect(placeTopicOf("safest neighborhoods for families")).toBeUndefined();
  expect(placeTopicOf("is 1 city point a safe building")).toBeUndefined();
  expect(placeTopicOf("restaurants in bushwick")).toBeUndefined();
  expect(placeVerdictQuestion("is crime going up in bushwick")).toBeUndefined();
});

test("a rate well above the typical neighborhood's and in the upper third counts against the place", () => {
  const m = readMeasure("nypd.felony", "serious crimes reported", rows, ["BK0401"])!;
  expect(m.rate).toBe(40);
  // The typical (median) neighborhood is 20 per 1,000.
  expect(m.city).toBe(20);
  expect(m.side).toBe("worse");
  expect(m.pct).toBe(100);
  expect(versusCity(m)).toMatch(/^about 2 times the typical neighborhood's rate of serious crimes reported$/);
  expect(standing(m)).toBe("the highest of 21 neighborhoods");
  const mid = readMeasure("nypd.felony", "serious crimes reported", rows, ["N15"])!;
  expect(standing(mid)).toBe("higher than 75% of 20 other neighborhoods");
  const low = readMeasure("nypd.felony", "serious crimes reported", rows, ["N0"])!;
  expect(low.side).toBe("better");
  expect(versusCity(low)).toMatch(/^under half the typical neighborhood's rate|^about \d+% fewer/);
  // A name covering two neighborhoods sums them.
  const two = readMeasure("nypd.felony", "serious crimes reported", rows, ["N0", "N1"])!;
  expect(two.n).toBe(210);
  expect(two.den).toBe(20000);
});

test("the call: one measure decides alone; with several, two leaning one way do", () => {
  const w = readMeasure("a", "a", rows, ["BK0401"])!;
  const b = readMeasure("b", "b", rows, ["N0"])!;
  const same = readMeasure("c", "c", rows, ["N10"])!;
  expect(same.side).toBe("same");
  expect(placeCall([w])).toBe("no");
  expect(placeCall([same])).toBe("typical");
  expect(placeCall([w, w, same])).toBe("no");
  expect(placeCall([w, b, same])).toBe("mixed");
  expect(placeCall([b, b, same])).toBe("yes");
  expect(placeCall([same, same])).toBe("typical");
  expect(placeReasons([w, same])).toMatch(/^about 2 times the typical neighborhood's rate of a per resident$/);
  expect(placeReasons([same])).toBe("about the typical neighborhood's rate of c per resident");
  // Far from the middle but not in the top third: said by where it stands, not as "2.6 times" beside "not clearly worse" (QA-284).
  const spread = [...Array.from({ length: 12 }, (_, i) => ({ id: `L${i}`, n: 10, den: 10000 })), ...Array.from({ length: 9 }, (_, i) => ({ id: `H${i}`, n: 100 + i * 10, den: 10000 }))];
  const far = readMeasure("r", "inspections that found rats", spread, ["H0"])!;
  expect(far.side).toBe("same");
  expect(far.ratio).toBeGreaterThan(1.25);
  expect(placeReasons([far])).toMatch(/^more inspections that found rats per resident than \d+% of 20 other neighborhoods, though not among the highest$/);
  // "Mixed" needs something on each side: one worse and two the same is a "no" (St. George, cause R).
  expect(placeCall([w, same, same])).toBe("no");
  // Praise needs two better measures; one quiet measure is "typical".
  expect(placeCall([b, same, same])).toBe("typical");
});

test("a place-verdict query names its topic and places", () => {
  expect(
    placeVerdictOf({
      op: "compare",
      entities: [
        { kind: "nta", id: "BK0401" },
        { kind: "nta", id: "BK0402" },
        { kind: "city", id: "nyc" },
      ],
      time: { kind: "latest" },
      norm: { kind: "per", denominator: "residents" },
      measures: [{ dataset: "nypd", cat: "felony" }, { dataset: "shootings" }],
    }),
  ).toEqual({ topic: "safety", ids: ["BK0401", "BK0402"] });
  expect(
    placeVerdictOf({
      op: "compare",
      entities: [
        { kind: "nta", id: "BK0401" },
        { kind: "nta", id: "BK0402" },
      ],
      time: { kind: "latest" },
      norm: { kind: "raw" },
      measures: [{ dataset: "nypd", cat: "felony" }],
    }),
  ).toBeUndefined();
});

test("rent leans only when it is well off the typical neighborhood and in the city's upper or lower third", () => {
  expect(rentSide(1.3, 80)).toBe("worse");
  expect(rentSide(1.3, 60)).toBe("same");
  expect(rentSide(0.8, 20)).toBe("better");
  expect(rentSide(1.05, 70)).toBe("same");
});

test("the rats verdict says it counts inspections, which follow complaints, not rats", () => {
  expect(PLACE_TOPICS.rats!.caveat).toMatch(/inspections that found rats, not rats/);
  expect(PLACE_TOPICS.rats!.caveat).toMatch(/complain/);
});

test("place audit: ties, zeros and the typical neighborhood (causes D and E)", () => {
  // 30 neighborhoods: 10 with no shootings, 20 with 1 to 20 per 10,000 residents.
  const sh = [...Array(30)].map((_, i) => ({ id: `S${i}`, n: Math.max(0, i - 9), den: 10000 }));
  const none = readMeasure("shootings", "shootings", sh, ["S0"])!;
  expect(none.ties).toBe(9);
  expect(versusCity(none)).toBe("no shootings");
  expect(standing(none)).toBe("none, like 9 of 29 other neighborhoods");
  // Never "lower than 100%": a place is not lower than itself or its ties.
  expect(standing(none)).not.toMatch(/100%/);
  // A rate under the pooled mean but above the median reads above typical, not "fewer than the city".
  const sixth = readMeasure("shootings", "shootings", sh, ["S20"])!;
  expect(sixth.ratio).toBeGreaterThan(1);
  expect(standing(sixth)).toMatch(/^higher than/);
  // A typical neighborhood with none: no ratio, said in words.
  const sparse = [...Array(20)].map((_, i) => ({ id: `Z${i}`, n: i === 0 ? 3 : 0, den: 10000 }));
  const one = readMeasure("shootings", "shootings", sparse, ["Z0"])!;
  expect(one.ratio).toBe(Infinity);
  expect(versusCity(one)).toBe("shootings, where the typical neighborhood had none");
  expect(one.side).toBe("worse");
});

test("the rats measures count inspections that found rats and something else too (cause F)", () => {
  expect(PLACE_TOPICS.rats!.measures[0]!.also).toEqual(["failed-for-rat-activity-and-other-reason"]);
});

test("a borough gets a verdict over its neighborhoods (Ask audit Q12)", () => {
  expect(
    placeVerdictOf({
      op: "compare",
      entities: [{ kind: "borough", id: "36005" }, { kind: "city", id: "nyc" }],
      time: { kind: "latest" },
      norm: { kind: "per", denominator: "residents" },
      measures: [{ dataset: "nypd", cat: "felony" }, { dataset: "shootings" }],
    }),
  ).toEqual({ topic: "safety", ids: [], borough: "36005" });
  // Residential neighborhoods only: the Bronx's parks are left out.
  expect(boroughNtas("36005", { BX0101: 1, BX0102: 1, BX0391: 1, BK0101: 1 })).toEqual(["BX0101", "BX0102"]);
});

describe("counts where a rate per resident would mislead (QA-219)", () => {
  test("the place's count against every neighborhood where people live", () => {
    const by = new Map<string, number>([["MN0604", 40], ...Array.from({ length: 20 }, (_, i) => [`BK${String(101 + i).padStart(4, "0")}`, i * 5] as [string, number])]);
    const c = readCount("rodents", "inspections that found rats", by, ["MN0604"])!;
    expect(c.n).toBe(40);
    expect(c.typical).toBe(50);
    expect(c.pct).toBe(43);
    expect(countStanding(c)).toBe("fewer than 57% of neighborhoods");
    expect(readCount("rodents", "rats", by, ["QN9999"])).toBeUndefined();
  });

  test("two neighborhoods are set against the typical one by their average, not their sum (QA-330)", () => {
    const by = new Map<string, number>([["MN0604", 40], ["MN0501", 60], ...Array.from({ length: 20 }, (_, i) => [`BK${String(101 + i).padStart(4, "0")}`, i * 5] as [string, number])]);
    expect(readCount("nypd.felony", "serious crimes", by, ["MN0604", "MN0501"])!.n).toBe(50);
  });
});

describe("renter questions in their own words (Nov 30 audit)", () => {
  test("\"is this common\" about any measure is that measure's judgment for the place", () => {
    expect(commonAsked("my heat doesnt work is that normal in bushwick")).toBe(true);
    expect(commonAsked("lots of bed bugs in bushwick?")).toBe(true);
    expect(commonAsked("rats in harlem")).toBe(false);
    const t = measureTopic("m:311x.heat-hot-water", "Heat/Hot Water");
    expect(t.measures).toEqual([{ dataset: "311x", cat: "heat-hot-water", words: "heat/hot water complaints" }]);
    expect(placeVerdictOf({ op: "compare", entities: [{ kind: "nta", id: "BK0401" }, { kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: "bedbugs" }] })).toEqual({ topic: "m:bedbugs", ids: ["BK0401"] });
  });
  test("water, air or food that is \"safe\" is not a crime question", () => {
    expect(placeTopicOf("is the water safe in bushwick")).toBeUndefined();
    expect(placeTopicOf("is it safe to eat in astoria")).toBeUndefined();
    expect(placeTopicOf("is bushwick safe")?.key).toBe("safety");
  });
  test("a judging word is enough for noise", () => {
    expect(placeTopicOf("noisy neighbors in williamsburg?")?.key).toBe("noise");
    expect(placeTopicOf("noise complaints in williamsburg")).toBeUndefined();
  });
});
