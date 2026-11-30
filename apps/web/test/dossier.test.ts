import { describe, expect, test } from "bun:test";
import { buildingClass, prettyAddress, prettyOwner, ratioText, rentChange, niceStep } from "../src/features/dossier/format";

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
