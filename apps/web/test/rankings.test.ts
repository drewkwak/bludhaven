import { describe, expect, test } from "bun:test";
import { affordable, km, radiusKm } from "../src/lib/affordable";
import { median, quantile } from "../src/lib/math";
import { affordableQuery } from "../src/lib/askLocal";
import { byCountAsked, catOf, grainFor, hotspotAsked, topCategory } from "../src/lib/categoryRank";
import { compareLead, widest } from "../src/lib/compareLead";
import type { MeasureRead } from "../src/lib/placeVerdict";
import { anyShare, countBreaks, fitCounts, RAMP, ZERO } from "../src/lib/countScale";
import type { EventFrame } from "../src/lib/eventFrame";
import { multiRank } from "../src/lib/multiRank";
import { type AcsSet, CubeFlag, type Cube } from "@bludhaven/schema";
import { perFor, perThousand, rateText } from "../src/lib/per";
import { slotValues } from "../src/lib/ask";
import { classify, inRank, type Resolved } from "../src/lib/view";
import { railAt, railScale } from "../src/lib/rail";
import { rankTop } from "../src/lib/rank";
import { perFor as perFor_2, ratesPer, setApart, weighedDown, isResidentialNta } from "../src/lib/rates";

describe("affordable", () => {
  const P = (id: string, rent: number, x: number, y: number, borough = "Manhattan", capped = false) => ({ id, rent, capped, x, y, borough });
  const midtown: [number, number] = [-73.9855, 40.758];

  describe("affordable", () => {
    test("km and radius words", () => {
      expect(km(midtown, [-73.9855, 40.858])).toBeCloseTo(11.1, 0);
      expect(radiusKm("within 3 miles of midtown")).toBeCloseTo(4.83, 1);
      expect(radiusKm("within 5 km")).toBe(5);
      expect(radiusKm("near midtown")).toBeUndefined();
      expect(median([3, 1, 2, 10])).toBe(2.5);
    });
    test("cheapest first, near, below the median crime, capped last", () => {
      const rent = [P("a", 1500, -73.99, 40.76), P("b", 1200, -73.98, 40.75), P("c", 900, -73.7, 40.6), P("d", 3500, -73.98, 40.76, "Manhattan", true), P("e", 1100, -73.99, 40.75)];
      const crime = new Map([["a", 2], ["b", 9], ["c", 1], ["d", 1], ["e", 3]]);
      const out = affordable(rent, crime, { near: midtown, radius: 5, safe: true });
      expect(out.cityCrime).toBe(2);
      expect(out.rows.map((r) => r.id)).toEqual(["a", "d"]);
      expect(affordable(rent, crime, { near: midtown, radius: 5 }).rows.map((r) => r.id)).toEqual(["e", "b", "a", "d"]);
      expect(affordable(rent, crime, { borough: "Manhattan" }).rows[0]!.km).toBeNull();
    });
  });

  describe("affordableQuery", () => {
    test("cheap with near, crime or still; plain cheapest stays with the rent podium", () => {
      expect(affordableQuery("Cheapest neighborhoods near Midtown with low crime")?.measures).toEqual([{ dataset: "rent" }, { dataset: "nypd", cat: "felony" }]);
      expect(affordableQuery("affordable areas within 3 miles of Downtown Brooklyn")).toBeDefined();
      expect(affordableQuery("Where are rents still affordable in Brooklyn?")).toBeDefined();
      expect(affordableQuery("cheapest neighborhoods in Brooklyn")).toBeUndefined();
    });

    test("travel minutes replace the radius when given", () => {
      const rent = [P("a", 2000, -73.99, 40.75), P("b", 1500, -73.9, 40.7), P("c", 1200, -73.8, 40.6)];
      const crime = new Map([["a", 1], ["b", 1], ["c", 1]]);
      const minutes = new Map([["a", 10], ["b", 25], ["c", 50]]);
      const out = affordable(rent, crime, { near: midtown, radius: 1, minutes, within: 30 });
      expect(out.rows.map((r) => [r.id, r.min])).toEqual([["b", 25], ["a", 10]]);
    });
  });
});

