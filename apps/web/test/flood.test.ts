import { describe, expect, test } from "bun:test";
import { studyOf } from "../src/features/studies/data.server";
import { STUDY_CARDS, studiesFor } from "../src/features/studies/cards";
import { studyAsked } from "../src/features/studies/asked";
import type { FloodStudy } from "../src/features/studies/flood.server";
import {
  countAtLevel,
  countInRain,
  decode,
  firstReached,
  MARKS,
  oddsToday,
  RAIN,
} from "../src/features/studies/floodSim";

const st = studyOf("greenpoint-flood") as FloodStudy;
const f = decode(st.data);
const near = (v: number, want: number, tol: number) => expect(Math.abs(v - want)).toBeLessThanOrEqual(tol);

describe("greenpoint flood simulation", () => {
  test("decodes one fill and ground height per neighborhood cell", () => {
    const here = f.grid.kind.filter((k) => k === 2).length;
    expect(f.grid.kind.length).toBe(f.grid.nx * f.grid.ny);
    expect(f.grid.fill.length).toBe(here);
    expect(f.grid.ground.length).toBe(here);
    for (const r of f.grid.rain) expect(r.length).toBe(here);
    expect(f.lots.length).toBeGreaterThan(4000);
    for (const l of f.lots) expect(l.bbl).toMatch(/^3\d{9}$/);
  });
  test("an ordinary high tide reaches no building", () => {
    expect(countAtLevel(f, MARKS[0].h).buildings).toBe(0);
  });
  test("the counts in the headline match the simulation", () => {
    near(countAtLevel(f, 10).homes, 3800, 100);
    near(countAtLevel(f, 12.5).homes, 9700, 100);
    expect(st.figure).toBe("3,800");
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
  test("every building says when the water first reaches it", () => {
    for (const l of f.lots.slice(0, 200)) expect(firstReached(l).length).toBeGreaterThan(0);
  });
  test("every slider mark says how likely it is, and buildings reached by the 100-year storm read as at least 1% a year", () => {
    for (const m of MARKS) expect(m.odds.length).toBeGreaterThan(10);
    const low = f.lots.find((l) => l.door > MARKS[0].h && l.door <= MARKS[1].h)!;
    expect(oddsToday(low)).toContain("1%");
  });
  test("is approved and linked from Greenpoint and the places inside it", () => {
    expect(st.approved).toBe(true);
    expect(studiesFor({ nta: "BK0101" }).map((l) => l.slug)).toContain("greenpoint-flood");
    expect(studiesFor({ nta: "MN0501" })).toHaveLength(0);
    expect(STUDY_CARDS.some((c) => c.slug === "greenpoint-flood")).toBe(true);
    expect(studyAsked("will greenpoint flood")?.slug).toBe("greenpoint-flood");
    expect(studyAsked("is greenpoint toxic")?.slug).toBe("is-greenpoint-toxic");
  });
});
