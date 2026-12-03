// G18 copy: long UI strings get a second look. Captions, legends, notes and hints should read like an
// ops tool's labels: the fact, the number, the source. A string longer than MAX characters (with each
// `${…}` or `{…}` counted as one character) is usually a second sentence explaining something the
// screen already shows. Each file may keep the long strings it has today (copy-baseline.json); a new
// one fails until it is cut, or the baseline is raised in the same PR with a reason in its description.
//   bun scripts/gates/copy.ts           check
//   bun scripts/gates/copy.ts --write   rewrite the baseline to today's counts (after cutting copy)
//   bun scripts/gates/copy.ts --list    print every long string, longest first
import { Glob } from "bun";

export const MAX = 90;
const ROOT = "apps/web/src";
const BASELINE = "scripts/gates/copy-baseline.json";

/** Comments become spaces, so line numbers and offsets hold. URLs inside strings are left alone. */
function blankComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, p: string) => p + " ".repeat(m.length - p.length));
}

/** `{…}` and `${…}` collapsed to one character, nested ones too. */
function collapse(t: string): string {
  let prev;
  do {
    prev = t;
    t = t.replace(/\$?\{[^{}]*\}/g, "…");
  } while (t !== prev);
  return t;
}

export interface Long {
  line: number;
  length: number;
  text: string;
}

/** Prose a person reads in a .tsx file: JSX text runs and string literals of several words. */
export function longStrings(source: string, max = MAX): Long[] {
  const src = blankComments(source);
  const out: Long[] = [];
  const lineAt = (i: number) => src.slice(0, i).split("\n").length;
  // JSX text between tags, with its {expressions} collapsed.
  for (const m of src.matchAll(/>([^<>]{20,})</g)) {
    const t = collapse(m[1]!);
    if (/[;=]|\)\s*\{|=>|&&|\|\||\)\s*…|\)\s*:\s*\w|\bfunction\s+\w+\(/.test(t)) continue; // code, not text
    const text = t.replace(/\s+/g, " ").trim();
    if (text.split(" ").length < 5 || text.length <= max) continue;
    out.push({ line: lineAt(m.index!), length: text.length, text });
  }
  // Double-quoted and template strings that read as sentences.
  for (const m of src.matchAll(/(["`])((?:(?!\1)[^\\\n]|\\.){40,})\1/g)) {
    const text = collapse(m[2]!);
    if (!/^[A-Z←→⌘0-9"'(…]/.test(text) || text.split(" ").length < 6 || text.length <= max) continue;
    out.push({ line: lineAt(m.index!), length: text.length, text });
  }
  return out;
}

async function scan(): Promise<Map<string, Long[]>> {
  const found = new Map<string, Long[]>();
  for await (const f of new Glob(`${ROOT}/**/*.tsx`).scan(".")) {
    if (f.includes(".test.")) continue;
    const long = longStrings(await Bun.file(f).text());
    if (long.length) found.set(f, long);
  }
  return found;
}

if (import.meta.main) {
  const found = await scan();
  const arg = process.argv[2];
  if (arg === "--list") {
    const all = [...found].flatMap(([f, ls]) => ls.map((l) => ({ f, ...l }))).sort((a, b) => b.length - a.length);
    for (const l of all) console.log(`${l.length}\t${l.f}:${l.line}\t${l.text}`);
    process.exit(0);
  }
  const counts = Object.fromEntries([...found].sort(([a], [b]) => a.localeCompare(b)).map(([f, ls]) => [f, ls.length]));
  if (arg === "--write") {
    await Bun.write(BASELINE, `${JSON.stringify(counts, null, 2)}\n`);
    console.log(`copy: baseline written, ${Object.values(counts).reduce((a, b) => a + b, 0)} long strings`);
    process.exit(0);
  }
  const base = (await Bun.file(BASELINE).json()) as Record<string, number>;
  let bad = 0;
  let shrunk = 0;
  for (const [f, ls] of found) {
    const allowed = base[f] ?? 0;
    if (ls.length > allowed) {
      bad++;
      console.log(`${f}: ${ls.length} UI strings over ${MAX} characters, baseline ${allowed}. Cut these to a label:`);
      for (const l of ls)
        console.log(`  ${f}:${l.line} (${l.length}) ${l.text.slice(0, 140)}${l.text.length > 140 ? "…" : ""}`);
    } else if (ls.length < allowed) shrunk++;
  }
  for (const f of Object.keys(base)) if (!found.has(f)) shrunk++;
  if (bad) {
    console.log(
      `\n${bad} file(s) gained long UI strings. Say it in fewer words: drop the second sentence, the "click X to Y"`,
    );
    console.log("where the control is visible, and the hedges. Keep facts, numbers and sources.");
    process.exit(1);
  }
  console.log(`copy: ok${shrunk ? ` (${shrunk} file(s) under baseline: run with --write to lock in the cut)` : ""}`);
}
