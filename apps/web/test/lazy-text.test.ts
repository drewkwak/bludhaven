// The browser build's split of Chinese text out of Paraglide's message modules (lib/lazyText.vite.ts,
// ADR 0037): every message, rebuilt from its split module and the tables, says exactly what
// Paraglide's own module says, in every language, and the split modules hold no Chinese text.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseAst } from "vite";
import { emptyTables, LAZY, lazyTable, messageFiles, splitMessage } from "../src/lib/lazyText.vite";
import { lazyText } from "../src/lib/lazyText";
import { locales } from "../src/paraglide/runtime.js";

const PARAGLIDE = resolve(import.meta.dir, "../src/paraglide");
const DIR = join(PARAGLIDE, "messages");
const HOLDER = resolve(import.meta.dir, "../src/lib/lazyText.ts");
const files = messageFiles(DIR);

type Message = ((i: unknown, o?: { locale: string }) => string) & {
  parts?: (i: unknown, o?: { locale: string }) => unknown[];
};
const isMessage = (v: unknown): v is Message => typeof v === "function";

/** Inputs that answer any name: 1 or 7, so plurals take both their branches. */
const inputs = (n: number) => new Proxy({}, { get: (_, k) => (k === Symbol.toPrimitive ? undefined : n) });

/** The split modules and the tables, written beside each other, importing Paraglide's runtime. */
function write(tmp: string) {
  for (const l of LAZY) writeFileSync(join(tmp, `${l}.js`), lazyTable(DIR, l, HOLDER, parseAst));
  for (const [id, f] of files.entries()) {
    const code = splitMessage(readFileSync(join(DIR, f), "utf8"), HOLDER, id, parseAst)?.code ?? "";
    const abs = (name: string) => JSON.stringify(join(PARAGLIDE, name));
    writeFileSync(
      join(tmp, f),
      code.replaceAll("'../runtime.js'", abs("runtime.js")).replaceAll("'../registry.js'", abs("registry.js")),
    );
  }
}

async function firstExport(path: string, name?: string): Promise<unknown> {
  const mod: unknown = await import(path);
  if (typeof mod !== "object" || mod === null) return undefined;
  const entries: [string, unknown][] = Object.entries(mod);
  return (name ? entries.find(([k]) => k === name) : entries[0])?.[1];
}

const asTable = (t: unknown): Message[] => {
  if (!Array.isArray(t)) throw new Error("no table");
  const out: Message[] = [];
  t.forEach((f: unknown, i) => {
    if (isMessage(f)) out[i] = f;
  });
  return out;
};

/** The same text and parts from both, in one language, for inputs that are all `n`. */
function same(before: Message, after: Message, n: number, locale: string) {
  const o = { locale };
  if (after(inputs(n), o) !== before(inputs(n), o)) return false;
  return JSON.stringify(after.parts?.(inputs(n), o)) === JSON.stringify(before.parts?.(inputs(n), o));
}

describe("lazyText", () => {
  test("the loaders and the split agree on the languages", () => {
    expect(LAZY.every((l) => locales.includes(l))).toBe(true);
  });

  test("no split module keeps Chinese text", () => {
    for (const [id, f] of files.entries()) {
      const s = splitMessage(readFileSync(join(DIR, f), "utf8"), HOLDER, id, parseAst);
      expect(s).toBeDefined();
      if (/[\u3400-\u9fff\uff00-\uffef]/.test(s?.code ?? "")) throw new Error(`${f} keeps Chinese text`);
    }
  });

  test("every message says the same in every language", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "lazytext-"));
    try {
      write(tmp);
      for (const l of LAZY) lazyText[l] = asTable(await firstExport(join(tmp, `${l}.js`), "default"));
      let checked = 0;
      for (const f of files) {
        const before = await firstExport(join(DIR, f));
        const after = await firstExport(join(tmp, f));
        if (!isMessage(before) || !isMessage(after)) throw new Error(`${f} exports no message`);
        const differs = locales.find((locale) => !same(before, after, 1, locale) || !same(before, after, 7, locale));
        if (differs) throw new Error(`${f} differs in ${differs}`);
        checked++;
      }
      expect(checked).toBe(files.length);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
      for (const l of LAZY) delete lazyText[l];
    }
  }, 60_000);
});

test("a per-language table module keeps its exports, empty, until its language loads", () => {
  const code = 'export const TITLES_X = {\n  a: "甲",\n};\nexport const NOTES_X = { b: "乙" };\n';
  expect(emptyTables(code)).toBe("export const TITLES_X = {};\nexport const NOTES_X = {};\n");
  expect(() => emptyTables("const a = 1;")).toThrow();
});
