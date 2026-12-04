// Light and dark (lib/theme, tokens/ink): paint pairs, picking one side, and pictures that follow a pick.
import { describe, expect, test } from "bun:test";
import palettes from "@bludhaven/ui/palettes.json";
import { ink, inkOf, ld, PALETTES, schemeParam, solid, svgPaint } from "@bludhaven/ui/tokens/ink";
import { asPick, themedSrc, themedSvg } from "../src/lib/theme";
import { parsePoster, posterSrc } from "../src/features/poster/geometry";

describe("ink", () => {
  test("pairs light first, and a color the same in both stays plain", () => {
    expect(ld("#fff", "#000")).toBe("light-dark(#fff, #000)");
    expect(ld("#123456", "#123456")).toBe("#123456");
    expect(ink.amount[0]).toBe(`light-dark(${palettes.light.amount[0]}, ${palettes.dark.amount[0]})`);
    expect(ink.chart.fg3).toBe(`light-dark(${palettes.light.chart.fg3}, ${palettes.dark.chart.fg3})`);
    expect(ink.overlayFillAlpha).toBe(palettes.dark.overlayFillAlpha);
  });
  test("solid takes one side for canvas and the map", () => {
    expect(solid(ink.water, "light")).toBe(palettes.light.water);
    expect(solid(ink.water, "dark")).toBe(palettes.dark.water);
    expect(solid("#abcdef", "light")).toBe("#abcdef");
  });
  test("inkOf works a color out once per theme", () => {
    expect(inkOf((P) => P.land)).toBe(ink.land);
  });
  test("every palette key has a light value", () => {
    expect(Object.keys(PALETTES.light).sort()).toEqual(Object.keys(PALETTES.dark).sort());
  });
});

describe("pictures", () => {
  test("a picture with no pick follows the device; a pick pins it", () => {
    expect(svgPaint(null).style).toContain("color-scheme:light dark");
    expect(svgPaint("light").P.water).toBe(palettes.light.water);
    expect(themedSvg(`<svg>${svgPaint(null).style}</svg>`, "light")).toContain("color-scheme:light}");
    expect(themedSvg("<svg/>", null)).toBe("<svg/>");
    expect(themedSrc("/ground.svg?l=x", "dark")).toBe("/ground.svg?l=x&th=dark");
    expect(themedSrc("/a.svg", null)).toBe("/a.svg");
    expect(schemeParam("light")).toBe("light");
    expect(schemeParam("blue")).toBeNull();
    expect(asPick("dark")).toBe("dark");
    expect(asPick(undefined)).toBeNull();
  });
  test("the map picture's URL carries the light theme", () => {
    const base = {
      z: 10.5,
      bounds: [-74.1, 40.6, -73.8, 40.9] as [number, number, number, number],
      area: { path: "tiles/tract-2020.0123abcd", tz: 10 },
      land: { path: "tiles/borough.0123abcd", tz: 10 },
      ids: "a/ids.json",
      cur: "a/cur.bin",
      lens: "amount" as const,
      breaks: [1, 2],
      boro: false,
    };
    expect(parsePoster(new URL(`http://x${posterSrc({ ...base, light: true })}`).searchParams)?.light).toBe(true);
    expect(parsePoster(new URL(`http://x${posterSrc(base)}`).searchParams)?.light).toBeUndefined();
  });
});
