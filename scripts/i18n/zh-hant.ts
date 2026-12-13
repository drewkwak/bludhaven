// Traditional Chinese (zh-hant) is written from Simplified (zh-hans), never by hand (ADR 0037).
// OpenCC converts phrase by phrase, so 皇后区 stays 皇后區 where a letter-by-letter table would write
// 皇後區. Taiwan letterforms (裡, 麵, 著) with the words left as written: New York's Chinese papers
// print these forms, and Hong Kong readers read them too. 台 stays 台, as both print it.
//
//   bun scripts/i18n/zh-hant.ts          write apps/web/messages/zh-hant.json and the catalog's names
//   bun scripts/i18n/zh-hant.ts --check  list what is out of date and exit 1 (test/zh-hant.test.ts)
//
// Code tables keyed by Locale carry their "zh-hant" entry beside the "zh-hans" one, written once by
// this conversion. The check holds them to it: any Simplified run of Chinese in a source file must
// have its Traditional form in the same file, so a zh-hans edit without its zh-hant twin fails.
import * as OpenCC from "opencc-js";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const MESSAGES = join(ROOT, "apps/web/messages");
const convert = OpenCC.Converter({ from: "cn", to: "tw" });

/** A Simplified string in Traditional. */
export const toHant = (s: string) => convert(s).replace(/臺/g, "台");

/** Every text inside a message (plain, or the texts of its variants), converted; declarations are code. */
function hantValue(v: unknown): unknown {
  if (typeof v === "string") return toHant(v);
  if (Array.isArray(v)) return v.map(hantValue);
  if (typeof v === "object" && v !== null) {
    const o = v as { match?: Record<string, string> };
    if (o.match) return { ...o, match: Object.fromEntries(Object.entries(o.match).map(([k, x]) => [k, toHant(x)])) };
  }
  return v;
}

/** The zh-hant message file as it should read. */
export function hantMessages(): string {
  const hans: unknown = JSON.parse(readFileSync(join(MESSAGES, "zh-hans.json"), "utf8"));
  if (typeof hans !== "object" || hans === null) throw new Error("zh-hans.json is not an object");
  const out = Object.fromEntries(Object.entries(hans).map(([k, v]) => [k, k === "$schema" ? v : hantValue(v)]));
  return `${JSON.stringify(out, null, 2)}\n`;
}

const CATALOG = join(ROOT, "packages/catalog/src");
/** The catalog's Traditional names: the Simplified file converted, its names renamed. */
export const hantCatalog = () =>
  `// Written by scripts/i18n/zh-hant.ts from names.zh-hans.ts: edit that file, then run the script.\n${toHant(
    readFileSync(join(CATALOG, "names.zh-hans.ts"), "utf8"),
  ).replace(/_ZH_HANS\b/g, "_ZH_HANT")}`;

const LANG = join(ROOT, "apps/web/src/lib/lang");
const STORIES = join(ROOT, "apps/web/src/features/stories");
const toHk = OpenCC.Converter({ from: "cn", to: "hk" });
/** Simplified letters with more than one Traditional form, by sense (发: 發 send, 髮 hair). */
const MORE: Record<string, string> = {
  虫: "蟲",
  发: "髮",
  干: "幹乾",
  里: "裏",
  面: "麵",
  台: "臺",
  只: "隻",
  余: "餘",
  系: "係繫",
  制: "製",
  冲: "沖衝",
  范: "範",
  后: "後",
  么: "麼麽",
};
/**
 * The Traditional forms of every Simplified letter the Chinese phrasebook's rules are written with,
 * so a rule matches a search typed in either script.
 */
export function hantLetters(): string {
  const src = readdirSync(LANG)
    .filter((f) => f.startsWith("zh-hans"))
    .map((f) => readFileSync(join(LANG, f), "utf8"))
    .join("");
  const letters = [...new Set(src.match(/\p{Script=Han}/gu) ?? [])].sort();
  const rows = letters
    .map((ch) => {
      const forms = [...new Set((toHant(ch) + convert(ch) + toHk(ch) + (MORE[ch] ?? "")).split(""))].filter(
        (x) => x !== ch,
      );
      return forms.length ? `  ${ch}: "${forms.join("")}",` : "";
    })
    .filter(Boolean);
  return `// Written by scripts/i18n/zh-hant.ts from the letters of lib/lang/zh-hans*.ts: do not edit.\n/** Simplified letter -> its Traditional forms. */\nexport const TRAD: Readonly<Record<string, string>> = {\n${rows.join("\n")}\n};\n`;
}