describe("categoryRank", () => {
  const cats = [
    { key: "noise", label: "Noise", total: 5 },
    { key: "illegal-parking", label: "Illegal Parking", total: 4 },
    { key: "heat-hot-water", label: "Heat/hot water", total: 3 },
    { key: "blocked-driveway", label: "Blocked Driveway", total: 2 },
    { key: "street-condition", label: "Street Condition", total: 1 },
    { key: "request-large-bulky-item-collection", label: "Request large bulky item collection", total: 1 },
  ];

  describe("catOf", () => {
    test("names the category from its words", () => {
      expect(catOf("Illegal parking hotspots", cats)).toBe("illegal-parking");
      expect(catOf("where are the most 311 complaints about noise?", cats)).toBe("noise");
      expect(catOf("most heat complaints", cats)).toBe("heat-hot-water");
      expect(catOf("no hot water", cats)).toBe("heat-hot-water");
      expect(catOf("blocked driveways", cats)).toBe("blocked-driveway");
    });
    test("common words name nothing", () => {
      expect(catOf("which areas have the most 311 requests", cats)).toBeUndefined();
      expect(catOf("most complaints about conditions", cats)).toBeUndefined();
    });
  });

  describe("grainFor", () => {
    test("asked, else neighborhoods, among what the dataset has", () => {
      expect(grainFor("illegal parking hotspots", ["tract", "nta", "zip"])).toBe("tract");
      expect(grainFor("most noise by zip code", ["tract", "nta", "zip"])).toBe("zip");
      expect(grainFor("which areas have the most ambulance calls", ["zip"])).toBe("zip");
      expect(grainFor("most noise", ["tract", "nta"])).toBe("nta");
    });
  });

  test("topCategory: the largest category and its share", () => {
    const byCat = [
      { key: "a", label: "A", v: new Map([["x", 2]]) },
      { key: "b", label: "B", v: new Map([["x", 6]]) },
    ];
    expect(topCategory("x", byCat, 10)).toEqual({ label: "B", share: 0.6 });
    expect(topCategory("y", byCat, 10)).toBeUndefined();
  });

  test("hotspotAsked: a rank, not a place on screen", () => {
    expect(hotspotAsked("Illegal parking hotspots")).toBe(true);
    expect(hotspotAsked("Which areas have the most ambulance calls?")).toBe(true);
    expect(hotspotAsked("most noise on my block")).toBe(false);
  });

  test("topCategory: Other names nothing", () => {
    const byCat = [
      { key: "other", label: "Other", v: new Map([["x", 9]]) },
      { key: "b", label: "B", v: new Map([["x", 1]]) },
    ];
    expect(topCategory("x", byCat, 10)).toEqual({ label: "B", share: 0.1 });
  });

  test("hotspots rank by count; a question about residents stays per resident (QA-82)", () => {
    expect(byCountAsked("Illegal parking hotspots")).toBe(true);
    expect(byCountAsked("noise hotspots for residents")).toBe(false);
    expect(byCountAsked("which areas have the most ambulance calls per person")).toBe(false);
    expect(byCountAsked("which areas have the most ambulance calls")).toBe(false);
  });
});

