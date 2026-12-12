// Languages whose text the browser downloads only on their own pages (ADR 0037). Paraglide's
// per-message modules carry every language, so without this an English page would also download
// the Chinese text. In the browser's production build each message module keeps its English and
// Spanish text, and its Chinese text moves into one table per script that the client entry
// (src/client.tsx) loads before hydrating a Chinese page. The server build, the dev server and the
// tests use Paraglide's output as it is. Plain Node: vite.config imports it.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

/** A JavaScript parser giving ESTree nodes with UTF-16 offsets: the plugin context's, or Vite's parseAst. */
export type Parse = (code: string) => unknown;

/** Vite's normalizePath, without importing Vite here (test/optimize-deps reads src for bare imports). */
const normalizePath = (p: string) => p.replaceAll("\\", "/");

/** The languages split out, the keys of LOADERS in lazyText.ts. */
export const LAZY = ["zh-hans", "zh-hant"] as const;
export type LazyLocale = (typeof LAZY)[number];

const TABLE = "virtual:bludhaven-text/";

/** A message module for the browser, and its text in each split-out language (a function's source). */
export interface Split {
  code: string;
  text: Record<LazyLocale, string>;
}

interface Node {
  type: string;
  start: number;
  end: number;
  [k: string]: unknown;
}

const isNode = (v: unknown): v is Node =>
  typeof v === "object" && v !== null && typeof (v as { type?: unknown }).type === "string";
const child = (n: Node, k: string): Node | undefined => (isNode(n[k]) ? n[k] : undefined);
const children = (n: Node, k: string): Node[] => (Array.isArray(n[k]) ? n[k].filter(isNode) : []);
const ident = (n: Node | undefined): string | undefined =>
  n?.type === "Identifier" && typeof n.name === "string" ? n.name : undefined;
const lazyOf = (v: unknown): LazyLocale | undefined => LAZY.find((l) => l === v);

/** `locale === "zh-hans"`: the language an if statement tests for, when it is one split out. */
function testedLocale(n: Node): LazyLocale | undefined {
  const t = child(n, "test");
  if (t?.type !== "BinaryExpression" || t.operator !== "===" || ident(child(t, "left")) !== "locale") return undefined;
  return lazyOf(child(t, "right")?.value);
}

/** The name of a function's first parameter: `i` in `(i, options = {}) =>`, `inputs` in `(inputs = {}, …)`. */
function firstParam(fn: Node): string | undefined {
  const p = children(fn, "params")[0];
  return ident(p) ?? (p?.type === "AssignmentPattern" ? ident(child(p, "left")) : undefined);
}

/** Every node under `n` with the nearest enclosing function, depth first. */
function walk(n: Node, fn: Node | undefined, visit: (n: Node, fn: Node | undefined) => void) {
  visit(n, fn);
  const inner = n.type === "ArrowFunctionExpression" || n.type === "FunctionExpression" ? n : fn;
  for (const k of Object.keys(n)) {
    const v = n[k];
    for (const c of Array.isArray(v) ? v : [v]) if (isNode(c)) walk(c, inner, visit);
  }
}

interface Branch {
  at: Node;
  l: LazyLocale;
  /** What the branch returns: the message's text, or its parts (markup messages). */
  kind: "text" | "parts";
}

/**
 * Splits one Paraglide message module, number `id` in its folder. Paraglide writes a language's text
 * in one of three shapes: `if (locale === "zh-hans") return …`, an `if (locale === "zh-hans") { … }`
 * block for plurals, or, for a message with markup, a `const zh_hans_KEY = …` function with `.parts`
 * that the exported function calls. Each moves into the table, and the branches that returned it
 * become one `if (locale in lazyText) return lazyText[locale][id](inputs)`: a number costs English
 * pages a few bytes a message where a name would cost a dozen. `holder` is the module that exports
 * the loaded tables as `lazyText`. Returns undefined for a module that is not a message (the index).
 */
