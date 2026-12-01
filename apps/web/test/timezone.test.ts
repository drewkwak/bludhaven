// Every date or time the app formats names its time zone. The server renders in UTC and the browser
// in the visitor's zone, so "Updated Dec 1" on the server became "Updated Nov 30" in a New York
// browser in the evening, and React threw away the page's server HTML (error #418) to redraw it.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "../../..");
// What the browser runs: the app and the packages it renders with. The pipeline runs in one place and
// writes Socrata's zone-less query times on purpose.
const DIRS = [
  "apps/web/src",
  ...readdirSync(join(ROOT, "packages"))
    .filter((p) => p !== "pipeline")
    .map((p) => `packages/${p}/src`),
];

function files(dir: string): string[] {
  let out: string[] = [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const n of names) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out = out.concat(files(p));
    else if (/\.tsx?$/.test(n) && !/\.(server|test|gen)\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

/** The text of the call's arguments, from the "(" at `open` to its matching ")". */
function argsAt(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && --depth === 0) return src.slice(open + 1, i);
  }
  return src.slice(open + 1);
}

test("dates and times are formatted in a named time zone", () => {
  const bad: string[] = [];
  for (const f of DIRS.flatMap((d) => files(join(ROOT, d)))) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(
      /\.(toLocaleDateString|toLocaleTimeString|toLocaleString)\(|new Intl\.DateTimeFormat\(/g,
    )) {
      const args = argsAt(src, m.index! + m[0].length - 1);
      // toLocaleString on a number (counts, money) has no zone to name.
      if (m[1] === "toLocaleString" && !/\b(month|day|weekday|hour|minute|year|dateStyle|timeStyle)\b/.test(args))
        continue;
      if (!/timeZone\b/.test(args)) bad.push(`${relative(ROOT, f)}:${src.slice(0, m.index).split("\n").length}`);
    }
    // A built date-time with no zone ("2026-09-01T12:00:00") is read in the browser's own zone.
    for (const m of src.matchAll(/T\d\d:\d\d(:\d\d)?`/g))
      bad.push(`${relative(ROOT, f)}:${src.slice(0, m.index).split("\n").length} (no Z)`);
  }
  expect(bad).toEqual([]);
});
