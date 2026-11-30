// Address search answers are cached a day by URL: every call carries the same v=, so a change in how
// the API reads addresses reaches people the day it ships (QA-236).
import { expect, test } from "bun:test";
import { Glob } from "bun";

test("every /api/v1/search call carries the same version", async () => {
  const seen = new Set<string>();
  let calls = 0;
  for await (const f of new Glob("src/**/*.{ts,tsx}").scan({ cwd: `${import.meta.dir}/..` })) {
    const text = await Bun.file(`${import.meta.dir}/../${f}`).text();
    for (const m of text.matchAll(/\/api\/v1\/search\?([^`"'\s]*)/g)) {
      calls++;
      seen.add(/^v=(\d+)&/.exec(m[1]!)?.[1] ?? "none");
    }
  }
  expect(calls).toBeGreaterThan(5);
  expect([...seen]).toEqual(["3"]);
});