describe("compare-lead", () => {
  const m = (key: string, words: string, n: number, rate: number): MeasureRead => ({
    key,
    words,
    n,
    den: (n / rate) * 1000,
    rate,
    city: 10,
    ratio: rate / 10,
    pct: 50,
    among: 180,
    below: 0,
    above: 0,
    ties: 0,
    side: "same",
  });
  const per = (k: string) => (k === "hpd" ? "home" : "resident");

  test("a side-by-side leads with rent, then the renter measure that differs most (QA-103)", () => {
    const facts = [
      [m("nypd.felony", "serious crimes reported", 400, 10), m("nypd.felony", "serious crimes reported", 900, 22)],
      [m("shootings", "shootings", 3, 0.1), m("shootings", "shootings", 40, 0.9)], // too few in one place to lead
      [m("hpd", "housing-code violations", 900, 30), m("hpd", "housing-code violations", 1200, 40)],
    ];
    expect(widest(facts)?.key).toBe("nypd.felony");
    expect(compareLead(["Williamsburg", "Bushwick"], [2450, 1980], facts, per)).toBe(
      "Williamsburg's median rent is $2,450 and Bushwick's $1,980; Bushwick has about 2 times Williamsburg's rate of serious crimes reported per resident.",
    );
  });

  test("a smaller gap reads as a percentage, and none at all says so", () => {
    const close = [[m("hpd", "housing-code violations", 900, 30), m("hpd", "housing-code violations", 1200, 40)]];
    expect(compareLead(["A", "B"], undefined, close, per)).toBe(
      "B has about 33% more housing-code violations per home than A.",
    );
    const same = [[m("hpd", "housing-code violations", 900, 30), m("hpd", "housing-code violations", 950, 32)]];
    expect(compareLead(["A", "B"], [null, 2000], same, per)).toMatch(
      /^On crime, housing-code violations and rats they are within a quarter/,
    );
    expect(compareLead(["A", "B", "C"], [1, 2, 3], [], per)).toBe("Median rents run $1 in A, $2 in B and $3 in C.");
  });

  test("asked about one judgment, its first measure that differs leads, in order of weight", () => {
    const facts = [
      [m("nypd.felony", "serious crimes reported", 400, 10), m("nypd.felony", "serious crimes reported", 600, 15)],
      [m("collisions", "pedestrians hurt by cars", 50, 1), m("collisions", "pedestrians hurt by cars", 100, 2)],
    ];
    expect(compareLead(["A", "B"], undefined, facts, per)).toMatch(/pedestrians hurt by cars/);
    expect(compareLead(["A", "B"], undefined, facts, per, "serious crimes reported and pedestrians hurt by cars")).toBe(
      "B has about 50% more serious crimes reported per resident than A.",
    );
  });
});

describe("countScale", () => {
  const frameOf = (values: (number | null)[]): EventFrame =>
    ({
      dataset: "x",
      level: "tract",
      year: 2025,
      period: "2025",
      unit: "count",
      categories: [],
      years: [2025],
      fullYears: [2025],
      rankable: true,
      caveats: [],
      src: { ids: "", series: "", scale: 1 },
      frame: {
        ids: values.map((_, i) => `t${i}`),
        breaks: [4, 8, 15, 30, 45, 200],
        areas: values.map((value) => ({
          value,
          moe: null,
          top: false,
          xw: false,
          change: null,
          changeMoe: null,
          clear: false,
          k: 0,
          rank: true,
        })),
      },
    }) as unknown as EventFrame;

  describe("the count scale fits what is on screen", () => {
    test("poll sites: 0 and 1 are far apart, and 1 is never the darkest blue", () => {
      const f = fitCounts(frameOf([0, 0, 0, 1, 1, 2, 3, 0]));
      const k = f.frame.areas.map((a) => a.k);
      expect(k[0]).toBe(ZERO);
      expect(k[3]).toBe(RAMP - 3);
      expect(k[6]).toBe(RAMP - 1);
      expect(f.frame.breaks).toEqual([2, 3]);
      expect(f.shift).toBe(4);
    });
    test("rats in Bushwick: tracts with hundreds are told apart inside the place", () => {
      const vals = [878, 900, 950, 1000, 1050, 1100, 1195, 5, 2];
      const within = new Set(["t0", "t1", "t2", "t3", "t4", "t5", "t6"]);
      const f = fitCounts(frameOf(vals), within);
      const inside = f.frame.areas.slice(0, 7).map((a) => a.k);
      expect(new Set(inside).size).toBeGreaterThanOrEqual(4);
      expect(inside[0]).toBeLessThan(inside[6]!);
    });
    test("many distinct counts: quantile classes, never the darkest color", () => {
      const vals = Array.from({ length: 500 }, (_, i) => i);
      const f = fitCounts(frameOf(vals));
      expect(Math.min(...f.frame.areas.filter((a) => a.k >= 0).map((a) => a.k))).toBeGreaterThanOrEqual(1);
      expect(f.frame.breaks.length).toBeLessThanOrEqual(RAMP - 2);
      expect([...f.frame.breaks].sort((a, b) => a - b)).toEqual([...f.frame.breaks]);
    });
    test("no value stays hatched; a zero is plain", () => {
      const f = fitCounts(frameOf([null, 0, 5]));
      expect(f.frame.areas.map((a) => a.k)[0]).toBe(-1);
      expect(f.frame.areas.map((a) => a.k)[1]).toBe(ZERO);
    });
    test("all zeros: no breaks, nothing colored", () => {
      expect(countBreaks([0, 0, 0])).toEqual([]);
      expect(anyShare(frameOf([0, 0, 1, null]))).toEqual({ any: 1, of: 3 });
    });
  });
});

