import { describe, expect, test } from "bun:test";
import {
  brandWord,
  energyCell,
  energyView,
  internetCell,
  internetView,
  shareWords,
  speed,
  utilitiesOn,
  UTILITIES_LIVE,
} from "../src/features/dossier/utilityWords";
import { providerLogo } from "../src/features/dossier/providerLogos";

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

  test("nothing on most of the block, or no FCC data: a plain line, never a gap", () => {
    const v = internetView({ as_of: null, offers: [["Spectrum", 40, 1000, 35, 30]] });
    expect(v.best).toBeNull();
    expect(internetCell(v)).toEqual({ v: "Varies by building", sub: "home internet on this block" });
    expect(internetCell(null)).toEqual({ v: "Not on FCC map", sub: "home internet" });
    expect(internetCell(internetView({ as_of: null, offers: [] }))?.v).toBe("Not on FCC map");
  });

  test("brands lose their company suffix", () => {
    expect(brandWord("Starry Inc")).toBe("Starry");
    expect(brandWord("Example Networks, LLC")).toBe("Example Networks");
    expect(brandWord("AT&T")).toBe("AT&T");
    expect(internetView({ as_of: null, offers: [["Starry Inc", 70, 300, 100, 100]] }).rows[0]?.brand).toBe("Starry");
  });

  test("words", () => {
    expect(speed(940)).toBe("940 Mbps");
    expect(speed(1000)).toBe("1 Gbps");
    expect(speed(2300)).toBe("2.3 Gbps");
    expect(shareWords(100)).toBe("whole block");
    expect(shareWords(60)).toBe("most of block");
    expect(shareWords(30)).toBe("part of block");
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

test("on for every building page, and previewable when held back", () => {
  expect(UTILITIES_LIVE).toBe(true);
  expect(utilitiesOn()).toBe(true);
  expect(utilitiesOn("utilities")).toBe(true);
});

describe("Nov 30 audit fixes", () => {
  test("0/0 rows are dropped, and one provider's technologies group together", async () => {
    const { byProvider } = await import("../src/features/dossier/utilityWords");
    const v = internetView({
      as_of: null,
      offers: [
        ["Astound", 40, 1500, 50, 100],
        ["Astound", 50, 1500, 1500, 30],
        ["T-Mobile", 71, 0, 0, 100],
      ],
    });
    expect(v.rows.map((r) => r.brand)).toEqual(["Astound", "Astound"]);
    expect(byProvider(v.rows).map((p) => [p.brand, p.techs.map((t) => t.tech)])).toEqual([["Astound", ["fiber", "cable"]]]);
  });
  test("nearby blocks say so", () => {
    const v = internetView({ as_of: null, offers: [["Spectrum", 40, 1000, 35, 100]], near: true });
    expect(internetCell(v)?.sub).toBe("best home internet nearby");
  });
  test("a score filed for several lots says how many", () => {
    expect(energyView({ year: "2023", score: 65, grade: "C", shared: 5 })?.shared).toBe(5);
    expect(energyView({ year: "2025", score: 72, grade: "B" })?.shared).toBeNull();
  });
});

describe("provider logos", () => {
  test("the FCC's brand spellings find one logo; others fall back to the name", () => {
    expect(providerLogo("Verizon")?.kind).toBe("word");
    expect(providerLogo("Verizon Fios")).toBe(providerLogo("Verizon"));
    expect(providerLogo("Charter Spectrum")).toBe(providerLogo("Spectrum"));
    expect(providerLogo("AT&T")).toBe(providerLogo("AT & T"));
    expect(providerLogo("T-Mobile Home Internet")?.kind).toBe("mark");
    expect(providerLogo("Starry")).toBeNull();
    expect(providerLogo("Verizonia Fiber")).toBeNull();
  });
});
