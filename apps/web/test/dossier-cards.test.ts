import { describe, expect, test } from "bun:test";
import { monthIndex, type Lot, BUILDING_LANES } from "@bludhaven/schema/building";
import { SALE_ODDS, saleWatch } from "../src/features/dossier/afterSale";
import { buildingClass, prettyAddress, prettyOwner, ratioText, rentChange, niceStep } from "../src/features/dossier/format";
import { headerNames, lotName } from "../src/features/dossier/meta";
import { PLAIN, PLAIN_LANES } from "../src/features/dossier/plainLanes";
import { busiestHref, laneHref, layerLaneHref } from "../src/features/dossier/links";
import { labelSides } from "../src/features/dossier/markLabels";
import { openCounts, youngPeak } from "../src/features/dossier/card";
import { classWords, openViolationsOf, plainViolation, type OpenViolationsLot } from "../src/features/dossier/openviol";
import { aOrAn, candidates, type HomeFacts, statusCandidates } from "../src/features/dossier/headlines";
import { lifeOf } from "../src/features/dossier/life";
import { thinTicks } from "../src/features/dossier/thinTicks";
import { median, ordinal, percentileOf, quantiles, stand, standSentence } from "../src/features/dossier/stand";
import { busiestPeriods, readoutItems } from "../src/features/dossier/stripReadout";
import type { StripLane } from "../src/features/dossier/EventStrip";
import { clampView, coverSize, zoomAbout } from "../src/features/dossier/stage/panView";

describe("afterSale", () => {
  const end = monthIndex(2025, 6);
  const lot = (e: Lot["e"], rs?: number[]): Lot => ({
    a: null,
    z: null,
    t: null,
    u: 8,
    ut: 8,
    y: 1931,
    f: 3,
    c: "C1",
    lu: "2",
    lon: null,
    lat: null,
    e,
    ...(rs ? { rs } : {}),
  });
  const sold = monthIndex(2025, 1);

  test("a stabilized building sold within two years gets the warning, with construction complaints counted from the sale", () => {
    const w = saleWatch(
      lot(
        { sales: [sold, 1], dobcomp: [sold - 3, 1, sold + 1, 3], "dobcomp:7J": [sold - 3, 1, sold + 1, 2] },
        [2023, 6, 2024, 6],
      ),
      end,
    );
    expect(w?.construction).toBe(2);
    expect(w?.complaints).toBe(3);
    expect(w?.ago).toBe(5);
    expect(w?.before).toEqual({ year: 2024, units: 6 });
    expect(w?.odds).toBe(SALE_ODDS.some);
  });

  test("no warning without a recent sale or without stabilized apartments", () => {
    expect(saleWatch(lot({ sales: [monthIndex(2022, 1), 1] }, [2021, 6]), end)).toBeNull();
    expect(saleWatch(lot({ sales: [sold, 1] }), end)).toBeNull();
    expect(saleWatch(lot({ sales: [sold, 1] }, [2023, 0, 2024, 0]), end)).toBeNull();
  });

  test("a build without the category split says nothing about construction complaints", () => {
    const w = saleWatch(lot({ sales: [sold, 1], dobcomp: [sold + 2, 4] }, [2024, 6]), end);
    expect(w?.construction).toBeNull();
    expect(w?.complaints).toBe(4);
    const quiet = saleWatch(lot({ sales: [sold, 1] }, [2024, 6]), end);
    expect(quiet?.construction).toBe(0);
    expect(quiet?.odds).toBe(SALE_ODDS.none);
  });
});

