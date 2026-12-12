// The golden search lists (evals/search) against the committed copy of the published files: no PR
// may turn a search that is answered right, or honestly, into a wrong one, or raise the share of
// searches answered wrong. Each language has its own list and floor. A search that gets better
// moves the floor up: run `PUB_DIR=apps/web/evals/search/pub bun apps/web/evals/search/run.ts
// --baseline` (with `LANG_LIST=es` for the Spanish list, `LANG_LIST=zh-hans` for the Chinese one) and
// commit it.
// The list runs in its own process: the readers cache what they load (place names, the businesses
// index), and another test's fixture loaded first in this one would change the answers.
import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CASES, caseKey } from "../evals/search/cases";
import { CASES_ES } from "../evals/search/cases.es";
import { CASES_ZH_HANS } from "../evals/search/cases.zh-hans";
import floorEn from "../evals/search/baseline.json";
import floorEs from "../evals/search/baseline.es.json";
import floorZh from "../evals/search/baseline.zh-hans.json";
import { toHant } from "../../../scripts/i18n/zh-hant";

type Row = { q: string; outcome: string; why: string };
const good = (o: string | undefined) => o === "right" || o === "honest";

// The English list is also read through each phrasebook: people type English on /es and /zh-hans pages too.
const LISTS = [
  { lang: "en", readAs: "en", cases: CASES, floor: floorEn },
  { lang: "es", readAs: "es", cases: CASES_ES, floor: floorEs },
  { lang: "en", readAs: "es", cases: CASES, floor: floorEn },
  { lang: "zh-hans", readAs: "zh-hans", cases: CASES_ZH_HANS, floor: floorZh },
  { lang: "en", readAs: "zh-hans", cases: CASES, floor: floorEn },
  // The Chinese list typed in Traditional on a zh-hant page holds the Simplified list's floor.
  { lang: "zh-hant", readAs: "zh-hant", cases: CASES_ZH_HANS.map((c) => ({ ...c, q: toHant(c.q) })), floor: Object.fromEntries(Object.entries(floorZh).map(([q, o]) => [toHant(q), o])) },
] as const;

for (const { lang, readAs, cases, floor } of LISTS) {
  describe(`golden searches (${lang} list, ${readAs} page)`, () => {
    let out: Row[] = [];
    beforeAll(() => {
      const file = join(mkdtempSync(join(tmpdir(), "search-list-")), "out.json");
      const run = Bun.spawnSync(["bun", join(import.meta.dir, "../evals/search/run.ts")], {
        env: {
          ...process.env,
          PUB_DIR: join(import.meta.dir, "../evals/search/pub"),
          OUT: file,
          LANG_LIST: lang,
          READ_AS: readAs,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      if (run.exitCode !== 0) throw new Error(run.stderr.toString());
      out = JSON.parse(readFileSync(file, "utf8")) as Row[];
    }, 60_000);

    const was = floor as Record<string, string>;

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
      expect(cases.map(caseKey).filter((k) => !(k in was))).toEqual([]);
    });
  });
}
