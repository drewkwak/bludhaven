import { expect, test } from "bun:test";
import { count, over, totals } from "./ratchet";

const at = (code: string, filename: string) => ({ code, filename, message: "", labels: [{ span: { line: 1 } }] });

test("findings count per file and rule, in the config's spelling", () => {
  const c = count([
    at("eslint(complexity)", "a.ts"),
    at("eslint(complexity)", "a.ts"),
    at("typescript(no-non-null-assertion)", "b.ts"),
  ]);
  expect(c).toEqual({ "a.ts": { "eslint/complexity": 2 }, "b.ts": { "typescript/no-non-null-assertion": 1 } });
  expect(totals(c)).toEqual({ "eslint/complexity": 2, "typescript/no-non-null-assertion": 1 });
});

test("only a file and rule above its baseline fails; fewer passes", () => {
  const base = { "a.ts": { "eslint/complexity": 2 } };
  expect(over({ "a.ts": { "eslint/complexity": 1 } }, base)).toEqual([]);
  expect(over({ "a.ts": { "eslint/complexity": 3 } }, base)).toEqual([["a.ts", "eslint/complexity", 3, 2]]);
  expect(over({ "new.ts": { "eslint/max-depth": 1 } }, base)).toEqual([["new.ts", "eslint/max-depth", 1, 0]]);
});