describe("multiRank", () => {
  describe("multiRank", () => {
    const a = { key: "a", rows: [{ id: "x", v: 1 }, { id: "y", v: 2 }, { id: "z", v: 3 }, { id: "w", v: 9 }] };
    const b = { key: "b", rows: [{ id: "x", v: 3 }, { id: "y", v: 1 }, { id: "z", v: 2 }] };
    test("orders by mean percentile over places with every measure", () => {
      const r = multiRank([a, b], "low");
      expect(r.map((x) => x.id)).toEqual(["y", "x", "z"]);
      expect(r[0]).toEqual({ id: "y", score: 25, vals: [2, 1], pcts: [50, 0] });
      expect(multiRank([a, b], "high")[0]!.id).toBe("z");
    });
    test("ties share a percentile", () => {
      const r = multiRank([{ key: "a", rows: [{ id: "x", v: 1 }, { id: "y", v: 1 }, { id: "z", v: 5 }] }], "low");
      expect(r.map((x) => x.pcts[0])).toEqual([25, 25, 100]);
    });
  });
});

describe("per", () => {
  const acs = {
    fields: ["population", "housing_units"],
    tract: { big: [4000, 300, 1600, 90], park: [12, 9, 3, 2] },
    nta: {}, zip: {}, borough: {},
    city: { nyc: [8_000_000, 0, 3_500_000, 0] },
  } as unknown as AcsSet;

  describe("rates per 1,000", () => {
    test("divides by residents or homes, and does the city the same way", () => {
      expect(perThousand(acs, "tract", "big", 20, 16_000, "residents")).toEqual({ here: 5, city: 2, per: "residents" });
      expect(perThousand(acs, "tract", "big", 8, null, "homes")).toEqual({ here: 5, city: null, per: "homes" });
    });

    test("gives no rate for places too small to carry one, or missing", () => {
      expect(perThousand(acs, "tract", "park", 5, 100, "residents")).toBeNull();
      expect(perThousand(acs, "tract", "nowhere", 5, 100, "residents")).toBeNull();
    });

    test("picks homes for housing records and residents otherwise", () => {
      expect(perFor("housing")).toBe("homes");
      expect(perFor("health")).toBe("residents");
    });

    test("rounds to what the number can bear", () => {
      expect(rateText(3.14159)).toBe("3.1");
      expect(rateText(31.4)).toBe("31");
      expect(rateText(1234.5)).toBe("1,235");
    });
  });
});

