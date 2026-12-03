import { expect, test } from "bun:test";
import { failureDetails, failuresByFile } from "./failures";

test("each failure is named with the file it was reported under", () => {
  const out = [
    "apps/web/test/a.test.ts:",
    "(pass) a > works",
    "",
    "##[group]apps/web/test/b.test.ts:",
    "(fail) (unnamed) [60065.08ms]",
    "  ^ a beforeEach/afterEach hook timed out for this test.",
    "##[endgroup]",
    "apps/web/test/c.test.ts:",
    "(pass) c > works",
    "",
    "1 tests failed:",
    "(fail) (unnamed) [60065.08ms]",
  ].join("\n");
  expect(failuresByFile(out)).toEqual([
    "apps/web/test/b.test.ts  (fail) (unnamed) [60065.08ms]",
    "apps/web/test/b.test.ts  ^ a beforeEach/afterEach hook timed out for this test.",
  ]);
});

test("nothing failed, nothing to name", () => {
  expect(failuresByFile("apps/web/test/a.test.ts:\n(pass) a > works\n")).toEqual([]);
});

test("the error above a failure and an unhandled error between tests are kept", () => {
  const out = [
    "apps/web/test/a.test.ts:",
    "(pass) a > works",
    "error: expect(received).toBe(expected)",
    "  at a.test.ts:3",
    "(fail) a > breaks [1.00ms]",
    "",
    "# Unhandled error between tests",
    "-------------------------------",
    "TypeError: x is not a function",
    "-------------------------------",
    "(pass) a > later",
    "1 tests failed:",
    "(fail) a > breaks [1.00ms]",
  ].join("\n");
  const got = failureDetails(out, 4);
  expect(got.slice(0, 3)).toEqual(["error: expect(received).toBe(expected)", "  at a.test.ts:3", "(fail) a > breaks [1.00ms]"]);
  expect(got).toContain("TypeError: x is not a function");
  expect(got).not.toContain("(pass) a > works");
});
