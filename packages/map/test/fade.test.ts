import { expect, test } from "bun:test";
import { fadeRamp, mixHex } from "../src/fade";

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