describe("quality-rank", () => {
  const ids = ["a", "b", "c", "d"];
  const cube = (value: number[], flags: number[], moe = value.map(() => 65535)): Cube => ({
    kind: "slice", basis: "nominal", dollarYear: 0, nAreas: ids.length,
    years: [{ year: 2024, value: Uint16Array.from(value), moe: Uint16Array.from(moe), flags: Uint8Array.from(flags) }],
  });

  describe("held and unreliable areas", () => {
    test("classify keeps their values and marks them out of ranks; top-coded areas still rank", () => {
      const fr = classify("amount", [1000, 2000], ids, cube([3501, 2900, 1200, 900], [CubeFlag.topCoded, CubeFlag.unreliable, CubeFlag.held, 0]), undefined);
      expect(fr.areas.map((a) => a.value)).toEqual([3501, 2900, 1200, 900]);
      expect(fr.areas.map(inRank)).toEqual([true, false, false, true]);
    });

    test("a count's top names the highest area that may rank, while the total counts every area", () => {
      const area = (value: number, rank: boolean) => ({ value, moe: null, top: false, xw: false, change: null, changeMoe: null, clear: false, k: 0, rank });
      const ev = {
        dataset: "bedbugs", level: "tract", year: 2024, period: "2024", unit: "infested_units", categories: [], years: [2024], fullYears: [2024],
        rankable: true, caveats: [], src: { ids: "", series: "", scale: 1 },
        frame: { ids, breaks: [], areas: [area(1_659_243, false), area(3489, true), area(1200, true), area(10, true)] },
      } as EventFrame;
      const out = slotValues({ search: { layers: [], steps: [], sel: [] } as never, r: {} as Resolved, ev });
      expect(out.top).toBe("b");
      expect(out.value).toBe("1,663,942");
    });

    test("a source too coarse for the level names no top at all", () => {
      const area = (value: number) => ({ value, moe: null, top: false, xw: false, change: null, changeMoe: null, clear: false, k: 0 });
      const ev = {
        dataset: "influenza", level: "tract", year: 2024, period: "2024", unit: "records", categories: [], years: [2024], fullYears: [2024],
        rankable: false, caveats: [], src: { ids: "", series: "", scale: 1 },
        frame: { ids, breaks: [], areas: [area(1692), area(1692), area(0), area(0)] },
      } as EventFrame;
      expect(slotValues({ search: { layers: [], steps: [], sel: [] } as never, r: {} as Resolved, ev }).top).toBeUndefined();
    });
  });
});

describe("rail", () => {
  describe("rail", () => {
    test("quantile interpolates between neighbors", () => {
      expect(quantile([0, 10], 0.5)).toBe(5);
      expect(quantile([1, 2, 3, 4, 5], 0)).toBe(1);
      expect(quantile([1, 2, 3, 4, 5], 1)).toBe(5);
      expect(quantile([], 0.5)).toBe(0);
    });
    test("railAt clamps to the rail", () => {
      expect(railAt(10, 5)).toBe(50);
      expect(railAt(10, 50)).toBe(100);
      expect(railAt(10, -1)).toBe(0);
      expect(railAt(0, 3)).toBe(0);
    });
    test("an outlier doesn't flatten the rest", () => {
      const xs = [...Array.from({ length: 99 }, (_, i) => i / 10), 1000];
      const r = railScale(xs);
      expect(r.max).toBeLessThan(11);
      expect(r.median).toBeGreaterThan(40);
      expect(r.median).toBeLessThan(60);
    });
    test("ticks crowd where places sit, and the path draws each", () => {
      const r = railScale([1, 1, 1, 1, 1, 1, 1, 1, 9, 10], 10);
      expect(r.ticks.length).toBe(10);
      expect(r.ticks.filter((x) => x < 20).length).toBeGreaterThanOrEqual(7);
      expect(r.path.match(/M/g)?.length).toBe(10);
    });
    test("an empty set has no ticks", () => {
      expect(railScale([]).ticks).toEqual([]);
      expect(railScale([NaN]).path).toBe("");
    });
  });
});

