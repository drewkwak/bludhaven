import { describe, expect, test } from "bun:test";
import { candidates, homeHeadlines, inPage, type HomeFacts } from "../src/features/dossier/headlines";
import { walkMinutes as walkMin } from "../src/lib/subway";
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
  });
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
            apt: "10E",
            storyText: "10",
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
    // A campus whose point stayed dry but a building by the water didn't (QA-207): part of the complex.
    const part = candidates(base({ flood: { fema: null, storm: [0, 0, 0, 0], sandy: "part" } })).find((x) => x.key === "sandy")!;
    expect(part.title).toBe("Hurricane Sandy's flood water reached part of this complex in 2012.");
    expect(part.body).toContain("to some of its buildings");
    const tb = (ends: number) => candidates(base({ status: { taxbreak: { year: 2027, programs: [["421-a", "5116", "421A 20 YR NO CAP", 2007, ends, 1]], ends } } }));
    expect(tb(2026).find((x) => x.key === "taxbreak-end")!.title).toBe("The building's 421-a tax break runs out in 2026.");
    expect(tb(2032).find((x) => x.key === "taxbreak")!.tone).toBe("better");
    expect(tb(2020).some((x) => x.key.startsWith("taxbreak"))).toBe(false);
    // Street trees are a fact of the lot, not a headline (home report audit, Nov 30).
    expect(candidates(base({ status: { trees: { trees: 213, good: 194, dead: 2, species: "honeylocust", widest: 23 } } })).some((x) => x.key === "trees")).toBe(false);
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
    expect(prettyOwner("ESRT EMPIRE STATE BUILDING, L.L.C.")).toBe("ESRT Empire State Building, L.L.C.");
    expect(prettyOwner("RED HOOK STORES,")).toBe("Red Hook Stores");
    expect(prettyOwner("EAST 149TH STREET PARTNERS 46-5019263")).toBe("East 149th Street Partners");
  });
  test("initials led by a vowel stay in capitals, words that end in a sayable sound don't (QA-333)", () => {
    expect(prettyOwner("AHRC NYC")).toBe("AHRC NYC");
    expect(prettyOwner("IBM CORP")).toBe("IBM Corp");
    for (const w of ["ARTS", "ELKS", "OWN", "INCH", "ALL", "OLD", "EAST", "ACT", "END"])
      expect(prettyOwner(`${w} HOLDINGS`)).toBe(`${w.charAt(0)}${w.slice(1).toLowerCase()} Holdings`);
  });
});

