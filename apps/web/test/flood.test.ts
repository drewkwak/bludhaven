import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { studyOf, STUDIES } from "../src/features/studies/data.server";
import { ALL_STUDY_CARDS, studiesFor } from "../src/features/studies/cards";
import { studyAsked } from "../src/features/studies/asked";
import type { FloodStudy } from "../src/features/studies/flood.server";
import {
  countAtLevel,
  countInRain,
  decode,
  firstReached,
  groundRange,
  marksFor,
  nearbyCso,
  oddsToday,
  RAIN,
  type FloodPayload,
} from "../src/features/studies/floodSim";

const floods = STUDIES.filter((s): s is FloodStudy => s.kind === "flood");
const load = (st: FloodStudy) => {
  const file = join(import.meta.dir, "../public", st.src.split("?")[0]!);
  return decode(JSON.parse(readFileSync(file, "utf8")) as FloodPayload);
};
const hundreds = (v: number) => (Math.round(v / 100) * 100).toLocaleString("en-US");

test("there are flood stories for Greenpoint, Red Hook, Long Island City and the Rockaways", () => {
  expect(floods.map((s) => s.slug).sort()).toEqual([
    "greenpoint-flood",
    "long-island-city-flood",
    "red-hook-flood",
    "rockaways-flood",
  ]);
});

for (const st of floods) {
  const f = load(st);
  const MK = marksFor(st.bfe);
  describe(st.slug, () => {
    test("decodes one fill and ground height per neighborhood cell, and a full BBL per building", () => {
      const here = f.grid.kind.filter((k) => k === 2).length;
      expect(f.grid.kind.length).toBe(f.grid.nx * f.grid.ny);
      expect(f.grid.fill.length).toBe(here);
      expect(f.grid.ground.length).toBe(here);
      for (const r of f.grid.rain) expect(r.length).toBe(here);
      expect(f.lots.length).toBeGreaterThan(1000);
      for (const l of f.lots) expect(l.bbl).toMatch(/^[34]\d{9}$/);
    });
    test("an ordinary high tide reaches almost no homes", () => {
      const total = f.lots.reduce((a, l) => a + l.units, 0);
      expect(countAtLevel(f, MK[0]!.h).homes).toBeLessThanOrEqual(total * 0.001);
    });
    test("the figure in the headline is the simulation at FEMA's 100-year level", () => {
      expect(st.figure).toBe(hundreds(countAtLevel(f, MK[1]!.h).homes));
      expect(st.title).toContain(st.figure);
    });
    test("more water never reaches fewer buildings", () => {
      let prev = countAtLevel(f, 0);
      for (let h = 0.5; h <= 20; h += 0.5) {
        const c = countAtLevel(f, h);
        expect(c.buildings).toBeGreaterThanOrEqual(prev.buildings);
        expect(c.homes).toBeGreaterThanOrEqual(prev.homes);
        expect(c.floorHomes).toBeLessThanOrEqual(c.homes);
        expect(c.belowGround).toBeLessThanOrEqual(c.homes);
        prev = c;
      }
    });
    test("heavier rain floods more homes", () => {
      const c = RAIN.map((_, k) => countInRain(f, k).homes);
      expect(c[2]!).toBeGreaterThan(c[0]!);
      expect(c[0]!).toBeGreaterThan(0);
    });
    test("every building says when the water first reaches it, and the 100-year storm reads as 1% a year", () => {
      for (const l of f.lots.slice(0, 200)) expect(firstReached(l, MK).length).toBeGreaterThan(0);
      for (const m of MK) expect(m.odds.length).toBeGreaterThan(10);
      const low = f.lots.find((l) => l.door > MK[0]!.h && l.door <= MK[1]!.h)!;
      expect(oddsToday(low, MK)).toContain("1%");
    });
    test("has map labels inside the grid, a ground range and an outline of Sandy", () => {
      for (const lb of st.labels) {
        expect(lb.x).toBeGreaterThanOrEqual(0);
        expect(lb.x).toBeLessThanOrEqual(f.grid.nx * f.grid.cell);
        expect(lb.y).toBeGreaterThanOrEqual(0);
        expect(lb.y).toBeLessThanOrEqual(f.grid.ny * f.grid.cell);
      }
      const [lo, hi] = groundRange(f);
      expect(hi).toBeGreaterThan(lo);
      expect(f.sandy.length).toBeGreaterThan(0);
      expect(nearbyCso(f)).toBeGreaterThan(0);
    });
    test("is approved, linked from its neighborhood pages, and asked for by a flood question there", () => {
      expect(st.approved).toBe(true);
      const card = ALL_STUDY_CARDS.find((c) => c.slug === st.slug)!;
      expect(card.nta.length).toBeGreaterThan(0);
      for (const n of card.nta) expect(studiesFor({ nta: n }, ALL_STUDY_CARDS).map((c) => c.slug)).toContain(st.slug);
      expect(studyAsked(`will ${st.place.replace(/^the /, "")} flood`, ALL_STUDY_CARDS)?.slug).toBe(st.slug);
    });
  });
}

describe("marks", () => {
  test("follow the place's FEMA level, with the 2050s and 2100 seas on top", () => {
    expect(marksFor(10).map((m) => m.h)).toEqual([2.3, 10, 12.5, 16.3]);
    expect(marksFor(9).map((m) => m.h)).toEqual([2.3, 9, 11.5, 15.3]);
    expect(marksFor(9)[2]!.odds).toContain("about the size of Sandy");
    expect(marksFor(10)[2]!.odds).toContain("bigger than Sandy");
  });
});

test("place pages link only their own studies, and Greenpoint's toxic question still finds the toxic study", () => {
  expect(studiesFor({ nta: "QN1402" }, ALL_STUDY_CARDS).map((c) => c.slug)).toEqual(["rockaways-flood"]);
  expect(studiesFor({ zip: "11101" }, ALL_STUDY_CARDS).map((c) => c.slug)).toEqual(["long-island-city-flood"]);
  expect(studiesFor({ nta: "MN0501" }, ALL_STUDY_CARDS)).toHaveLength(0);
  expect(studyAsked("is greenpoint toxic", ALL_STUDY_CARDS)?.slug).toBe("is-greenpoint-toxic");
  expect(studyAsked("red hook rent", ALL_STUDY_CARDS)).toBeUndefined();
  for (const c of ALL_STUDY_CARDS) expect(studyOf(c.slug)?.approved).toBe(true);
});