describe("rank", () => {
  describe("rankTop", () => {
    test("a cap shared by more areas than the cut keeps every capped area, whatever their IDs", () => {
      // The bug: 96 tracts capped at $3,619; the top ten were the ten with the lowest GEOIDs (Brooklyn).
      const xs = [
        ...Array.from({ length: 12 }, (_, i) => ({ id: `36047${String(i).padStart(6, "0")}`, v: 3619, capped: true })),
        ...Array.from({ length: 8 }, (_, i) => ({ id: `36061${String(i).padStart(6, "0")}`, v: 3619, capped: true })),
        { id: "36061005200", v: 3618 },
        { id: "36081003301", v: 3580 },
      ];
      const r = rankTop(xs, "top", 10);
      expect(r.rows.length).toBe(20);
      expect(r.capped).toBe(20);
      expect(r.tied).toBe(20);
      expect(r.rows.filter((x) => x.id.startsWith("36061")).length).toBe(8);
      expect(r.rows.some((x) => x.id === "36061005200")).toBe(false);
    });
    test("a capped value outranks an uncapped one of the same number", () => {
      const r = rankTop([{ id: "a", v: 3619 }, { id: "b", v: 3619, capped: true }], "top", 1);
      expect(r.rows.map((x) => x.id)).toEqual(["b"]);
      expect(r.tied).toBe(0);
    });
    test("no tie at the cut: exactly n", () => {
      const xs = Array.from({ length: 30 }, (_, i) => ({ id: String(i), v: i }));
      const r = rankTop(xs, "top", 10);
      expect(r.rows.map((x) => x.v)).toEqual([29, 28, 27, 26, 25, 24, 23, 22, 21, 20]);
      expect(r.tied + r.capped).toBe(0);
      expect(rankTop(xs, "bottom", 3).rows.map((x) => x.v)).toEqual([0, 1, 2]);
    });
    test("an ordinary tie across the cut is kept whole too", () => {
      const r = rankTop([{ id: "a", v: 5 }, { id: "b", v: 4 }, { id: "c", v: 4 }, { id: "d", v: 1 }], "top", 2);
      expect(r.rows.map((x) => x.id)).toEqual(["a", "b", "c"]);
      expect(r.tied).toBe(2);
    });
    test("fewer areas than n", () => {
      expect(rankTop([{ id: "a", v: 1 }], "top", 10).rows.length).toBe(1);
      expect(rankTop([], "top", 10).rows).toEqual([]);
    });
  });
});

describe("rates", () => {
  const acs = {
    fields: ["population", "housing_units"], tract: { a: [2000, 50, 800, 20], b: [100, 10, 40, 5], c: [10000, 90, 4000, 40] }, nta: {}, zip: {},
  } as unknown as AcsSet;

  describe("rates", () => {
    test("per 1,000, small places left out", () => {
      const r = ratesPer(acs, "tract", "residents", [{ id: "a", v: 40 }, { id: "b", v: 30 }, { id: "c", v: 100 }]);
      expect(r).toMatchObject([{ id: "a", v: 20, n: 40, den: 2000 }, { id: "c", v: 10, n: 100, den: 10000 }]);
      expect(ratesPer(acs, "tract", "homes", [{ id: "a", v: 8 }])[0]!.v).toBe(10);
      expect(perFor_2("housing")).toBe("homes");
      expect(perFor_2("311")).toBe("residents");
    });
    test("a business district (2+ jobs a resident) has no per-resident rate or rank (ADR 0032)", async () => {
      const { isBusy, jobsPerResident, perThousand } = await import("../src/lib/per");
      const busy = { ...acs, jobs: { source: "t", year: 2022, tract: { a: 30000, c: 3000 }, nta: {}, zip: {}, city: { nyc: 1 } } } as unknown as AcsSet;
      expect(jobsPerResident(busy, "tract", "a")).toBe(15);
      expect(isBusy(busy, "tract", "c")).toBe(false);
      expect(ratesPer(busy, "tract", "residents", [{ id: "a", v: 40 }, { id: "c", v: 100 }]).map((r) => r.id)).toEqual(["c"]);
      expect(ratesPer(busy, "tract", "homes", [{ id: "a", v: 8 }])).toHaveLength(1);
      expect(perThousand(busy, "tract", "a", 40, null, "residents")).toBeNull();
      // Without jobs in the set, nothing changes.
      expect(isBusy(acs, "tract", "a")).toBe(false);
    });
  });

  // QA-82: "illegal parking hotspots" led with Gowanus tract 63, 1,904 residents and 5,521 requests
  // (2,900 per 1,000), over Long Island City tract 7.01, 3,692 residents and 8,627 requests.
  test("a small place's burst ranks below a full-size place's larger count", async () => {
    const { shrunkRates } = await import("../src/lib/per");
    const typical = Array.from({ length: 9 }, () => ({ n: 175, den: 3700 }));
    const [gowanus, lic] = shrunkRates([{ n: 5521, den: 1904 }, { n: 8627, den: 3692 }, ...typical]);
    expect(lic!).toBeGreaterThan(gowanus!);
    // Places all at one rate keep it.
    const flat = shrunkRates([{ n: 50, den: 1000 }, { n: 50, den: 1000 }, { n: 50, den: 1000 }]);
    expect(flat[0]).toBeCloseTo(50);
  });

  describe("setApart", () => {
    const row = (id: string, v: number, n: number) => ({ id, v, n });
    test("a rate more than five times the next is set apart", () => {
      const { kept, apart } = setApart([row("b", 40, 900), row("pile", 26748, 127544), row("c", 30, 500), row("d", 20, 400)]);
      expect(apart.map((x) => x.id)).toEqual(["pile"]);
      expect(kept.map((x) => x.id)).toEqual(["b", "c", "d"]);
    });
    test("a close leader, or a small count, stays ranked", () => {
      expect(setApart([row("a", 90, 900), row("b", 40, 900), row("c", 30, 900)]).apart).toEqual([]);
      expect(setApart([row("a", 900, 40), row("b", 40, 900), row("c", 30, 900)]).apart).toEqual([]);
    });
  });

  test("a smaller place ranked below one with a lower rate is named, so the order doesn't read as wrong", () => {
    const rows = [{ id: "a", v: 48 }, { id: "b", v: 62 }, { id: "c", v: 40 }, { id: "d", v: 45 }];
    expect([...weighedDown(rows)]).toEqual(["b", "d"]);
    expect(weighedDown([{ id: "a", v: 3 }, { id: "b", v: 2 }]).size).toBe(0);
  });
});