describe("dossier", () => {
  describe("dossier formatting", () => {
    test("DOF addresses read as addresses", () => {
      expect(prettyAddress("350 5 AVENUE")).toBe("350 5th Avenue");
      expect(prettyAddress("1 W 33 ST")).toBe("1 West 33rd Street");
      expect(prettyAddress("350 5TH AVE")).toBe("350 5th Avenue");
      expect(prettyAddress("12-14 E 112 ST")).toBe("12-14 East 112th Street");
      expect(prettyAddress(null)).toBeNull();
      // "ST" before a name is Saint.
      expect(prettyAddress("306 ST JAMES PLACE")).toBe("306 Saint James Place");
      expect(prettyAddress("4 ST MARKS PL")).toBe("4 Saint Marks Place");
      expect(prettyAddress("800 ST NICHOLAS AVENUE")).toBe("800 Saint Nicholas Avenue");
      expect(prettyAddress("100 ST JOHNS PL")).toBe("100 Saint Johns Place");
    });

    test("owner names keep corporate suffixes upper case", () => {
      expect(prettyOwner("350 FIFTH AVENUE LLC")).toBe("350 Fifth Avenue LLC");
    });

    test("building classes name the kind of building", () => {
      expect(buildingClass("C1")).toBe("walk-up apartment building");
      expect(buildingClass("D1")).toBe("elevator apartment building");
      expect(buildingClass("D4")).toBe("co-op apartment building");
      expect(buildingClass(null)).toBeNull();
    });

    test("a rent change is clear only beyond the combined margin", () => {
      expect(rentChange({ v: 2000, m: 100 }, { v: 2300, m: 100 })!.clear).toBe(true);
      expect(rentChange({ v: 2000, m: 200 }, { v: 2200, m: 200 })!.clear).toBe(false);
      expect(rentChange({ v: null, m: null }, { v: 2200, m: 200 })).toBeNull();
    });
  });

  describe("counts against the typical place", () => {
    test("ratios read as multiples", () => {
      expect(ratioText(10898, 1771)).toBe("6.2×");
      expect(ratioText(12, 1)).toBe("12×");
      expect(ratioText(4, 10)).toBe("0.4×");
      expect(ratioText(102, 100)).toBe("same");
      expect(ratioText(0, 5)).toBe("none");
      expect(ratioText(5, 0)).toBeNull();
      expect(ratioText(null, 5)).toBeNull();
    });
  });

  describe("grid steps", () => {
    test("round up to 1, 2, 2.5 or 5 times a power of ten", () => {
      expect(niceStep(370)).toBe(500);
      expect(niceStep(1800)).toBe(2000);
      expect(niceStep(2100)).toBe(2500);
      expect(niceStep(0.3)).toBe(1);
    });
  });

  describe("building report card", () => {
    test("reads open violations, bedbugs, rats, sales and stabilized units from the lot", async () => {
      const { lastBedbug, openViolations, rodents, sales, stabilized } = await import("../src/features/dossier/card");
      const lot = {
        a: null, z: null, t: null, u: 20, ut: 20, y: null, f: null, c: null, lu: null, lon: null, lat: null,
        e: {
          "hpdviol.open": [185, 4, 293, 2], "hpdviol.open:C": [185, 4],
          bedbug: [253, 1, 264, 1], "bedbug.units": [253, 3],
          rodent: [254, 2, 266, 1], "rodent:FAILED FOR RAT ACTIVITY": [266, 1],
          sales: [231, 1, 312, 2], "sales.usd": [231, 4_800_000],
        },
        rs: [2007, 20, 2017, 18, 2024, 9],
      };
      expect(openViolations(lot)).toEqual({ all: 6, c: 4, b: 0, a: 0 });
      expect(lastBedbug(lot)).toEqual({ m: 264, units: 0, filings: 2 });
      expect(rodents(lot, 250, 270)).toEqual({ n: 3, rats: 1, lastRats: 266 });
      expect(sales(lot)).toEqual([{ m: 312, n: 2, usd: null }, { m: 231, n: 1, usd: 4_800_000 }]);
      const st = stabilized(lot)!;
      expect([st.first.year, st.last.units, st.peak.year]).toEqual([2007, 9, 2007]);
      expect(stabilized({ ...lot, rs: undefined })).toBeNull();
      // A filing season spread over two months counts both; a doubled year isn't the peak.
      expect(lastBedbug({ ...lot, e: { bedbug: [263, 1, 264, 1], "bedbug.units": [263, 8, 264, 11] } })!.units).toBe(19);
      const pk = stabilized({ ...lot, rs: [2018, 142, 2021, 120, 2022, 229, 2023, 113, 2024, 111] })!;
      expect([pk.peak.year, pk.peak.units]).toEqual([2018, 142]);
    });
  });
});

