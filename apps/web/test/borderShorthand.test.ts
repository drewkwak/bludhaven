// StyleX drops a multi-value border shorthand ("1px solid …") without an error, so the line never
// draws. Styles spell borders as Width, Style and Color longhands; this keeps it that way.
import { expect, test } from "bun:test";
import { Glob } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../../..");
const SHORTHAND =
  /\bborder(?:Top|Bottom|Left|Right|Inline|InlineStart|InlineEnd|Block|BlockStart|BlockEnd)?\s*:\s*(?:\{[^}]*)?[`"'][^`"']*\s(?:solid|dashed|dotted|double)\b/;

test("no multi-value border shorthands in StyleX styles", () => {
  const hits: string[] = [];
  for (const dir of ["apps/web/src", "packages"]) {
    for (const f of new Glob("**/*.{ts,tsx}").scanSync(join(ROOT, dir))) {
      if (f.includes("node_modules") || f.includes(".gen.")) continue;
      const src = readFileSync(join(ROOT, dir, f), "utf8");
      if (!src.includes("stylex.create")) continue;
      src.split("\n").forEach((line, i) => {
        if (SHORTHAND.test(line)) hits.push(`${dir}/${f}:${i + 1}`);
      });
    }
  }
  expect(hits).toEqual([]);
});