/** Generated files, and what each should hold. */
/** A story's Simplified page as its Traditional page: letters, its own addresses, language tags and fonts. */
export const hantStory = (html: string) =>
  toHant(html)
    .replaceAll("/zh-hans/", "/zh-hant/")
    .replaceAll('l: "zh-hans"', 'l: "zh-hant"')
    .replace('lang="zh-Hans"', 'lang="zh-Hant"')
    .replace('content="zh_CN"', 'content="zh_TW"')
    .replaceAll('"PingFang SC"', '"PingFang TC"')
    .replaceAll('"Hiragino Sans GB"', '"Hiragino Sans TC"')
    .replaceAll('"Microsoft YaHei"', '"Microsoft JhengHei"')
    .replaceAll('"Noto Sans CJK SC"', '"Noto Sans CJK TC"')
    .replaceAll('"Noto Sans SC"', '"Noto Sans TC"')
    .replaceAll(
      '"Songti SC","Noto Serif CJK SC","Noto Serif SC",SimSun',
      '"Songti TC","Noto Serif CJK TC","Noto Serif TC",PMingLiU',
    );

/** Stories translated to Chinese: written in Simplified under stories/zh-hans/, generated under stories/zh-hant/. */
function storyPages(): [string, () => string][] {
  return readdirSync(join(STORIES, "zh-hans"))
    .filter((f) => f.endsWith(".html"))
    .map((f) => [join(STORIES, "zh-hant", f), () => hantStory(readFileSync(join(STORIES, "zh-hans", f), "utf8"))]);
}

const GENERATED: [string, () => string][] = [
  [join(MESSAGES, "zh-hant.json"), hantMessages],
  [join(CATALOG, "names.zh-hant.ts"), hantCatalog],
  [join(LANG, "zh-trad.gen.ts"), hantLetters],
  ...storyPages(),
];

/** Runs of Chinese (with its punctuation): the units the check compares. */
const RUN = /[\p{Script=Han}　-〿！-～]+/gu;
/** Simplified runs written in a file whose Traditional form is missing from it. */
export function missingHant(src: string): string[] {
  const out = new Set<string>();
  // A line marked "zh-hant: as written" is Simplified on purpose (a language's own name).
  const checked = src
    .split("\n")
    .filter((l) => !l.includes("zh-hant: as written"))
    .join("\n");
  for (const [run] of checked.matchAll(RUN)) {
    const t = toHant(run);
    if (t !== run && !src.includes(t)) out.add(run);
  }
  return [...out];
}

/** Every source file of the app. */
function* sources(dir: string): Generator<string> {
  for (const f of readdirSync(dir)) {
    if (f === "node_modules" || f === "paraglide" || f.startsWith(".")) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (/\.(ts|tsx)$/.test(f) && !f.endsWith(".gen.ts")) yield p;
  }
}

/** Text as Bun's formatter (gate G1) writes it, so the files it makes pass the format check. */
function formatted(text: string, ext: string): string {
  // Inside the repository, so the formatter reads the repository's own settings (bunfig.toml).
  const dir = join(ROOT, "node_modules/.cache/zh-hant");
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `${process.pid}${ext}`);
  writeFileSync(tmp, text);
  Bun.spawnSync(["bun", "fmt", "--no-script", "--write", tmp], { cwd: ROOT, stdout: "ignore", stderr: "ignore" });
  return readFileSync(tmp, "utf8");
}

/** What is out of date: generated files (rewritten unless checking) and sources missing a zh-hant twin. */
export function sync(check: boolean): string[] {
  const stale: string[] = [];
  for (const [file, make] of GENERATED) {
    const want = file.endsWith(".gen.ts") || file.endsWith(".html") ? make() : formatted(make(), extname(file));
    let have = "";
    try {
      have = readFileSync(file, "utf8");
    } catch {}
    // Layout is G1's to judge; a formatter that lays the file out differently is not a stale file.
    if (have === want || (check && have.replace(/\s+/g, "") === want.replace(/\s+/g, ""))) continue;
    stale.push(relative(ROOT, file));
    if (check) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, want);
  }
  // Only files with a zh-hant table: a phrasebook reads both scripts and keeps Simplified patterns.
  for (const p of sources(join(ROOT, "apps/web/src"))) {
    const src = readFileSync(p, "utf8");
    if (p.includes("/lib/lang/") || (!src.includes('"zh-hant"') && !src.includes("ZH_HANT"))) continue;
    const gap = missingHant(src);
    if (gap.length) stale.push(`${relative(ROOT, p)}: no zh-hant twin for ${gap.slice(0, 5).join(", ")}`);
  }
  return stale;
}

if (import.meta.main) {
  const check = process.argv.includes("--check");
  const stale = sync(check);
  const left = check ? stale : stale.filter((s) => s.includes(": no zh-hant twin"));
  if (left.length) {
    console.error(
      `zh-hant is out of date:\n  ${left.join("\n  ")}\nRun bun scripts/i18n/zh-hant.ts; a source table needs its "zh-hant" entry by hand.`,
    );
    process.exit(1);
  }
  console.log(stale.length ? `wrote ${stale.join(", ")}` : "zh-hant: up to date");
}
