// The text of languages the browser downloads only on their own pages (ADR 0037). In the browser's
// production build the Chinese text of every message lives in one table per script
// (lazyText.vite.ts), and each message module reads it from `lazyText`. The client entry
// (src/client.tsx) loads the page's table before it hydrates; the language changes only with a full
// page load (the language links are plain <a href>), so every later render finds it there. In
// development and on the server the tables are empty and messages carry their own text.
import type { Locale } from "../paraglide/runtime.js";
import type { LazyLocale } from "./lazyText.vite";
import * as namesHans from "@bludhaven/catalog/names.zh-hans";
import * as namesHant from "@bludhaven/catalog/names.zh-hant";

/** A compiled message: its text, and its parts for messages with markup. */
type Message = ((inputs: unknown) => string) & { parts?: (inputs: unknown) => unknown[] };
/** Every message in one language, by its number (lazyText.vite.ts); a hole where it has none. */
type Table = Message[];

export const lazyText: Partial<Record<LazyLocale, Table>> = {};

const LOADERS: Record<LazyLocale, () => Promise<Table>> = {
  "zh-hans": () => import("virtual:bludhaven-text/zh-hans").then((t) => t.default),
  "zh-hant": () => import("virtual:bludhaven-text/zh-hant").then((t) => t.default),
};

/** Modules of per-language tables (dataset names) whose objects the browser's production build
 * empties (lazyText.vite.ts `tables`), and their whole copies, which fill them. */
const FILLS: Record<LazyLocale, [Record<string, object>, () => Promise<Record<string, unknown>>]> = {
  "zh-hans": [namesHans, () => import("@bludhaven/catalog/names.zh-hans?full")],
  "zh-hant": [namesHant, () => import("@bludhaven/catalog/names.zh-hant?full")],
};

/** Fills each emptied table in place; in development and on the server they are already full. */
async function fill(l: LazyLocale) {
  const [into, load] = FILLS[l];
  const full = await load();
  for (const [k, v] of Object.entries(into)) if (Object.keys(v).length === 0) Object.assign(v, full[k]);
}

const isLazy = (l: Locale): l is LazyLocale => Object.hasOwn(LOADERS, l);

/** Loads the page language's table, if it has one; resolves at once for every other language. */
export async function loadLazyText(l: Locale): Promise<void> {
  if (!isLazy(l) || lazyText[l]) return;
  const [table] = await Promise.all([LOADERS[l](), fill(l)]);
  lazyText[l] = table;
}