describe("accuracy audit fixes (Nov 30)", () => {
  const c = (cls: string, issued: string) => ({
    id: issued,
    cls,
    text: "Provide hot water",
    where: null,
    issued,
    status: null,
    rentImpairing: false,
    story: null,
    apt: null,
    storyText: null,
  });
  test("a lot with no homes says so and drops the school, age and light lines", () => {
    const f = base({
      lot: lot({ u: 0, c: "O4", y: 1900 }),
      school: { name: "P.S. 1", ela: [3.5, 3.0], math: [3.5, 3.0] },
      planned: { stories: 21, distM: 98, side: "south-east", status: "approved" } as HomeFacts["planned"],
    });
    const h = candidates(f);
    expect(h[0]!.title).toBe("No one lives here: the city lists this lot as an office building.");
    expect(h.map((x) => x.key)).not.toContain("school");
    expect(h.map((x) => x.key)).not.toContain("age");
    expect(h.find((x) => x.key === "planned")!.body).toBe("Expect construction nearby.");
  });
  test("NYCHA is named, gets no quiet record or stabilized advice, and NYCHA owns the repairs", () => {
    const nycha = lot({ o: "NYC HOUSING AUTHORITY", c: "D3", u: 345 });
    const quiet = candidates(base({ lot: nycha, stab: { first: { year: 2011, units: 105 }, last: { year: 2024, units: 105 }, peak: { year: 2011, units: 105 } } }));
    expect(quiet.find((x) => x.key === "kind")!.title).toBe("This is public housing, run by the city's Housing Authority (NYCHA).");
    expect(quiet.map((x) => x.key)).not.toContain("quiet");
    expect(quiet.map((x) => x.key)).not.toContain("stab");
    const haz = candidates(base({ lot: nycha, open: { all: 4, c: 1 }, worst: [c("C", "2025-10-01")] })).find((x) => x.key === "hazard")!;
    expect(haz.body).toContain("NYCHA hasn't fixed it yet");
  });
  test("co-ops and condos are named, and the tax-break line fits them", () => {
    expect(candidates(base({ lot: lot({ c: "D4", u: 4458 }) })).find((x) => x.key === "kind")!.title).toContain("co-op");
    const condo = candidates(
      base({
        lot: lot({ c: "R4", u: 3857 }),
        status: { taxbreak: { year: 2026, ends: 2037, programs: [["J-51", "1920", "J-51", 2004, 2037, 7712]] } },
      }),
    );
    expect(condo.find((x) => x.key === "kind")!.title).toContain("condos");
    expect(condo.find((x) => x.key === "taxbreak")!.title).toContain("rentals it covers");
  });
  test("decades-old open hazards read as old records; a capped list doesn't count recent ones", () => {
    const old = candidates(base({ open: { all: 64, c: 2 }, worst: [c("C", "1988-04-19"), c("C", "1982-04-12")] })).find(
      (x) => x.key === "hazard",
    )!;
    expect(old.title).toBe("2 immediately hazardous violations from 1982 to 1988 are still open on paper.");
    expect(old.score).toBeLessThan(50);
    const capped = candidates(base({ open: { all: 3162, c: 1026 }, worst: [c("C", "2026-11-01"), c("C", "2026-11-02")] })).find(
      (x) => x.key === "hazard",
    )!;
    expect(capped.body).not.toContain("issued in the last two months");
  });
  test("an old stabilized count is left out, and a vacate order over ten years old isn't in force", () => {
    const st = { first: { year: 2011, units: 105 }, last: { year: 2011, units: 105 }, peak: { year: 2011, units: 105 } };
    expect(keys(base({ stab: st }))).not.toContain("stab");
    const v = candidates(
      base({
        status: {
          vacate: {
            open: 2,
            open_units: 2,
            total: 3,
            orders: [
              ["2026-01-10", "Partial", "Fire damage", 1, null],
              ["2015-12-01", "Partial", "Fire damage", 1, null],
            ],
          },
        },
      }),
    ).find((x) => x.key === "vacate")!;
    expect(v.title).toBe("An apartment here is under an order to vacate, the latest after fire damage in January 2026.");
    expect(v.body).toContain("shows no date the order was lifted");
  });
  test("a landmark older than PLUTO's year keeps the age line off", () => {
    const h = candidates(base({ lot: lot({ y: 1900 }), status: { landmark: { landmark: "Snug Harbor", built: "1831-1833" } } }));
    expect(h.map((x) => x.key)).not.toContain("age");
  });
  test("spot-check: a $0 deed is no sale, an equal-height plan says so, and quiet means every agency", () => {
    const sales = (usd: number) => ({ deeds: { sales: [["2021-05-03", usd, 1, null]] } }) as unknown as Partial<HomeFacts>;
    expect(candidates(base({ lot: lot({ c: "C1" }), ...sales(0) })).map((x) => x.key)).not.toContain("sold");
    expect(candidates(base({ lot: lot({ c: "C1" }), ...sales(9_000_000) })).map((x) => x.key)).toContain("sold");
    const plan = (stories: number) =>
      candidates(base({ lot: lot({ f: 6 }), planned: { stories, distM: 40, side: "north", status: "approved" } as HomeFacts["planned"] }))
        .find((x) => x.key === "planned")!.body;
    expect(plan(6)).toContain("the same height as this building");
    expect(plan(4)).toContain("lower than this building's 6");
    expect(keys(base({ lot: lot({ e: { ecb: [END - 2, 3] } }) }))).not.toContain("quiet");
    expect(keys(base({ lot: lot({ e: { dobcomp: [END - 1, 1] } }) }))).not.toContain("quiet");
  });
});

