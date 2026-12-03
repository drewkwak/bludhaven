import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ASK_SOURCES, askCode } from "../src/ask/askcode";

const web = resolve(import.meta.dir, "..");

test("every file Ask's answers are made by exists, and the hash is stable", () => {
  for (const f of ASK_SOURCES) expect({ f, ok: existsSync(resolve(web, f)) }).toEqual({ f, ok: true });
  expect(askCode(web)).toMatch(/^[0-9a-f]{12}$/);
  expect(askCode(web)).toBe(askCode(web));
});
