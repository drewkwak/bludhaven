import { describe, expect, test } from "bun:test";
import {
  energyCell,
  energyView,
  internetCell,
  internetView,
  shareWords,
  speed,
  utilitiesOn,
  UTILITIES_LIVE,
} from "../src/features/dossier/utilityWords";

describe("internet on the block", () => {
  test("best technology most of the block gets, providers on a good share listed", () => {
    const v = internetView({
      as_of: "2025-06-30",
      offers: [
        ["Verizon Fios", 50, 2300, 2300, 96],
        ["Spectrum", 40, 1000, 35, 100],
        ["T-Mobile Home Internet", 71, 415, 55, 40],
        ["T-Mobile Home Internet", 72, 300, 30, 60],
        ["Tiny Fiber", 50, 5000, 5000, 3],
      ],
    });
    expect(v.best).toEqual({ tech: "fiber", down: 2300 });
    expect(v.fiber).toBe("most");
    expect(v.rows.map((r) => [r.brand, r.tech])).toEqual([
      ["Verizon Fios", "fiber"],
      ["Spectrum", "cable"],
      ["T-Mobile Home Internet", "fixed wireless"],
    ]);
    // The FCC's fixed wireless codes merge into one row, with the best of each.
    expect(v.rows[2]).toMatchObject({ down: 415, up: 55, pct: 60 });
    expect(v.fewer).toBe(1);
    expect(internetCell(v)).toEqual({ v: "Fiber · up to 2.3 Gbps", sub: "best home internet on this block" });
  });

  test("fiber on only part of the block is not the best most can get", () => {
    const v = internetView({
      as_of: null,
      offers: [
        ["Fios", 50, 1000, 1000, 30],
        ["Spectrum", 40, 1000, 35, 100],
      ],
    });
    expect(v.best).toEqual({ tech: "cable", down: 1000 });
    expect(v.fiber).toBe("some");
  });

  test("nothing on most of the block: no basics cell", () => {
    const v = internetView({ as_of: null, offers: [["Spectrum", 40, 1000, 35, 20]] });
    expect(v.best).toBeNull();
    expect(internetCell(v)).toBeNull();
  });

  test("words", () => {
    expect(speed(940)).toBe("940 Mbps");
    expect(speed(1000)).toBe("1 Gbps");
    expect(speed(2300)).toBe("2.3 Gbps");
    expect(shareWords(100)).toBe("nearly every address on the block");
    expect(shareWords(60)).toBe("over half the block");
    expect(shareWords(30)).toBe("part of the block");
  });
});

describe("energy grade", () => {
  test("a scored report gives a grade in words", () => {
    const e = energyView({ year: "2024", score: 78, grade: "B" });
    expect(e?.grade).toBe("B");
    expect(energyCell(e!)).toEqual({ v: "Grade B", sub: "city energy grade, 2024 report" });
  });
  test("no score, no grade (no made-up estimate)", () => {
    expect(energyView({ year: "2024", score: null, grade: null })).toBeNull();
    expect(energyView(null)).toBeNull();
  });
});

test("held back until the first-time-visitor test passes, previewable", () => {
  expect(UTILITIES_LIVE).toBe(false);
  expect(utilitiesOn()).toBe(false);
  expect(utilitiesOn("utilities")).toBe(true);
});