test("rats found on one or two inspections long ago don't lead the report (home report audit, Nov 30)", () => {
  const rat = (n: number, rats: number, ago: number) => candidates(base({ rat: { n, rats, lastRats: 200 - ago }, end: 200 })).some((x) => x.key === "rats");
  expect(rat(1, 1, 23)).toBe(false);
  expect(rat(2, 1, 12)).toBe(false);
  expect(rat(1, 1, 2)).toBe(true);
  expect(rat(4, 1, 23)).toBe(true);
});

test("open hazards on a lot that is a whole complex say they are for every building on it (Parkchester, audit Nov 30)", () => {
  const h = candidates(base({ lot: lot({ u: 3857 }), open: { all: 3160, c: 1026 } })).find((x) => x.key === "hazard")!;
  expect(h.title).toContain("across 3,857 homes");
  expect(h.body).toContain("every building on this lot, about 1 for every 4 homes");
});

test("a whole-building sale is news only where renters live, and only while the owner is new (spot-check, Nov 30)", () => {
  const sold = (u: number, d: string) =>
    candidates(base({ lot: lot({ c: u < 3 ? "A1" : "C1", u, ut: u }), deeds: { sales: [[d, 900_000, 1, null]] } } as unknown as Partial<HomeFacts>)).find((x) => x.key === "sold");
  expect(sold(1, "2025-03-01")).toBeUndefined();
  expect(sold(2, "2025-03-01")).toBeUndefined();
  const fresh = sold(8, "2025-03-01")!;
  expect(fresh.tag).toBe("new owner");
  expect(fresh.body).toContain("A new owner");
  const old = sold(8, "2019-02-01")!;
  expect(old.tag).toBe("owner");
  expect(old.body).not.toContain("new owner");
});

test("a NYCHA lot where HPD writes violations is public housing under private management (PACT)", () => {
  const kind = (e: Lot["e"]) => candidates(base({ lot: lot({ o: "NYC HOUSING AUTHORITY", e }) })).find((x) => x.key === "kind")!;
  expect(kind({}).title).toContain("run by the city's Housing Authority");
  expect(kind({ hpdviol: [END - 30, 9] }).title).toContain("run by the city's Housing Authority");
  const pact = kind({ hpdviol: [END - 3, 2, END - 1, 4] });
  expect(pact.title).toContain("PACT");
  expect(pact.body).toContain("HPD");
});

describe("open hazards say when they were issued (35 Hope St, Dec 7)", () => {
  const v = (issued: string, text = "Repair the broken door") => ({
    id: issued, cls: "C", text, where: null, issued, status: null, rentImpairing: false, story: null, apt: null, storyText: null,
  });
  test("an old no-hot-water order is dated, and a set whose newest is two years old isn't 'right now'", () => {
    const h = candidates(
      base({ lot: lot({ u: 29 }), open: { all: 27, c: 5 }, worst: [v("2024-09-12"), v("2020-03-01"), v("2008-06-02", "Provide hot water at all hot water fixtures"), v("2008-06-02"), v("2008-06-02")] }),
    ).find((x) => x.key === "hazard");
    expect(h?.title).toBe("5 immediately hazardous violations are open here (issued 2008 to 2024), including no hot water from 2008.");
    expect(h?.tag).toBe("still open");
  });
  test("one issued this year stays 'right now'", () => {
    const h = candidates(base({ open: { all: 3, c: 2 }, worst: [v("2026-10-01"), v("2026-09-01")] })).find((x) => x.key === "hazard");
    expect(h?.title).toBe("2 immediately hazardous violations are still open here (issued in 2026).");
    expect(h?.tag).toBe("right now");
  });
  test("a capped list names only the newest year", () => {
    const h = candidates(base({ open: { all: 300, c: 40 }, worst: [v("2026-10-01"), v("2025-09-01")] })).find((x) => x.key === "hazard");
    expect(h?.title).toContain("(the newest issued in 2026)");
  });
});
