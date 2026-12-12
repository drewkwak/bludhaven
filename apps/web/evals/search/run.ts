// bun apps/web/evals/search/run.ts [--all] — grades the golden search list against published files
// in PUB_DIR (a full local build or the committed fixture) and prints the scorecard and the misses.
import { writeFileSync } from "node:fs";
import { CASES as EN, caseKey, type Case } from "./cases";
import type { Locale } from "../../src/lib/i18n";
import { CASES_ES } from "./cases.es";
import { CASES_ZH_HANS } from "./cases.zh-hans";
import { toHant } from "../../../../scripts/i18n/zh-hant";
import { readerWords } from "../../src/lib/lang";
import { answerOf } from "./answer";
import { grade, score, type Graded } from "./grade";
import { loadEnv, missing, stubFetch } from "./harness";
import { ADDRESSES } from "./addresses";

const dir = process.env.PUB_DIR!;
stubFetch(dir, ADDRESSES);
const env = await loadEnv(dir);
const out: Graded[] = [];
// LANG_LIST=es grades the Spanish list (zh-hans the Chinese one), each search read through its
// phrasebook first, as the search box does on /es. READ_AS=es reads the English list through it too
// (English typed on a Spanish page).
// zh-hant is the Chinese list as Traditional readers type it.
const LISTS: Record<Locale, Case[]> = {
  en: EN,
  es: CASES_ES,
  "zh-hans": CASES_ZH_HANS,
  "zh-hant": CASES_ZH_HANS.map((c) => ({ ...c, q: toHant(c.q) })),
};
const isLocale = (x: string | undefined): x is Locale => x !== undefined && x in LISTS;
const lang: Locale = isLocale(process.env.LANG_LIST) ? process.env.LANG_LIST : "en";
const readAs: Locale = isLocale(process.env.READ_AS) ? process.env.READ_AS : lang;
const CASES = LISTS[lang];
for (const c of CASES) {
  const got = await answerOf(await readerWords(c.q, readAs), env, c.from).catch((e) => ({ kind: "say" as const, rule: `threw ${e}` }));
  out.push(grade(c, got, env));
}
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const line = (name: string, gs: Graded[]) => {
  const s = score(gs);
  return `${name.padEnd(10)} n=${String(s.n).padStart(3)}  right ${pct(s.right).padStart(6)}  wrong ${pct(s.wrong).padStart(6)}  honest ${pct(s.honest).padStart(6)}  model ${pct(s.model).padStart(6)}  other ${pct(s.other).padStart(6)}  graceful ${pct(s.graceful)}`;
};
console.log(line("all", out));
console.log(
  line(
    "dev",
    out.filter((g) => g.half === "dev"),
  ),
);
console.log(
  line(
    "held-out",
    out.filter((g) => g.half === "held"),
  ),
);
for (const grp of new Set(out.map((g) => g.c.group)))
  console.log(
    line(
      grp,
      out.filter((g) => g.c.group === grp),
    ),
  );
if (process.argv.includes("--all"))
  for (const g of out.filter((g) => g.outcome !== "right" && g.outcome !== "honest"))
    console.log(`${g.outcome.padEnd(6)} ${JSON.stringify(caseKey(g.c)).padEnd(60)} ${g.why} [${g.got.rule}]`);
import { used } from "./harness";
if (process.env.USED) writeFileSync(process.env.USED, [...used].join("\n"));
if (missing.size) console.log("MISSING", [...missing].join(" "));
if (process.env.OUT)
  writeFileSync(
    process.env.OUT,
    JSON.stringify(
      out.map((g) => ({ q: caseKey(g.c), group: g.c.group, half: g.half, outcome: g.outcome, why: g.why, got: g.got })),
      null,
      1,
    ),
  );
// --baseline: write what each search does now as the floor CI holds every PR to (test/search-golden).
if (process.argv.includes("--baseline")) {
  const floor = Object.fromEntries(out.map((g) => [caseKey(g.c), g.outcome]));
  writeFileSync(new URL(lang === "en" ? "./baseline.json" : `./baseline.${lang}.json`, import.meta.url), `${JSON.stringify(floor, null, 1)}\n`);
  console.log("baseline written");
}