describe("headerNames", () => {
  describe("a building page's name (QA-206)", () => {
    test("a landmark by its name, with the typed and listed addresses under it", () => {
      expect(headerNames("Empire State Building", "350 5th Avenue", "338 5th Avenue")).toEqual({
        title: "Empire State Building",
        under: "350 5th Avenue · tax lot listed as 338 5th Avenue",
      });
      expect(headerNames("Empire State Building", undefined, "338 5th Avenue")).toEqual({
        title: "Empire State Building",
        under: "338 5th Avenue",
      });
    });
    test("otherwise the typed address over the lot's, or the lot's alone", () => {
      expect(headerNames(undefined, "1 Stuyvesant Oval", "240 1st Avenue")).toEqual({
        title: "1 Stuyvesant Oval",
        under: "Tax lot listed as 240 1st Avenue",
      });
      expect(headerNames(undefined, undefined, "240 1st Avenue")).toEqual({ title: "240 1st Avenue", under: null });
    });
  });

  test("a complex named only by its benchmarking filings goes by that name; a landmark or CommonPlace name comes first", () => {
    expect(lotName({ complex: { name: "Lefrak City" } })).toBe("Lefrak City");
    expect(lotName({ named: { name: "Stuyvesant Town" }, complex: { name: "Stuyvesant Town Peter Cooper Village" } })).toBe("Stuyvesant Town");
    expect(lotName({ landmark: { landmark: "Empire State Building" }, complex: { name: "Other" } })).toBe("Empire State Building");
    expect(lotName({ complex: { name: " " } })).toBeUndefined();
    expect(lotName(null)).toBeUndefined();
  });
});

describe("lane-words", () => {
  test("every lane named by an agency's initials has words for the summary", () => {
    for (const l of BUILDING_LANES) if (/^(HPD|DOB|ECB)\b/.test(l.label)) expect(PLAIN_LANES[l.key]).toBeDefined();
    const words = Object.values(PLAIN_LANES).flatMap((p) => [p.many, p.one]);
    expect(words.join(" ")).not.toMatch(/\b(HPD|DOB|ECB)\b/);
  });

  test("every language names the same record types", () => {
    for (const t of Object.values(PLAIN)) expect(Object.keys(t).sort()).toEqual(Object.keys(PLAIN_LANES).sort());
  });
});

describe("laneHref", () => {
  test("a clicked count opens the building page on its lane", () => {
    expect(laneHref("1009720001", "hpdcomp")).toBe("/b/1009720001#lane-hpdcomp");
    expect(laneHref("1009720001", "hpdviol:C")).toBe("/b/1009720001#lane-hpdviol-c");
    expect(laneHref("1009720001", "rodent:active")).toBe("/b/1009720001#lane-rodent");
    expect(laneHref("1009720001", "311:Noise")).toBe("/b/1009720001#lane-311");
    expect(laneHref("1009720001", "sales.usd")).toBe("/b/1009720001#lane-sales");
    expect(laneHref("1009720001", "nothing")).toBe("/b/1009720001#strip");
    expect(laneHref("1009720001")).toBe("/b/1009720001#strip");
  });

  test("a map layer opens its building lane, else the whole strip (QA-49)", () => {
    expect(layerLaneHref("1009720001", "hpd")).toBe("/b/1009720001#lane-hpdviol");
    expect(layerLaneHref("1009720001", "rodents")).toBe("/b/1009720001#lane-rodent");
    expect(layerLaneHref("1009720001", "nypd")).toBe("/b/1009720001#strip");
  });

  test("a most-active building opens on the records behind its number (QA-49)", () => {
    expect(busiestHref("1008350041", 282)).toBe("/b/1008350041#lane-hpdviol");
    expect(busiestHref("1008350041", 0)).toBe("/b/1008350041#strip");
  });
});

describe("markLabels", () => {
  describe("sale labels on the event strip (QA-109)", () => {
    test("a label near the end turns left, so it never runs into the column headers", () => {
      expect(labelSides([0.2])).toEqual(["right"]);
      expect(labelSides([0.95])).toEqual(["left"]);
    });
    test("two sales close together: the later one keeps its label, the earlier one moves or drops", () => {
      // 58 Elizabeth St: two sales a few years apart near the strip's end overlapped.
      expect(labelSides([0.8, 0.9])).toEqual([null, "left"]);
      expect(labelSides([0.6, 0.9])).toEqual(["right", "left"]);
      expect(labelSides([0.5, 0.55])).toEqual(["left", "right"]);
    });
  });
});

describe("opencounts", () => {
  const lot = {
    e: { "hpdviol.open": [100, 12], "hpdviol.open:C": [100, 2], "hpdviol.open:B": [100, 10] },
  } as unknown as Lot;

  describe("openCounts", () => {
    test("the live open list wins, so the report card and Still open agree", () => {
      expect(openCounts(lot, { C: 3, B: 9, A: 1 })).toEqual({ all: 13, c: 3, b: 9, a: 1 });
    });
    test("falls back to the monthly lane when the live list is missing or empty", () => {
      expect(openCounts(lot, null).all).toBe(12);
      expect(openCounts(lot, {}).all).toBe(12);
    });
    test("class I orders are not counted as open violations (spot-check)", () => {
      expect(openCounts(lot, { C: 1, I: 4 })).toEqual({ all: 1, c: 1, b: 0, a: 0 });
      expect(openCounts(lot, { I: 4 }).all).toBe(0);
    });
  });
});

