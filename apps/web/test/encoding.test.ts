import { expect, test } from "bun:test";
import { binHex } from "@bludhaven/schema";
import { dotsKey, hexKey } from "../src/lib/encoding";
import { classOf, hexBreaks, hexView } from "../src/lib/hexView";

test("hex breaks rise strictly and leave the top class to the top 2%", () => {
  const vs = Array.from({ length: 1000 }, (_, i) => i + 1);
  const b = hexBreaks(vs);
  expect(b.length).toBe(6);
  for (let i = 1; i < b.length; i++) expect(b[i]!).toBeGreaterThan(b[i - 1]!);
  expect(vs.filter((v) => classOf(v, b) === 6).length).toBeLessThanOrEqual(25);
});

test("hex breaks stay distinct when most cells hold one event", () => {
  const b = hexBreaks([...Array(900).fill(1), ...Array(100).fill(2), 50]);
  expect(new Set(b).size).toBe(b.length);
  expect(hexBreaks([])).toEqual([]);
});

test("hexKey finds the category's file, or the dataset's, or nothing", () => {
  const m = { files: { "hex.250": "a.json", "hex.250.noise": "b.json" } } as never;
  expect(hexKey(m)).toBe("hex.250");
  expect(hexKey(m, "noise")).toBe("hex.250.noise");
  expect(hexKey(m, "heat")).toBeUndefined();
  expect(hexKey(undefined)).toBeUndefined();
});

test("dotsKey finds a category's dots only when the pipeline wrote them (few enough places)", () => {
  const m = { files: { "hex.250.tobacco": "a.json", "dots.tobacco": "b.json" } } as never;
  expect(dotsKey(m, "tobacco")).toBe("dots.tobacco");
  expect(dotsKey(m)).toBeUndefined();
  expect(dotsKey(m, "noise")).toBeUndefined();
});

test("hexView reads one year and drops empty cells", () => {
  const f = binHex(
    [
      [-73.99, 40.73, 3, 0],
      [-73.9, 40.85, 4, 1],
    ],
    250,
    ["2024", "2025"],
  );
  const v = hexView(f, "hex.250", 2025, "2025")!;
  expect(v.fc.features.length).toBe(1);
  expect(v.fc.features[0]!.properties.v).toBe(4);
  expect(hexView(f, "hex.250", 2019, "2019")).toBeUndefined();
});
