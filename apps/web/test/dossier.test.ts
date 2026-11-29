import { describe, expect, test } from "bun:test";
import { buildingClass, prettyAddress, prettyOwner, ratioText, rentChange } from "../src/features/dossier/format";

describe("dossier formatting", () => {
  test("DOF addresses read as addresses", () => {
    expect(prettyAddress("350 5 AVENUE")).toBe("350 5th Avenue");
    expect(prettyAddress("1 W 33 ST")).toBe("1 West 33rd Street");
    expect(prettyAddress("475 TOMPKINS AVE")).toBe("475 Tompkins Avenue");
    expect(prettyAddress("12-14 E 112 ST")).toBe("12-14 East 112th Street");
    expect(prettyAddress(null)).toBeNull();
  });

  test("owner names keep corporate suffixes upper case", () => {
    expect(prettyOwner("350 FIFTH AVENUE LLC")).toBe("350 Fifth Avenue LLC");
  });

  test("building classes name the kind of building", () => {
    expect(buildingClass("C1")).toBe("walk-up apartment building");
    expect(buildingClass("D4")).toBe("elevator apartment building");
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
