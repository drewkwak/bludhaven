import { expect, test } from "bun:test";
import { MAX_RAISES, withRaises } from "./raises";

const base = { routes: { "/": { js: 200, css: 15, font: 20, total: 235 } }, lazyChunk: 310 };

test("two raises to the same route add up", () => {
  const b = withRaises(base, [
    ["a.json", { reason: "guide", routes: { "/": { js: 1, total: 1 } } }],
    ["b.json", { reason: "chips", routes: { "/": { js: 2, total: 2 } }, lazyChunk: 5 }],
  ]);
  expect(b.routes["/"]).toEqual({ js: 203, css: 15, font: 20, total: 238 });
  expect(b.lazyChunk).toBe(315);
  expect(base.routes["/"].js).toBe(200);
});

test("a raise needs a reason and a known route", () => {
  expect(() => withRaises(base, [["a.json", { routes: { "/": { js: 1 } } }]])).toThrow("reason");
  expect(() => withRaises(base, [["a.json", { reason: "x", routes: { "/nope": { js: 1 } } }]])).toThrow("not a route");
});

test("enforces the unfolded raise-file cap", () => {
  const tooMany = Array.from({ length: MAX_RAISES + 1 }, (_, i): [string, { reason: string }] => [
    `r${i}.json`,
    { reason: "x" },
  ]);
  expect(() => withRaises(base, tooMany)).toThrow(`max ${MAX_RAISES}`);
});
