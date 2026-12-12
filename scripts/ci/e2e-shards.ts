// Splits the e2e suite into shards of about equal run time, for ci.yml's e2e shards.
// Playwright's own --shard splits by test count in file order, and the slow tests sit together
// (Ask, a11y), so one shard ran 10 minutes while another ran 5 and the slowest set the pace.
// This one places the longest tests first, each in the shard with the least time so far, using
// the seconds each test took in apps/web/e2e/durations.json. A test missing from that file counts
// as the median.
//
//   bun scripts/ci/e2e-shards.ts <shard> <of>            print the shard's tests, one per line (--test-list)
//   bun scripts/ci/e2e-shards.ts --all <of> <outDir>     write shard-1.txt .. shard-<of>.txt in one pass
//   bun scripts/ci/e2e-shards.ts --record <report.json>  rewrite durations.json from a JSON report
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DURATIONS = "apps/web/e2e/durations.json";

interface Spec {
  title: string;
  file: string;
  tests: { results?: { duration: number }[] }[];
}
interface Suite {
  title: string;
  specs?: Spec[];
  suites?: Suite[];
}

const isSuite = (v: unknown): v is Suite => typeof v === "object" && v !== null && "title" in v;

/** Each test as its --test-list line ("file › describe › title") with its duration in ms, if run. */
function tests(json: string): { id: string; ms?: number }[] {
  const report: unknown = JSON.parse(json);
  if (typeof report !== "object" || report === null || !("suites" in report) || !Array.isArray(report.suites))
    throw new Error("not a Playwright JSON report");
  const out: { id: string; ms?: number }[] = [];
  const walk = (s: Suite, path: string[]) => {
    for (const spec of s.specs ?? []) {
      for (const t of spec.tests) {
        const last = t.results?.at(-1);
        out.push({ id: [spec.file, ...path, spec.title].join(" › "), ms: last?.duration });
      }
    }
    for (const c of s.suites ?? []) walk(c, [...path, c.title]);
  };
  // The top suites are the files; their titles are the file names, already in each id.
  const files: unknown[] = report.suites;
  for (const file of files) if (isSuite(file)) walk(file, []);
  return out;
}

/** The longest tests first, each into the shard with the least time so far. */
export function split(ids: string[], seconds: Record<string, number>, of: number): string[][] {
  const known = Object.values(seconds).sort((a, b) => a - b);
  const median = known[Math.floor(known.length / 2)] ?? 1;
  const weight = (id: string) => seconds[id] ?? median;
  const shards = Array.from({ length: of }, () => ({ total: 0, ids: [] as string[] }));
  for (const id of [...ids].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))) {
    const least = shards.reduce((m, s) => (s.total < m.total ? s : m));
    least.total += weight(id);
    least.ids.push(id);
  }
  return shards.map((s) => s.ids);
}

function listAndLoad(): { ids: string[]; seconds: Record<string, number> } {
  const list = Bun.spawnSync(["./node_modules/.bin/playwright", "test", "-c", "apps/web", "--list", "--reporter=json"], {
    stderr: "inherit",
  });
  if (list.exitCode !== 0) throw new Error("playwright --list failed");
  const ids = tests(list.stdout.toString()).map((t) => t.id);
  let seconds: Record<string, number> = {};
  try {
    const saved: unknown = JSON.parse(readFileSync(DURATIONS, "utf8"));
    if (typeof saved === "object" && saved !== null)
      seconds = Object.fromEntries(
        Object.entries(saved).filter((e): e is [string, number] => typeof e[1] === "number"),
      );
  } catch {
    console.error(`no ${DURATIONS}; every test counts the same`);
  }
  return { ids, seconds };
}

if (import.meta.main) {
  const [a = "", b = "", c = ""] = process.argv.slice(2);
  if (a === "--record") {
    const ms = tests(readFileSync(b, "utf8"));
    const out: Record<string, number> = {};
    for (const t of ms.sort((x, y) => x.id.localeCompare(y.id)))
      if (t.ms !== undefined) out[t.id] = Math.round(t.ms / 100) / 10;
    writeFileSync(DURATIONS, `${JSON.stringify(out, null, 2)}\n`);
    console.error(`${Object.keys(out).length} tests recorded in ${DURATIONS}`);
  } else if (a === "--all") {
    const of = Number(b);
    if (!(of >= 1) || !c) throw new Error("usage: e2e-shards.ts --all <of> <outDir>");
    const { ids, seconds } = listAndLoad();
    const shards = split(ids, seconds, of);
    mkdirSync(c, { recursive: true });
    for (let i = 0; i < shards.length; i++) {
      const mine = shards[i] ?? [];
      const sum = mine.reduce((s, id) => s + (seconds[id] ?? 0), 0);
      writeFileSync(join(c, `shard-${i + 1}.txt`), `${mine.join("\n")}\n`);
      console.error(
        `shard ${i + 1}/${of}: ${mine.length} of ${ids.length} tests, about ${Math.round(sum)} s by durations.json`,
      );
    }
  } else {
    const shard = Number(a),
      of = Number(b);
    if (!(shard >= 1 && shard <= of)) throw new Error("usage: e2e-shards.ts <shard> <of>");
    const { ids, seconds } = listAndLoad();
    const mine = split(ids, seconds, of)[shard - 1] ?? [];
    const sum = mine.reduce((s, id) => s + (seconds[id] ?? 0), 0);
    console.error(
      `shard ${shard}/${of}: ${mine.length} of ${ids.length} tests, about ${Math.round(sum)} s by durations.json`,
    );
    console.log(mine.join("\n"));
  }
}
