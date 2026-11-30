import { describe, expect, test } from "bun:test";
import { candidates, homeHeadlines, walkMin, type HomeFacts } from "../src/features/dossier/headlines";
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

  test("walk minutes", () => {
    expect(walkMin(190)).toBe(3);
    expect(walkMin(10)).toBe(1);
  });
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
  });
});