describe("residential", () => {
  test("homes count, parks, airports, cemeteries and Rikers do not", () => {
    expect(["BK0101", "MN0604", "QN0101", "BX1001", "SI0302"].every(isResidentialNta)).toBe(true);
    expect(["QN0151", "QN8081", "QN8381", "BK1771", "MN6491", "BK5561", "SI9561"].some(isResidentialNta)).toBe(false);
  });

  test("rankings keep tracts and ZIPs, and drop non-residential neighborhoods", async () => {
    const { rankablePlace } = await import("../src/lib/view");
    expect(rankablePlace("tract", "36081017901")).toBe(true);
    expect(rankablePlace("zip", "11104")).toBe(true);
    expect(rankablePlace("nta", "QN0201")).toBe(true);
    expect(["QN0161", "QN0261", "QN8081", "BK0261"].some((id) => rankablePlace("nta", id))).toBe(false);
  });

  test("a survey estimate the Census Bureau would call unreliable never ranks", async () => {
    const { reliable } = await import("../src/lib/view");
    expect(reliable(2000, 300)).toBe(true);
    expect(reliable(4984, 4000)).toBe(false);
    expect(reliable(1500, null)).toBe(true);
  });

  test("a tract ranks only when its neighborhood is residential", async () => {
    const { rankablePlace } = await import("../src/lib/view");
    const ntaOf = (t: string) => ({ "36081038302": "QN8191", "36047030600": "BK1802" })[t];
    expect(rankablePlace("tract", "36081038302", ntaOf)).toBe(false);
    expect(rankablePlace("tract", "36047030600", ntaOf)).toBe(true);
    expect(rankablePlace("tract", "36047030600")).toBe(true);
  });

  test("a change ranks only when the change itself is reliable, not just its two rents", async () => {
    const { classify, inRank } = await import("../src/lib/view");
    const cube = (value: number[], moe: number[]) => ({
      kind: "slice" as const, basis: "real-all" as const, dollarYear: 2024, nAreas: value.length,
      years: [{ year: 2024, value: Uint16Array.from(value), moe: Uint16Array.from(moe), flags: new Uint8Array(value.length) }],
    });
    // Midtown tract 94: $854 ±66 to $3,316 ±1,620 is "+288%", clear of a ±190-point margin, but no more than a guess.
    // Williamsburg tract 547: $950 ±234 to $3,175 ±555 is +234% ±63, a change worth ranking.
    const f = classify("change", [], ["94", "547"], cube([3316, 3175], [1620, 555]), cube([854, 950], [66, 234]));
    expect(f.areas.map((a) => a.clear)).toEqual([true, true]);
    expect(f.areas.map(inRank)).toEqual([false, true]);
    // The amount lens ranks rents, not changes: the same tract may rank there.
    expect(inRank(classify("amount", [], ["94"], cube([3316], [1620]), cube([854], [66])).areas[0]!)).toBe(true);
  });
});
