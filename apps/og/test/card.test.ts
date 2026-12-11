import { describe, expect, test } from "bun:test";
import { buildingCard, compareCard, FACT_MAX, line, pickFacts, placeCard, type Fact } from "../src/card";
import { factsThatFit, project, view } from "../src/render";
import type { BuildingView, PlaceView } from "../../web/src/features/dossier/types";

const m = (y: number, mo = 1) => (y - 2000) * 12 + mo - 1;

const building = (over: Partial<BuildingView> = {}): BuildingView => ({
  bbl: "1008350041",
  lot: { a: "338 5 AVENUE", z: "10001", t: "36061007600", u: 0, ut: 0, y: 1931, f: 102, c: "O4", lu: "5", lon: -73.985712, lat: 40.748451,
    e: { "311": [m(2012), 3, m(2012, 6), 2, m(2020), 4] }, o: "EXAMPLE OVAL LLC" },
  place: { tract: "36061007600", tractName: "Census tract 76", nta: "MN0501", ntaName: "Midtown South-Flatiron-Union Square", borough: "Manhattan" },
  rent: null, owner: null, around: null,
  meta: { set: "x", plutoAsOf: null, owners: true, lots: 1, lanes: [{ key: "311", sources: [], first: m(2010), last: m(2024, 6), lots: 1 }], refreshed: "2026-11-28T00:00:00Z" },
  ...over,
});

const h = (key: string, title: string, tone: Fact["tone"] = "worse") => ({ key, tone, tag: key, title, body: "", href: "", go: "", score: 1 });

describe("share cards", () => {
  test("a landmark is titled by its name, never shows the owner, and falls back to record counts", () => {
    const c = buildingCard(building({ status: { landmark: { landmark: "Empire State Building", style: "Art Deco" } } }));
    expect(c.title).toBe("Empire State Building");
    expect(c.sub).toBe("338 5th Ave · Art Deco landmark · built 1931");
    expect(c.kicker).toBe("Building · Midtown South");
    expect(c.facts.map((f) => f.text)).toEqual(["9 calls to 311 about this address since 2010."]);
    expect(c.map).toEqual({ at: [-73.985712, 40.748451], nta: ["MN0501"], floors: 102 });
    expect(JSON.stringify(c)).not.toContain("OVAL LLC");
  });

  test("a building card leads with the home report's headlines, skipping one that repeats the title", () => {
    const home = { pool: [h("landmark", "This is an official city landmark: Empire State Building."), h("rats", "Rats were found on 4 of the last 19 inspections."), h("stab", "Every apartment here is rent-stabilized.", "better")], basics: {} };
    const c = buildingCard(building({ status: { landmark: { landmark: "Empire State Building" } }, home }));
    expect(c.facts.map((f) => f.tag)).toEqual(["rats", "stab"]);
  });

  test("facts that would not fit two lines give way to ones that do; a lone long one stays", () => {
    const long = { tag: "a", text: "x".repeat(FACT_MAX + 1), tone: "typical" as const };
    const short = { tag: "b", text: "short", tone: "typical" as const };
    expect(pickFacts([long, short, short]).map((f) => f.tag)).toEqual(["b", "b"]);
    expect(pickFacts([long])).toEqual([long]);
    expect(pickFacts([long, short], true)).toEqual([long]);
  });

  test("a place card states a rank and a change only when the margins allow", () => {
    const base: PlaceView = {
      kind: "nta", id: "MN0501", name: "Midtown South-Flatiron-Union Square", parents: [{ kind: "borough", id: "", name: "Manhattan" }], children: [],
      events: [], lots: null, buildingsRefreshed: null, at: [-73.98844, 40.74312],
      rent: { level: "nta", baseYear: 2024, source: "ACS", refreshed: null, points: [
        { year: 2010, period: "2006–10", v: 1300, m: 40, top: false }, { year: 2023, period: "2019–23", v: 1780, m: 50, top: false }],
        stand: { amount: { pctLo: 96.9, pctHi: 98, of: 199 } as never, change: null, basePeriod: "2006–10" } },
    };
    const c = placeCard(base);
    expect(c.facts.map((f) => f.text)).toEqual(["$1,780 median rent, higher than 96% of neighborhoods.", "Up 37% after inflation since 2006–10."]);
    expect(c.map.nta).toEqual(["MN0501"]);
    const wide = { ...base, rent: { ...base.rent!, stand: undefined, points: base.rent!.points.map((p) => ({ ...p, m: 600 })) } };
    expect(placeCard(wide).facts.map((f) => f.text)).toEqual(["$1,780 median rent."]);
  });

  test("the sub line keeps whole parts that fit, and the map frame puts Manhattan inside the city", () => {
    expect(line(["a".repeat(30), "b".repeat(30), "c"])).toBe(`${"a".repeat(30)} · c`);
    const [x, y] = project([-73.985712, 40.748451]);
    expect(x).toBeGreaterThan(400); expect(x).toBeLessThan(600);
    expect(y).toBeGreaterThan(250); expect(y).toBeLessThan(450);
  });

  test("a comparison names both homes, letters each fact, pins both and never shows an owner", () => {
    const a = building({ home: { pool: [h("open", "1 immediately hazardous violation is still open here.")] } } as never);
    const b = building({ bbl: "1009720001", lot: { ...building().lot, a: "1 STUYVESANT OVAL", lon: -73.9776, lat: 40.7317, o: "OTHER OWNER LP" },
      place: { tract: "1", tractName: null, nta: "MN0603", ntaName: "Stuyvesant Town-Peter Cooper Village", borough: "Manhattan" } });
    const c = compareCard([a, b]);
    expect(c.title).toBe("338\u00a05th\u00a0Ave vs 1\u00a0Stuyvesant\u00a0Oval");
    expect(c.sub).toBe("Both in Manhattan · 2.0 km apart");
    expect(c.facts.map((f) => f.tag)).toEqual(["A · 338 5th Ave", "B · 1 Stuyvesant Oval"]);
    expect(c.facts[0]!.text).toBe("1 immediately hazardous violation is still open here.");
    expect(c.facts.every((f) => f.text.length <= FACT_MAX)).toBe(true);
    expect(c.map.pins?.map((p) => p.label)).toEqual(["A", "B"]);
    expect(c.map.nta).toEqual(["MN0501", "MN0603"]);
    expect(JSON.stringify(c)).not.toMatch(/OVAL LLC|OWNER LP/);
  });

  test("the map puts the place right of the words, and the words keep clear of the apps' caption band", () => {
    const at: [number, number] = [-73.985712, 40.748451];
    const v = view({ kicker: "", title: "x", sub: "", facts: [], map: { at, nta: [] } });
    const [gx, gy] = project(at);
    const k = 630 / v.h;
    const px = (gx - v.x) * k, py = (gy - v.y) * k;
    expect(px).toBeGreaterThan(700);
    expect(px).toBeLessThan(1150);
    expect(py).toBeGreaterThan(60);
    expect(py).toBeLessThan(570);
    const long = { tag: "t", text: "x ".repeat(36), tone: "typical" as const };
    const card = { kicker: "", title: "A very long building name that wraps", sub: "", facts: [long, long], map: { at, nta: [] } };
    expect(factsThatFit(card).length).toBe(1);
    expect(factsThatFit({ ...card, title: "Short", facts: [{ ...long, text: "short" }, { ...long, text: "short" }] }).length).toBe(2);
  });
});
