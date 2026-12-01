// The golden search list (evals/search) against the committed copy of the published files: no PR
// may turn a search that is answered right, or honestly, into a wrong one, or raise the share of
// searches answered wrong. A search that gets better moves the floor up: run
// `PUB_DIR=apps/web/evals/search/pub bun apps/web/evals/search/run.ts --baseline` and commit it.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { CASES } from "../evals/search/cases";
import { answerOf } from "../evals/search/answer";
import { grade, type Graded } from "../evals/search/grade";
import { loadEnv, stubFetch } from "../evals/search/harness";
import { ADDRESSES } from "../evals/search/addresses";
import floor from "../evals/search/baseline.json";

const real = globalThis.fetch;
const out: Graded[] = [];
beforeAll(async () => {
  const dir = join(import.meta.dir, "../evals/search/pub");
  stubFetch(dir, ADDRESSES);
  const env = await loadEnv(dir);
  for (const c of CASES)
    out.push(grade(c, await answerOf(c.q, env).catch(() => ({ kind: "say" as const, rule: "threw" })), env));
}, 60_000);
afterAll(() => {
  globalThis.fetch = real;
});

const was = floor as Record<string, string>;
const good = (o: string | undefined) => o === "right" || o === "honest";

test("no search that was answered right or honestly gets worse", () => {
  const worse = out
    .filter((g) => good(was[g.c.q]) && !good(g.outcome))
    .map((g) => `${g.c.q}: was ${was[g.c.q]}, now ${g.outcome} (${g.why})`);
  expect(worse).toEqual([]);
});

test("no more searches are answered wrong than before", () => {
  const before = Object.values(was).filter((o) => o === "wrong").length;
  expect(out.filter((g) => g.outcome === "wrong").length).toBeLessThanOrEqual(before);
});

test("every search on the list has a floor", () => {
  expect(CASES.filter((c) => !(c.q in was)).map((c) => c.q)).toEqual([]);
});