describe("openviol", () => {
  describe("open HPD violations by name", () => {
    test("drops the code citation and the location tail, and calms the capitals", () => {
      expect(plainViolation("SECTION 27-2017.1 HMC: ABATE THE NUISANCE CONSISTING OF MICE IN THE ENTIRE APARTMENT LOCATED AT APT 3F, 3rd STORY, 1st APARTMENT FROM EAST AT SOUTH"))
        .toBe("Abate the nuisance consisting of mice in the entire apartment");
      expect(plainViolation("§ 27-2005 ADM CODE PROPERLY REPAIR THE BROKEN OR DEFECTIVE PLASTERED SURFACES")).toBe("Properly repair the broken or defective plastered surfaces");
      expect(plainViolation("D26-41.03 ADM CODE FILE WITH THIS DEPARTMENT A REGISTRATION STATEMENT")).toBe("File with this department a registration statement");
      expect(plainViolation(null)).toBe("No description on file");
      expect(plainViolation("  ")).toBe("No description on file");
    });
    test("rows keep their order, name where, and stop at n", () => {
      const f: OpenViolationsLot = {
        open: { C: 2, B: 5 },
        worst: [
          ["1", "C", "§ 27-2031 ADM CODE PROVIDE HOT WATER", "4B", "4", "2025-02-11", "NOV SENT OUT", true],
          ["2", "C", "LEAD PAINT", null, "2", "2024-12-01", null, null],
          ["3", "B", "REPAIR DOOR", " ", null, null, null, false],
        ],
      };
      const r = openViolationsOf(f, 2);
      expect(r.map((x) => x.id)).toEqual(["1", "2"]);
      expect(r[0]).toMatchObject({ cls: "C", text: "Provide hot water", where: "Apartment 4B", rentImpairing: true });
      expect(r[1]!.where).toBe("Floor 2");
      expect(openViolationsOf(f)[2]!.where).toBeNull();
      expect(openViolationsOf(undefined)).toEqual([]);
      expect(classWords("C")).toBe("Immediately hazardous");
    });
  });
});

describe("own-address", () => {
  const END = monthIndex(2026, 11);
  const lot = (x: Partial<Lot> = {}): Lot =>
    ({
      a: "1 EXAMPLE PLACE",
      z: "10009",
      t: null,
      u: 55,
      ut: 55,
      y: 1934,
      f: 6,
      c: "D1",
      lu: "2",
      lon: null,
      lat: null,
      e: {},
      ...x,
    });
  const heat = (n: number, homes = 55): HomeFacts => ({
    bbl: "4000010001",
    end: END,
    // n complaints in January 2026, the last full heat season.
    lot: lot({ u: homes, ut: homes, e: { "hpdcomp:HEAT/HOT WATER": [monthIndex(2026, 1), n] } }),
  });
  const find = (f: HomeFacts, key: string) => candidates(f).find((h) => h.key === key);

  test("a few heat complaints for the size are said, but don't lead", () => {
    const h = find(heat(4), "heat")!;
    expect(h.score).toBeLessThan(62);
    expect(h.body).toContain("most apartment buildings had none");
  });

  test("many heat complaints for the size still lead", () => {
    const h = find(heat(20), "heat")!;
    expect(h.score).toBeGreaterThanOrEqual(80);
    expect(h.body).toContain("That's a lot");
  });

  test("a building next door reads with the right article", () => {
    const title = (stories: number) =>
      find(
        { ...heat(0), planned: { stories, distM: 40, side: "west", status: "permitted" } as HomeFacts["planned"] },
        "planned",
      )!.title;
    expect(title(11)).toMatch(/^An 11-story/);
    expect(title(8)).toMatch(/^An 8-story/);
    expect(title(14)).toMatch(/^A 14-story/);
    expect([18, 80, 110, 7].map(aOrAn)).toEqual(["An", "An", "A", "A"]);
  });

  test("evictions lead only when they are many for the building's size", () => {
    const ev = (n: number, homes = 40): HomeFacts => ({
      bbl: "2000010001",
      end: END,
      lot: lot({ u: homes, ut: homes, e: { evict: [monthIndex(2025, 3), n - 1, monthIndex(2026, 9), 1] } }),
    });
    const many = find(ev(6), "evict")!;
    expect(many.title).toBe("City marshals evicted 6 households here in three years, the latest in September 2026.");
    expect(many.score).toBeGreaterThanOrEqual(80);
    expect(find(ev(3), "evict")!.score).toBeLessThan(80);
    // One in a large building, or two among 100 homes, is routine.
    expect(find(ev(1), "evict")).toBeUndefined();
    expect(find(ev(2, 100), "evict")).toBeUndefined();
  });
});

