// The golden follow-up list (evals/followup) against the committed copy of the published files: no
// PR may turn a follow-up that is answered right, or honestly, into a wrong one, or raise the number
// answered wrong. A follow-up that gets better moves the floor up: run
// `PUB_DIR=apps/web/evals/search/pub bun apps/web/evals/followup/run.ts --baseline` and commit it.
// Run in its own process, as the search list is (test/search-golden.test.ts): the readers cache what they load.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOLLOW_CASES } from "../evals/followup/cases";
import floor from "../evals/followup/baseline.json";

type Row = { q: string; outcome: string; why?: string; said?: string };
let out: Row[] = [];
beforeAll(() => {
  const file = join(mkdtempSync(join(tmpdir(), "follow-list-")), "out.json");
  const run = Bun.spawnSync([process.execPath, join(import.meta.dir, "../evals/followup/run.ts")], {
    env: { ...process.env, PUB_DIR: join(import.meta.dir, "../evals/search/pub"), OUT: file },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  out = JSON.parse(readFileSync(file, "utf8")) as Row[];
}, 60_000);

const was = floor as Record<string, string>;
const good = (o: string | undefined) => o === "right" || o === "honest";

test("no follow-up that was answered right or honestly gets worse", () => {
  const worse = out
    .filter((g) => good(was[g.q]) && !good(g.outcome))
    .map((g) => `${g.q}: was ${was[g.q]}, now ${g.outcome} (${g.why}) → ${g.said}`);
  expect(worse).toEqual([]);
});

test("no more follow-ups are answered wrong than before", () => {
  const before = Object.values(was).filter((o) => o === "wrong").length;
  expect(out.filter((g) => g.outcome === "wrong").length).toBeLessThanOrEqual(before);
});

test("every follow-up on the list has a floor", () => {
  const missing = FOLLOW_CASES.map((c) => `${c.prior} → ${c.q}`).filter((q) => !(q in was));
  expect(missing).toEqual([]);
});
