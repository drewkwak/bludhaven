import { describe, expect, test } from "bun:test";
import { BOARD_KEYS, boardCounts, boardOf } from "../src/features/priority-streets/data.server";
import { boardIn, priorityAsked, priorityHref } from "../src/features/priority-streets/asked";
import { partsOf } from "../src/features/priority-streets/names";
import { BOARD_VIEW } from "../src/features/priority-streets/views";
import { STATIC_PAGES } from "../src/features/seo/crawl";

describe("priority streets", () => {
  test("every community board has a page with streets, and every key reads back", () => {
    // 59 community boards and one parks-and-airports page a borough.
    expect(BOARD_KEYS).toHaveLength(64);
    for (const k of BOARD_KEYS) expect(partsOf(k)).toBeDefined();
    const total = boardCounts().reduce((a, b) => ({ c: a.c + b.c, i: a.i + b.i }), { c: 0, i: 0 });
    expect(total.i).toBe(435);
    expect(total.c).toBeGreaterThan(300);
  });

  test("a board lists streets with readable names and corners inside the city", () => {
    const b = boardOf("manhattan-3");
    if (!b) throw new Error("no manhattan-3");
    expect(b.c.map((c) => c[0])).toContain("1st Ave");
    for (const [, sure, lat, lon] of b.i) {
      expect([0, 1]).toContain(sure);
      expect(lat).toBeGreaterThan(40.49);
      expect(lon).toBeLessThan(-73.7);
    }
    expect(boardOf("toString")).toBeUndefined();
    expect(boardOf("brooklyn-19")).toBeUndefined();
  });

  test("keys outside the boroughs' boards are not boards", () => {
    expect(partsOf("brooklyn-18")).toEqual({ boro: "Brooklyn", n: 18 });
    expect(partsOf("staten-island-parks")).toEqual({ boro: "Staten Island", n: null });
    for (const k of ["brooklyn-19", "manhattan-0", "manhattan-03", "queens", "jersey-1"])
      expect(partsOf(k)).toBeUndefined();
  });

  test("searches open the list, or the board they name", () => {
    expect(priorityAsked("where are the streets plan priority corridors")).toBe(true);
    expect(priorityAsked("intersecciones prioritarias en el bronx")).toBe(true);
    expect(priorityAsked("most dangerous intersections in brooklyn")).toBe(false);
    expect(priorityHref("priority corridors brooklyn cb 3")).toMatch(
      /^\/\?explore=1&layers=priority,boro&z=\d+\.\d\d\/40\.\d{4}\/-73\.\d{4}&q=/,
    );
    expect(boardIn("priority intersections in community board 14 in queens")).toBe("queens-14");
    expect(boardIn("junta comunitaria 3 del Bronx")).toBe("bronx-3");
    expect(boardIn("brooklyn cb 19")).toBeUndefined();
    expect(priorityHref("vision zero priority streets")).toBe(
      `/?explore=1&layers=priority,boro&q=${encodeURIComponent("vision zero priority streets")}`,
    );
    for (const k of BOARD_KEYS) expect(BOARD_VIEW[k]).toMatch(/^\d+\.\d\d\/40\.\d{4}\/-7[34]\.\d{4}$/);
  });

  test("the list is in the sitemap", () => {
    expect(STATIC_PAGES).toContain("/priority-streets");
  });
});

describe("priority streets map file", () => {
  test("lines and corners read back inside the city, each with its board and name", async () => {
    const raw: unknown = await Bun.file(new URL("../public/priority-streets.json", import.meta.url)).json();
    const { isFile, toGeoJSON } = await import("../src/features/priority-streets/mapFile");
    expect(raw).toMatchObject({ origin: [-74.3, 40.45], scale: 100000 });
    if (!isFile(raw)) throw new Error("not a priority streets map file");
    const fc = toGeoJSON(raw);
    const keys = new Set(BOARD_KEYS);
    expect(fc.features.filter((f) => f.geometry.type === "Point")).toHaveLength(435);
    for (const f of fc.features) {
      expect(keys.has(f.properties.b)).toBe(true);
      const pts = f.geometry.type === "Point" ? [f.geometry.coordinates] : f.geometry.coordinates.flat();
      for (const [lon = 0, lat = 0] of pts) {
        expect(lon).toBeGreaterThan(-74.3);
        expect(lon).toBeLessThan(-73.6);
        expect(lat).toBeGreaterThan(40.45);
        expect(lat).toBeLessThan(40.95);
      }
    }
  });
});
