import { describe, expect, test } from "bun:test";
import palettes from "@bludhaven/ui/palettes.json";
import { bivariateRamp, fadeRamp, mixHex } from "../src/fade";

test("mixHex blends in sRGB", () => {
  expect(mixHex("#ffffff", "#000000", 1)).toBe("#ffffff");
  expect(mixHex("#ffffff", "#000000", 0)).toBe("#000000");
  expect(mixHex("#ff0000", "#0000ff", 0.5)).toBe("#800080");
});

test("fadeRamp keeps full color at step 0 and walks toward neutral", () => {
  const r = fadeRamp(["#ecebb5", "#183049"], "#2c333d");
  expect(r.length).toBe(8);
  expect(r[0]).toBe("#ecebb5");
  expect(r[4]).toBe("#183049");
  // Each step is closer to neutral than the one before.
  const d = (h: string) => Math.abs(parseInt(h.slice(1, 3), 16) - 0x2c);
  expect(d(r[1]!)).toBeLessThan(d(r[0]!));
  expect(d(r[3]!)).toBeLessThan(d(r[2]!));
});

describe("bivariateRamp", () => {
  test("nine colors from the neutral to near white", () => {
    const c = bivariateRamp();
    expect(c).toHaveLength(9);
    expect(c[0]).toBe(palettes.dark.neutral);
    const lum = (h: string) => [1, 3, 5].reduce((s, i) => s + parseInt(h.slice(i, i + 2), 16), 0);
    expect(lum(c[8]!)).toBeGreaterThan(lum(c[2]!));
    expect(lum(c[8]!)).toBeGreaterThan(lum(c[6]!));
  });
});
