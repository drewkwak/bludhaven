import { expect, test } from "bun:test";
import { isChunkError, reloadOnce } from "../src/lib/staleChunk";

test("a chunk that is gone after a deploy is recognized in every browser's words", () => {
  expect(
    isChunkError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/QueryPanel-DCuYg3sq.js")),
  ).toBe(true);
  expect(isChunkError(new TypeError("Importing a module script failed."))).toBe(true);
  expect(isChunkError(new TypeError("error loading dynamically imported module: https://x/assets/a.js"))).toBe(true);
  expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
});

test("it reloads once, and not again within 30 seconds", () => {
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  let n = 0;
  expect(reloadOnce(1_000_000, store, () => n++)).toBe(true);
  expect(reloadOnce(1_010_000, store, () => n++)).toBe(false);
  expect(reloadOnce(1_040_001, store, () => n++)).toBe(true);
  expect(n).toBe(2);
});