describe("plain-words", () => {
  const END = monthIndex(2026, 11);
  const lot = {
    a: "1 EXAMPLE PLACE",
    z: "10009",
    t: null,
    u: 120,
    ut: 120,
    y: 1952,
    f: 6,
    c: "C1",
    lu: "2",
    e: {},
  } as unknown as Lot;
  const status = {
    aep: { start: "2025-03-01", status: "Active" },
    heat: { start: "2025-01-15", status: "Active" },
    ucp: { issued: "2025-06-01", status: "Open" },
    conh: { added: "2024-04-01" },
    vacate: { open: 1, open_units: 4, total: 1, orders: [["2026-05-01", "Partial", "Fire", 4, null]] },
    taxbreak: { year: 2026, ends: 2027, programs: [["J-51", "1920", "J51", 2012, 2027, 1]] },
  };

  describe("plain words", () => {
    const hs = statusCandidates(status as never, END, 120);
    test("every headline that names HPD says it is the city's housing agency", () => {
      const named = hs.filter((h) => /\bHPD\b/.test(h.title + h.body));
      expect(named.length).toBeGreaterThan(0);
      for (const h of named) expect(h.title + h.body).toContain("housing agency");
    });
    test("a tax break says what it is for", () => {
      expect(hs.find((h) => h.key.startsWith("taxbreak"))!.body).toContain(
        "J-51 is a city property tax cut for renovating",
      );
    });
    test("a vacate order says why the city empties homes", () => {
      expect(hs.find((h) => h.key === "vacate")!.body).toContain("unsafe to live in");
    });
    test("the timeline names a tax break by what it is for, not the roll's code", () => {
      const st = {
        taxbreak: { year: 2026, ends: 2035, programs: [["421-a", "5113", "421A 15 YR NO CAP", 2020, 2035, 1]] },
      };
      const texts = lifeOf(lot, st as never, null, false, 2026).map((e) => e.text);
      expect(texts).toContain("421-a tax break (for building new apartments) began, tied to 1 home.");
      expect(texts.join(" ")).not.toContain("NO CAP");
    });
  });
});

describe("thinTicks", () => {
  const years = (from: number, to: number, step: number): [number, string][] => {
    const out: [number, string][] = [];
    for (let y = from; y <= to; y += step) out.push([y - from, String(y)]);
    return out;
  };

  describe("thinTicks", () => {
    const ticks = years(2010, 2026, 2); // 9 labels over 17 years
    test("keeps every label when each has room", () => {
      expect(thinTicks(ticks, 17, 800)).toHaveLength(9);
    });
    test("drops labels on a narrow axis so none overlap", () => {
      const kept = thinTicks(ticks, 17, 200);
      const gap = ((kept[1]![0] - kept[0]![0]) / 17) * 200;
      expect(gap).toBeGreaterThanOrEqual(44);
      expect(kept[0]![1]).toBe("2010");
    });
    test("keeps at most five before the width is known", () => {
      expect(thinTicks(ticks, 17, 0).length).toBeLessThanOrEqual(5);
    });
  });
});

describe("young-stab", () => {
  const st = { first: { year: 2017 }, peak: { year: 2017 } };
  test("first bills within five years of being built, at the peak: young", () => {
    expect(youngPeak(st, 2013)).toBe(true);
  });
  test("an old building, a later peak or no year built: not young", () => {
    expect(youngPeak(st, 1952)).toBe(false);
    expect(youngPeak({ first: { year: 2015 }, peak: { year: 2017 } }, 2013)).toBe(false);
    expect(youngPeak(st, null)).toBe(false);
  });
});