export function splitMessage(src: string, holder: string, id: number, parse: Parse): Split | undefined {
  const ast = parse(src);
  if (!isNode(ast)) throw new Error("lazyText: the module did not parse");
  const key = messageKey(children(ast, "body"));
  if (!key) return undefined;
  const m: Moving = { src, key, id, text: { "zh-hans": "", "zh-hant": "" }, hasParts: {}, edits: [] };
  moveConsts(m, children(ast, "body"));
  moveBranches(m, ast);
  let code = src;
  for (const [a, b, s] of m.edits.sort((x, y) => y[0] - x[0])) code = code.slice(0, a) + s + code.slice(b);
  // A branch left in a shape this does not know would quietly ship its text to every page.
  for (const l of LAZY) {
    const q = JSON.stringify(l);
    if (
      [`plural(${q}`, `locale === ${q}) {`, `locale === ${q}) return /**`, constName(l, key)].some((x) =>
        code.includes(x),
      )
    )
      throw new Error(`lazyText: ${key} still holds its ${l} text`);
  }
  if (m.edits.length) code = `import { lazyText as __lazyText } from ${JSON.stringify(holder)};\n${code}`;
  return { code, text: m.text };
}

/** One module being split: its source, what moves out, and the edits that take it out. */
interface Moving {
  src: string;
  key: string;
  id: number;
  text: Record<LazyLocale, string>;
  hasParts: Partial<Record<LazyLocale, boolean>>;
  edits: [number, number, string][];
}

/** `export const key = …`, or `const key1 = …; export { key1 as "keyName" }` for a key that is not a plain lowercase name. */
function messageKey(top: Node[]): string | undefined {
  const exports = top.filter((n) => n.type === "ExportNamedDeclaration");
  const declared = exports.map((n) => child(n, "declaration")).find((d) => d?.type === "VariableDeclaration");
  const first = declared && children(declared, "declarations")[0];
  return (
    ident(first && child(first, "id")) ??
    exports.flatMap((n) => children(n, "specifiers")).map((s) => ident(child(s, "local")))[0]
  );
}

const constName = (l: LazyLocale, key: string) => `${l.replace("-", "_")}_${key}`;

function entry(m: Moving, l: LazyLocale, value: string) {
  if (m.text[l]) throw new Error(`lazyText: ${m.key} has its ${l} text twice`);
  m.text[l] = value;
}

/** A markup message's `const zh_hans_KEY = …`: moves whole into the table. */
function moveConsts(m: Moving, top: Node[]) {
  for (const n of top) {
    const d = n.type === "VariableDeclaration" ? children(n, "declarations")[0] : undefined;
    const init = d && child(d, "init");
    const l = LAZY.find((x) => ident(d && child(d, "id")) === constName(x, m.key));
    if (!l || !init) continue;
    entry(m, l, m.src.slice(init.start, init.end));
    m.hasParts[l] = m.src.slice(init.start, init.end).includes("parts:");
    m.edits.push([n.start, n.end, ""]);
  }
}

/** Every `if (locale === "zh-…")`: its text moves into the table, and the branches become one call into it. */
function moveBranches(m: Moving, ast: Node) {
  const groups = new Map<Node, Branch[]>();
  walk(ast, undefined, (n, fn) => {
    const l = n.type === "IfStatement" ? testedLocale(n) : undefined;
    const then = child(n, "consequent");
    if (!l || !then || !fn) return;
    const body = m.src.slice(then.start, then.end);
    // The exported function of a markup message, calling the const above for its text or parts.
    const calls = body.includes(constName(l, m.key));
    if (!calls)
      entry(
        m,
        l,
        `(${firstParam(fn) ?? "inputs"}) => {${then.type === "BlockStatement" ? body.slice(1, -1) : body}\n}`,
      );
    groups.set(fn, [
      ...(groups.get(fn) ?? []),
      { at: n, l, kind: calls && body.includes(".parts") ? "parts" : "text" },
    ]);
  });
  for (const [fn, branches] of groups) {
    const p = firstParam(fn) ?? "inputs";
    const call = (b: Branch, l: string) => {
      const f = `__lazyText[${l}][${m.id}]`;
      if (b.kind === "text") return `${f}(${p})`;
      return m.hasParts[b.l] ? `${f}.parts(${p})` : `[{ type: "text", value: ${f}(${p}) }]`;
    };
    // One branch for every split-out language when the function has one for each, alike.
    const alike =
      branches.length === LAZY.length &&
      LAZY.every((l) => branches.some((b) => b.l === l)) &&
      new Set(branches.map((b) => `${b.kind}${m.hasParts[b.l] ?? ""}`)).size === 1;
    branches.forEach((b, i) => {
      const one = i === 0 ? `if (locale in __lazyText) return ${call(b, "locale")};` : "";
      const q = JSON.stringify(b.l);
      m.edits.push([b.at.start, b.at.end, alike ? one : `if (locale === ${q}) return ${call(b, q)};`]);
    });
  }
}

