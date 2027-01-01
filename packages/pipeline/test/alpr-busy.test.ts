import { afterEach, expect, spyOn, test } from "bun:test";
import { askOverpass } from "../src/sets/alpr";

const waits: number[] = [];
const wait = (ms: number) => {
  waits.push(ms);
  return Promise.resolve();
};
const answer = (...statuses: number[]) => {
  const left = [...statuses];
  return spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(() => Promise.resolve(new Response("{}", { status: left.shift() ?? 429 })), {
      preconnect: () => undefined,
    }),
  );
};
let spy: ReturnType<typeof answer> | undefined;
afterEach(() => {
  spy?.mockRestore();
  waits.length = 0;
});

test("a busy Overpass is reported, not thrown, after four spaced tries", async () => {
  spy = answer(429, 504, 429, 429);
  expect(await askOverpass("q", wait)).toBe("429");
  expect(waits).toEqual([10_000, 20_000, 40_000]);
});

test("one busy answer is retried", async () => {
  spy = answer(429, 200);
  expect(await askOverpass("q", wait)).toBeInstanceOf(Uint8Array);
});

test("a refused query fails at once", async () => {
  spy = answer(400);
  const err = await askOverpass("q", wait).catch((e: unknown) => e);
  expect(String(err)).toContain("overpass: 400");
});
