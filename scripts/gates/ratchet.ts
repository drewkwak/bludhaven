// G20 lint ratchet: stricter rules the code doesn't meet yet (ratchet.oxlintrc.json). Each file may
// keep the findings it has today, per rule (ratchet-baseline.json); a new one fails. Cutting findings
// is always allowed, and --write locks the cut in. --write refuses to raise any rule's total, so the
// counts only go down.
//   bun scripts/gates/ratchet.ts            check
//   bun scripts/gates/ratchet.ts --write    lower the baseline to today's counts
//   bun scripts/gates/ratchet.ts --list     every finding, by rule
import { relative } from "node:path";

const CONFIG = "scripts/gates/ratchet.oxlintrc.json";
const BASELINE = "scripts/gates/ratchet-baseline.json";

/** Per file, per rule: how many findings. */
export type Counts = Record<string, Record<string, number>>;

interface Finding {
  code: string;
  filename: string;
  message: string;
  labels: { span: { line: number } }[];
}

function lint(): Finding[] {
  const p = Bun.spawnSync(
    ["./node_modules/.bin/oxlint", "--type-aware", "-c", CONFIG, "-f", "json", "apps", "packages", "scripts"],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const out = p.stdout.toString();
  if (!out.trim().startsWith("{")) throw new Error(`oxlint gave no report: ${p.stderr.toString().slice(0, 2000)}`);
  return (JSON.parse(out) as { diagnostics: Finding[] }).diagnostics;
}

/** "typescript(no-non-null-assertion)" as "typescript/no-non-null-assertion", the config's spelling. */
const ruleOf = (code: string) => code.replace(/^([\w-]+)\(([\w-]+)\)$/, "$1/$2");

export function count(findings: readonly Finding[]): Counts {
  const c: Counts = {};
  for (const f of findings) {
    const file = relative(process.cwd(), f.filename);
    const byRule = (c[file] ??= {});
    const rule = ruleOf(f.code);
    byRule[rule] = (byRule[rule] ?? 0) + 1;
  }
  return c;
}

export function totals(c: Counts): Record<string, number> {
  const t: Record<string, number> = {};
  for (const byRule of Object.values(c)) for (const [rule, n] of Object.entries(byRule)) t[rule] = (t[rule] ?? 0) + n;
  return t;
}

/** Each file and rule over its baseline: [file, rule, now, allowed]. */
export function over(now: Counts, base: Counts): [string, string, number, number][] {
  const out: [string, string, number, number][] = [];
  for (const [file, byRule] of Object.entries(now))
    for (const [rule, n] of Object.entries(byRule)) {
      const allowed = base[file]?.[rule] ?? 0;
      if (n > allowed) out.push([file, rule, n, allowed]);
    }
  return out;
}

/** Sorted keys, 1 file per line so diffs stay per-file while keeping the file compact. */
export function formatBaseline(c: Counts): string {
  const rows = Object.keys(c)
    .sort()
    .map((file) => {
      const rules = Object.fromEntries(Object.entries(c[file] ?? {}).sort(([a], [b]) => a.localeCompare(b)));
      return `  ${JSON.stringify(file)}: ${JSON.stringify(rules)}`;
    });
  return rows.length > 0 ? `{\n${rows.join(",\n")}\n}\n` : "{}\n";
}

if (import.meta.main) {
  const arg = process.argv[2];
  const findings = lint();
  const now = count(findings);
  const base = (await Bun.file(BASELINE).json()) as Counts;
  const t = totals(now);
  const b = totals(base);
  if (arg === "--list") {
    for (const f of findings.sort((x, y) => x.code.localeCompare(y.code)))
      console.log(
        `${ruleOf(f.code)}  ${relative(process.cwd(), f.filename)}:${f.labels[0]?.span.line ?? 0}  ${f.message}`,
      );
    process.exit(0);
  }
  if (arg === "--write") {
    const raised = Object.entries(t).filter(([rule, n]) => n > (b[rule] ?? 0));
    if (raised.length) {
      for (const [rule, n] of raised)
        console.log(`${rule}: ${n} findings, baseline ${b[rule] ?? 0}. Fix them rather than raising the baseline.`);
      process.exit(1);
    }
    await Bun.write(BASELINE, formatBaseline(now));
    console.log(`ratchet: baseline written, ${findings.length} findings`);
    process.exit(0);
  }
  const bad = over(now, base);
  for (const [file, rule, n, allowed] of bad) {
    console.log(`${file}: ${rule} ${n}, baseline ${allowed}`);
    for (const f of findings)
      if (relative(process.cwd(), f.filename) === file && ruleOf(f.code) === rule)
        console.log(`  line ${f.labels[0]?.span.line ?? 0}: ${f.message}`);
  }
  const summary = Object.keys({ ...t, ...b })
    .sort()
    .map((rule) => `${rule} ${t[rule] ?? 0}/${b[rule] ?? 0}`)
    .join(", ");
  if (bad.length) {
    console.log(`ratchet: ${bad.length} file/rule pair(s) over baseline. Fix the new findings (see ${CONFIG}).`);
    process.exit(1);
  }
  const cut = Object.values(b).reduce((s, n) => s + n, 0) - findings.length;
  console.log(
    `ratchet: ok (${summary})${cut > 0 ? `; ${cut} fewer than the baseline: run with --write to lock in the cut` : ""}`,
  );
}