/** The message modules in `dir`, in the order that numbers them. */
export const messageFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".js") && f !== "_index.js")
    .sort();

/** The table of one language: an array of every message's function in it, by number. */
export function lazyTable(dir: string, l: LazyLocale, holder: string, parse: Parse): string {
  const fns = messageFiles(dir).map(
    (f, id) => splitMessage(readFileSync(resolve(dir, f), "utf8"), holder, id, parse)?.text[l] ?? "",
  );
  return `import * as __paraglideRegistry from ${JSON.stringify(normalizePath(resolve(dir, "../registry.js")))};\nexport default [\n${fns.join(",\n")}\n];\n`;
}

/** The query that imports a per-language table module whole (lib/lazyText.ts); without it the
 * browser's production build gets the module's objects empty, filled when the language loads. */
const FULL = "?full";

/** A per-language table module with every exported object empty: `export const X = {}`. */
export function emptyTables(code: string): string {
  const names = [...code.matchAll(/^export const (\w+)\b/gm)].map((x) => x[1]);
  if (names.length === 0) throw new Error("lazyText: a table module exports no consts");
  return names.map((n) => `export const ${n} = {};`).join("\n") + "\n";
}

/**
 * The Vite plugin. `messages` is Paraglide's messages folder, `holder` the module that keeps the
 * loaded tables (src/lib/lazyText.ts). Outside the browser's production build the tables are empty
 * modules and nothing is rewritten.
 */
export function lazyText(opts: { messages: string; holder: string; tables: string[] }): Plugin {
  const dir = normalizePath(opts.messages);
  const tables = new Set(opts.tables.map(normalizePath));
  const holder = normalizePath(opts.holder);
  /** Each message module's number, read once per build when the first one is transformed (after Paraglide compiled). */
  let ids: Map<string, number> | undefined;
  const split = (env: { name: string; config: { command: string } } | undefined) =>
    env?.name === "client" && env.config.command === "build";
  return {
    name: "bludhaven-lazy-text",
    buildStart() {
      ids = undefined;
    },
    resolveId(id) {
      return id.startsWith(TABLE) ? `\0${id}` : undefined;
    },
    load(id) {
      if (!id.startsWith(`\0${TABLE}`)) return undefined;
      const l = lazyOf(id.slice(TABLE.length + 1));
      if (!l) throw new Error(`lazyText: no table ${id.slice(1)}`);
      return split(this.environment) ? lazyTable(dir, l, holder, (c) => this.parse(c)) : "export default [];";
    },
    transform(code, id) {
      if (!split(this.environment)) return undefined;
      const file = normalizePath(id.split("?")[0] ?? id);
      if (tables.has(file)) return id.endsWith(FULL) ? undefined : { code: emptyTables(code), map: null };
      if (!file.startsWith(`${dir}/`) || !file.endsWith(".js")) return undefined;
      ids ??= new Map(messageFiles(dir).map((f, i) => [`${dir}/${f}`, i]));
      const n = ids.get(file);
      if (n === undefined) return undefined;
      const s = splitMessage(code, holder, n, (c) => this.parse(c));
      return s ? { code: s.code, map: null } : undefined;
    },
  };
}