describe("stand", () => {
  const xs = Array.from({ length: 101 }, (_, i) => 1000 + i * 10); // 1000..2000

  describe("where a place stands", () => {
    test("percentiles count values below and half the ties", () => {
      expect(percentileOf([1, 2, 3, 4], 3)).toBe(62.5);
      expect(percentileOf([1, 2, 3, 4], 0)).toBe(0);
      expect(percentileOf([1, 2, 3, 4], 9)).toBe(100);
      expect(percentileOf([], 1)).toBe(0);
    });

    test("quantiles interpolate and span the range", () => {
      const q = quantiles(xs);
      expect(q).toHaveLength(101);
      expect(q[0]).toBe(1000);
      expect(q[50]).toBe(1500);
      expect(q[100]).toBe(2000);
    });

    test("the margin becomes a range of percentiles", () => {
      const s = stand("amount", xs, 1500, 200, [1200, 1800]);
      expect(Math.round(s.pct)).toBe(50);
      expect(Math.round(s.pctLo)).toBe(30);
      expect(Math.round(s.pctHi)).toBe(70);
      expect(s.of).toBe(101);
      expect(standSentence(s, "tracts")).toBe("Higher than 50% of tracts. Within its margin of error it could sit anywhere from the 30th to the 70th percentile.");
    });

    test("a tight margin gets a short sentence, and the ends are never claimed", () => {
      expect(standSentence(stand("amount", xs, 1500, 10, []), "tracts")).toBe("Higher than 50% of tracts.");
      expect(standSentence(stand("amount", xs, 5000, 0, []), "tracts")).toBe("Higher than 99% of tracts.");
    });

    test("a top-coded estimate is open above", () => {
      const s = stand("amount", xs, 1900, 100, [], true);
      expect(s.hi).toBe(1900);
      expect(s.pctHi).toBe(100);
      expect(standSentence(s, "tracts")).toContain("likely higher");
    });

    test("median and ordinals", () => {
      expect(median([3, null, 1, 2])).toBe(2);
      expect(median([1, 2, 3, 4])).toBe(2.5);
      expect(median([null])).toBeNull();
      expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd"]);
    });
  });
});

describe("strip-readout", () => {
  const lane = (key: string, label: string, cells: [number, number][], strong?: [number, number][]): StripLane => ({
    key,
    label,
    cells: new Map(cells),
    ...(strong ? { strong: new Map(strong) } : {}),
    from: 0,
    recent: null,
    total: null,
  });

  const lanes = [
    lane(
      "a",
      "Housing code violations",
      [
        [1, 2],
        [3, 1],
      ],
      [[1, 1]],
    ),
    lane("b", "Evictions", [
      [1, 1],
      [2, 4],
    ]),
    lane("c", "Permits issued", [[3, 6]]),
  ];
  const fmt = (p: number) => `P${p}`;

  describe("strip readout", () => {
    test("lists only lanes with a record in the period", () => {
      expect(readoutItems(lanes, 2).map((x) => x.label)).toEqual(["Evictions"]);
      expect(readoutItems(lanes, 0)).toEqual([]);
    });

    test("ranks periods by readout length, busiest first", () => {
      expect(busiestPeriods(lanes, 0, 3, fmt)).toEqual([1, 3, 2]);
    });

    test("returns every period when there are fewer than k, ties in order", () => {
      expect(busiestPeriods([], 5, 6, fmt)).toEqual([5, 6]);
    });
  });
});

describe("panmap", () => {
  test("the picture covers the box at its drawn shape", () => {
    expect(coverSize(600, 400)).toEqual({ cw: 600, ch: 400 });
    // A tall box: the picture is as tall as the box, wider than it.
    expect(coverSize(300, 400)).toEqual({ cw: 600, ch: 400 });
  });

  test("a view never zooms out past the box or moves past an edge", () => {
    expect(clampView({ x: 500, y: 0, k: 0.5 }, 600, 400)).toEqual({ x: 0, y: 0, k: 1 });
    // At twice the size there is half the picture's width to move either way.
    expect(clampView({ x: 9999, y: -9999, k: 2 }, 600, 400)).toEqual({ x: 300, y: -200, k: 2 });
    expect(clampView({ x: 0, y: 0, k: 99 }, 600, 400).k).toBe(8);
  });

  test("zooming about a point keeps that point still", () => {
    const v = zoomAbout({ x: 10, y: -20, k: 2 }, 2, 100, 50);
    // The map point under (100, 50) before: (100 - 10) / 2 = 45 across; after: (100 - v.x) / v.k.
    expect((100 - v.x) / v.k).toBeCloseTo((100 - 10) / 2);
    expect((50 - v.y) / v.k).toBeCloseTo((50 + 20) / 2);
    expect(v.k).toBe(4);
  });
});
