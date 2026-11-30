import { describe, expect, test } from "bun:test";
import { candidates, homeHeadlines, inPage, walkMin, type HomeFacts } from "../src/features/dossier/headlines";
import { monthIndex, type Lot } from "@bludhaven/schema/building";

const END = monthIndex(2026, 11);
const lot = (x: Partial<Lot> = {}): Lot =>
  ({
    a: "1 EXAMPLE PLACE",
    z: "10009",
    t: null,
    u: 100,
    ut: 100,
    y: 1945,
    f: 13,
    c: "D7",
    lu: "2",
    lon: null,
    lat: null,
    e: {},
    ...x,
  }) as Lot;
const base = (x: Partial<HomeFacts> = {}): HomeFacts => ({ bbl: "1009720001", lot: lot(), end: END, ...x });
const keys = (f: HomeFacts) => homeHeadlines(f).map((h) => h.key);

describe("home headlines", () => {
  test("open hazards lead, and name hot water when HPD's text says so", () => {
    const h = homeHeadlines(
      base({
        open: { all: 19, c: 9 },
        worst: [
          {
            id: "1",
            cls: "C",
            text: "Provide hot water at all hot water fixtures",
            where: "Apt 10E",
            issued: null,
            status: null,
            rentImpairing: true,
            story: 10,
          },
        ],
        stab: { first: { year: 2007, units: 100 }, last: { year: 2024, units: 100 }, peak: { year: 2007, units: 100 } },
      }),
    );
    expect(h[0]!.key).toBe("hazard");
    expect(h[0]!.title).toBe("9 immediately hazardous violations are open here, including no hot water.");
    expect(h.map((x) => x.key)).toContain("stab");
  });

  test("a few hazards in a big complex say how few, and rank below rats this month (QA-139)", () => {
    const h = candidates(base({ lot: lot({ u: 8764, ut: 8812 }), open: { all: 19, c: 9 } })).find((x) => x.key === "hazard")!;
    expect(h.title).toBe("9 immediately hazardous violations are still open here, across 8,764 homes.");
    expect(h.body).toContain("about 1 for every 974 homes");
    expect(h.score).toBeLessThan(84);
    expect(h.href).toBe("#card");
  });

  test("lost stabilized apartments is bad news; a bill above the homes count is capped", () => {
    expect(
      keys(
        base({
          stab: { first: { year: 2007, units: 40 }, last: { year: 2024, units: 10 }, peak: { year: 2007, units: 40 } },
        }),
      ),
    ).toContain("stab-lost");
    const capped = candidates(
      base({
        stab: { first: { year: 2007, units: 104 }, last: { year: 2024, units: 104 }, peak: { year: 2007, units: 104 } },
      }),
    );
    expect(capped.find((h) => h.key === "stab")!.body).toStartWith("100 of 100 homes");
  });

  test("rats this season outrank rats years ago", () => {
    const now = candidates(base({ rat: { n: 19, rats: 4, lastRats: END } })).find((h) => h.key === "rats")!;
    const old = candidates(base({ rat: { n: 19, rats: 4, lastRats: END - 30 } })).find((h) => h.key === "rats")!;
    expect(now.title).toContain("this month");
    expect(now.score).toBeGreaterThan(old.score);
  });

  test("flood: FEMA zone, else a rain-flooded street; unknown stormwater says nothing", () => {
    expect(keys(base({ flood: { fema: "AE", storm: null } }))).toContain("flood");
    expect(keys(base({ flood: { fema: null, storm: [0, 1, 1, 2] } }))).toContain("storm");
    expect(keys(base({ flood: { fema: null, storm: [null, null, null, null] } }))).not.toContain("storm");
    // The Limited map is unreadable in this build; a flood in a moderate downpour still shows.
    expect(keys(base({ flood: { fema: null, storm: [null, 1, 1, 2] } }))).toContain("storm");
  });

  test("never more than four pieces of bad news, and good news is kept", () => {
    const h = homeHeadlines(
      base({
        open: { all: 5, c: 3 },
        rat: { n: 10, rats: 5, lastRats: END },
        flood: { fema: "VE", storm: null },
        stab: { first: { year: 2007, units: 80 }, last: { year: 2024, units: 10 }, peak: { year: 2007, units: 80 } },
        sun: { top: 0.2, ground: 0, up: 9.5 },
        network: {
          n: 10,
          units: 900,
          record: {
            from: 0,
            to: 1,
            homes: 900,
            lots: 10,
            violations: 900,
            per100: 100,
            ranked: true,
            minHomes: 50,
            pct: 95,
            median: 10,
            complaints: null,
          },
        },
        school: { name: "P.S. 40", ela: [3.7, 3.4], math: [3.7, 3.5] },
      }),
    );
    expect(h.filter((x) => x.tone === "worse").length).toBeLessThanOrEqual(4);
    expect(h.some((x) => x.tone === "better")).toBe(true);
    expect(h.length).toBeLessThanOrEqual(6);
  });

  test("an old building gets its history, a quiet one says so", () => {
    expect(keys(base({ lot: lot({ y: 1899 }) }))).toContain("age");
    expect(keys(base())).toContain("quiet");
  });

  test("the city's standing: an open vacate order leads, with its month", () => {
    const h = homeHeadlines(
      base({
        lot: lot({ u: 6, ut: 6 }),
        status: {
          vacate: {
            open: 1,
            open_units: 1,
            orders: [
              ["2026-01-02", "Partial", "Fire Damage", 1, null],
              ["2019-11-21", "Partial", "Fire Damage", 1, "2019-12-19"],
            ],
            total: 2,
          },
          lead: { class: "galvanized", lines: 1 },
          shed: { since: "2019-08-13", jobs: 6 },
          landmark: {
            landmark: "Empire State Building",
            district: "Individual Landmark",
            built: "1929 - 1931",
            style: "Art Deco",
          },
        },
      }),
    );
    expect(h[0]!.key).toBe("vacate");
    expect(h[0]!.title).toBe("An order to vacate after fire damage is still in force here, from January 2026.");
    const big = candidates(
      base({
        status: {
          vacate: { open: 1, open_units: 1, orders: [["2026-01-02", "Partial", "Fire Damage", 1, null]], total: 1 },
        },
      }),
    ).find((x) => x.key === "vacate")!;
    expect(big.title).toStartWith("An apartment here is under an order to vacate");
    expect(big.score).toBeLessThan(h[0]!.score);
    const k = h.map((x) => x.key);
    expect(k).toContain("lead");
    expect(k).toContain("shed");
    const lm = candidates(
      base({
        status: {
          landmark: {
            landmark: "Empire State Building",
            district: "Individual Landmark",
            built: "1929 - 1931",
            style: "Art Deco",
          },
        },
      }),
    ).find((x) => x.key === "landmark")!;
    expect(lm.body).toStartWith("Art Deco, built 1929–1931.");
  });

  test("finished programs, a district that is really a landmark, and unknown pipes say nothing", () => {
    const k = keys(
      base({
        status: {
          aep: { start: "2019-01-01", status: "Discharged", end: "2021-03-01" },
          heat: { start: "2022-01-01", status: "Active", end: "2023-01-01" },
          landmark: { district: "Individual Landmark" },
          lead: { class: "unknown" },
          shed: { since: "2026-09-01", jobs: 1 },
        },
      }),
    );
    for (const x of ["aep", "heat-sensor", "landmark", "lead", "shed"]) expect(k).not.toContain(x);
    expect(keys(base({ status: { aep: { start: "2024-02-01", status: "Active" } } }))).toContain("aep");
    expect(keys(base({ status: { ucp: { issued: "2025-03-01", status: "Active" } } }))).toContain("ucp");
    expect(keys(base({ status: { ucp: { issued: "2021-03-01", status: "Discharged" } } }))).not.toContain("ucp");
    expect(keys(base({ status: { facade: { status: "UNSAFE", filed: "2026-02-01" } } }))).toContain("facade");
    expect(
      keys(base({ status: { energy: { grade: "D", score: 30 }, facade: { status: "SWARMP", prior: "SAFE" } } })),
    ).not.toContain("energy");
  });

  test("Sandy, a tax break running out, and street trees", () => {
    expect(keys(base({ flood: { fema: null, storm: [0, 0, 0, 0], sandy: true } }))).toContain("sandy");
    const fl = candidates(base({ flood: { fema: "AE", storm: null, sandy: true } }));
    expect(fl.map((x) => x.key)).not.toContain("sandy");
    expect(fl.find((x) => x.key === "flood")!.body).toContain("Hurricane Sandy");
    const tb = (ends: number) => candidates(base({ status: { taxbreak: { year: 2027, programs: [["421-a", "5116", "421A 20 YR NO CAP", 2007, ends, 1]], ends } } }));
    expect(tb(2026).find((x) => x.key === "taxbreak-end")!.title).toBe("The building's 421-a tax break runs out in 2026.");
    expect(tb(2032).find((x) => x.key === "taxbreak")!.tone).toBe("better");
    expect(tb(2020).some((x) => x.key.startsWith("taxbreak"))).toBe(false);
    const t = candidates(base({ status: { trees: { trees: 213, good: 194, dead: 2, species: "honeylocust", widest: 23 } } })).find((x) => x.key === "trees")!;
    expect(t.title).toBe("213 street trees line this lot, mostly honeylocust.");
    expect(t.body).toBe(
      "From the city's last street tree census (2015): 194 in good health. The widest trunk is 23 inches across. Call 311 if one is dead or needs pruning.",
    );
  });

  test("walk minutes", () => {
    expect(walkMin(190)).toBe(3);
    expect(walkMin(10)).toBe(1);
  });
});

test("links into the building's own page stay in the page, keeping ?a= (QA-180)", () => {
  const h = (href: string) => ({ key: "k", tone: "typical", tag: "t", title: "", body: "", href, go: "", score: 1 }) as const;
  expect(inPage("4001930030", [h("/b/4001930030#subway"), h("/b/4001930031#subway"), h("https://data.cityofnewyork.us/d/x")]).map((x) => x.href)).toEqual([
    "#subway",
    "/b/4001930031#subway",
    "https://data.cityofnewyork.us/d/x",
  ]);
});

import { partialSale } from "../src/features/dossier/card";
import { prettyOwner } from "../src/features/dossier/format";

describe("wrong facts on the building page", () => {
  test("a nominal deed on a big building isn't read as its price", () => {
    expect(partialSale(600_000, 8_764)).toBe(true);
    expect(partialSale(5_300_000_000, 8_764)).toBe(false);
    expect(partialSale(600_000, 2)).toBe(false);
  });
  test("L.L.C. stays in capitals", () => {
    expect(prettyOwner("ESRT EMPIRE STATE BUILDING, L.L.C.")).toBe("Esrt Empire State Building, L.L.C.");
    expect(prettyOwner("RED HOOK STORES,")).toBe("Red Hook Stores");
  });
});
