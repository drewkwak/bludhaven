import { expect, test } from "bun:test";
import { failuresByFile } from "./failures";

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
