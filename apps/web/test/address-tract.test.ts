import { afterEach, expect, test } from "bun:test";
import { addressTract, type LocalCtx } from "../src/lib/askLocal";

// Adapted from the address thread's QA-205 tests.
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
const brooklyn = {
  label: "100 Broadway, Brooklyn 11249",
  house: "100",
  street: "BROADWAY",
  boro: 3,
  tract: "36047026500",
};
const manhattan = {
  label: "100 Broadway, Manhattan 10006",
  house: "100",
  street: "BROADWAY",
  boro: 1,
  tract: "36061009200",
};
const asked: string[] = [];
const serve = () => {
  asked.length = 0;
  globalThis.fetch = (async (u: string | URL) => {
    const url = decodeURIComponent(String(u));
    asked.push(url);
    if (!url.startsWith("/api/v1/search")) return Promise.reject(new Error("offline"));
    return Response.json({ data: /manhattan/i.test(url) ? [manhattan] : [brooklyn, manhattan] });
  }) as typeof fetch;
};
const ctx = {
  boot: { root: { datasets: {} }, datasets: {} },
  signal: new AbortController().signal,
} as unknown as LocalCtx;

test("a borough in the question picks that borough's copy of the address (QA-200)", async () => {
  serve();
  expect(
    await addressTract("100 Broadway", "restaurants near 100 Broadway in Manhattan that failed inspection", ctx),
  ).toBe(manhattan.tract);
  expect(asked[0]).toContain("100 Broadway, Manhattan");
});

test("no borough and no building that stands out: ask which, not the index's first hit (QA-200)", async () => {
  serve();
  expect(
    await addressTract("100 Broadway", "any restaurants near 100 Broadway that failed their health inspection?", ctx),
  ).toEqual({ which: true });
});

test("an address in one borough is its tract", async () => {
  globalThis.fetch = (async () => Response.json({ data: [manhattan] })) as unknown as typeof fetch;
  expect(await addressTract("100 Broadway", "restaurants near 100 Broadway", ctx)).toBe(manhattan.tract);
});
