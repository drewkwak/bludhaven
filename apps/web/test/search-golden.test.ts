// The golden search list (evals/search) against the committed copy of the published files: no PR
// may turn a search that is answered right, or honestly, into a wrong one, or raise the share of
// searches answered wrong. A search that gets better moves the floor up: run
// `PUB_DIR=apps/web/evals/search/pub bun apps/web/evals/search/run.ts --baseline` and commit it.
// The list runs in its own process: the readers cache what they load (place names, the businesses
// index), and another test's fixture loaded first in this one would change the answers.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CASES } from "../evals/search/cases";
import floor from "../evals/search/baseline.json";

type Row = { q: string; outcome: string; why: string };
let out: Row[] = [];
beforeAll(() => {
  const file = join(mkdtempSync(join(tmpdir(), "search-list-")), "out.json");
  const run = Bun.spawnSync(["bun", join(import.meta.dir, "../evals/search/run.ts")], {
    env: { ...process.env, PUB_DIR: join(import.meta.dir, "../evals/search/pub"), OUT: file },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  out = JSON.parse(readFileSync(file, "utf8")) as Row[];
}, 60_000);

const was = floor as Record<string, string>;
const good = (o: string | undefined) => o === "right" || o === "honest";

test("no search that was answered right or honestly gets worse", () => {
  const worse = out
    .filter((g) => good(was[g.q]) && !good(g.outcome))
    .map((g) => `${g.q}: was ${was[g.q]}, now ${g.outcome} (${g.why})`);
  expect(worse).toEqual([]);
});

test("no more searches are answered wrong than before", () => {
  const before = Object.values(was).filter((o) => o === "wrong").length;
  expect(out.filter((g) => g.outcome === "wrong").length).toBeLessThanOrEqual(before);
});

test("every search on the list has a floor", () => {
  expect(CASES.filter((c) => !(c.q in was)).map((c) => c.q)).toEqual([]);
});
