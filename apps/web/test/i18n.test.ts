import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INDEXED, alternates, intlLocale, localPath } from "../src/lib/i18n";
import { baseLocale, deLocalizeUrl, locales } from "../src/paraglide/runtime.js";

const DIR = join(import.meta.dir, "../messages");
const settings = JSON.parse(readFileSync(join(import.meta.dir, "../project.inlang/settings.json"), "utf8")) as {
  locales: string[];
};
const load = (l: string) => {
  const { $schema: _, ...rest } = JSON.parse(readFileSync(join(DIR, `${l}.json`), "utf8")) as Record<string, unknown>;
  return rest;
};
/** The {placeholders} a message uses, across all its variants. */
const holes = (v: unknown): string[] =>
  [...new Set([...JSON.stringify(v).matchAll(/\{(\w+)\}/g)].map((x) => x[1]!))].sort();

test("every configured language has a message file, and the compiled runtime knows them all", () => {
  const want: string[] = [...settings.locales].sort();
  const files = readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5))
    .sort();
  expect(files).toEqual(want);
  expect<string[]>([...locales].sort()).toEqual(want);
  expect(baseLocale).toBe("en");
});

test("every language has every English message, nothing empty, and no placeholder English lacks", () => {
  const en = load("en");
  expect(Object.keys(en).length).toBeGreaterThan(0);
  for (const l of settings.locales) {
    const msgs = load(l);
    expect({ l, keys: Object.keys(msgs).sort() }).toEqual({ l, keys: Object.keys(en).sort() });
    for (const [k, v] of Object.entries(msgs)) {
      expect({ l, k, empty: JSON.stringify(v).replace(/[\s"]/g, "") === "" }).toEqual({ l, k, empty: false });
      // A translation may leave a value out (Spanish search says less while it reads English only),
      // but never invent one the code doesn't pass.
      expect({ l, k, unknown: holes(v).filter((h) => !holes(en[k]).includes(h)) }).toEqual({ l, k, unknown: [] });
    }
  }
});

test("message files stay sorted by key, so threads adding different areas merge cleanly", () => {
  for (const l of settings.locales) {
    const keys = Object.keys(load(l));
    expect({ l, keys }).toEqual({ l, keys: [...keys].sort() });
  }
});

test("every plural message has a catch-all variant (Spanish says \"many\" for a million, Chinese has only \"other\")", () => {
  for (const l of settings.locales)
    for (const [k, v] of Object.entries(load(l))) {
      if (typeof v === "string") continue;
      const keys = (v as { match: Record<string, string> }[]).flatMap((x) => Object.keys(x.match));
      expect({ l, k, catchAll: keys.some((x) => x.endsWith("=*")) }).toEqual({ l, k, catchAll: true });
    }
});

test("English keeps the bare path and Spanish lives under /es", () => {
  expect(localPath("/b/1009720001", "en")).toBe("/b/1009720001");
  expect(localPath("/b/1009720001", "es")).toBe("/es/b/1009720001");
  expect(localPath("/?q=rats", "es")).toBe("/es/?q=rats");
  expect(deLocalizeUrl("https://example.org/es/t/36061000100").pathname).toBe("/t/36061000100");
  expect(deLocalizeUrl("https://example.org/estates").pathname).toBe("/estates");
});

test("numbers follow New York conventions in every language", () => {
  for (const l of locales) expect(new Intl.NumberFormat(intlLocale(l)).format(1234.5)).toBe("1,234.5");
});

test("hreflang links appear only once a second language is indexable", () => {
  const abs = (p: string) => `https://example.org${p}`;
  if (INDEXED.length < 2) expect(alternates("/b/1", abs)).toEqual([]);
  else expect(alternates("/b/1", abs).map((x) => x.hrefLang)).toEqual([...INDEXED, "x-default"]);
});

test("links the app writes keep the page's language; files, data and other sites don't", async () => {
  const { localHref } = await import("../src/lib/i18n");
  const { overwriteGetLocale } = await import("../src/paraglide/runtime.js");
  overwriteGetLocale(() => "es");
  try {
    expect(localHref("/b/1009720001#stabilized")).toBe("/es/b/1009720001#stabilized");
    expect(localHref("/?sel=tract:36061000100")).toBe("/es/?sel=tract:36061000100");
    expect(localHref("/es/b/1")).toBe("/es/b/1");
    for (const h of [
      "#worst",
      "https://example.org/x",
      "//cdn.example.org/a.js",
      "/pub/manifest.json",
      "/api/v1/ask",
      "/og/b/1.png",
      "/poster.svg",
      "mailto:a@example.org",
    ])
      expect(localHref(h)).toBe(h);
    expect(localHref(undefined)).toBeUndefined();
  } finally {
    overwriteGetLocale(() => "en");
  }
  expect(localHref("/b/1")).toBe("/b/1");
});

test("dataset names, domains and layer notes follow the page's language", async () => {
  const { CATALOG, LAYER_INFO, TITLES } = await import("@bludhaven/catalog");
  const { TITLES_ES, DOMAINS_ES } = await import("../../../packages/catalog/src/names.es");
  // Every hand-written English title has its Spanish one, and every domain too.
  expect(Object.keys(TITLES).filter((k) => !TITLES_ES[k])).toEqual([]);
  expect(CATALOG.map((c) => c.domain).filter((d) => !DOMAINS_ES[d])).toEqual([]);
  const { overwriteGetLocale } = await import("../src/paraglide/runtime.js");
  await import("../src/lib/i18n");
  const layers = LAYER_INFO as Record<string, { name: string; sub: string }>;
  const english = { hpd: layers.hpd!.name, rent: layers.rent!.sub, housing: CATALOG[0]!.name };
  overwriteGetLocale(() => "es");
  try {
    expect(layers.hpd!.name).toBe("Infracciones de HPD");
    expect(layers.rent!.sub).toContain("sectores censales");
    expect(CATALOG[0]!.name).toBe("Vivienda");
  } finally {
    overwriteGetLocale(() => "en");
  }
  expect({ hpd: layers.hpd!.name, rent: layers.rent!.sub, housing: CATALOG[0]!.name }).toEqual(english);
  expect(english.hpd).toBe("HPD violations");
});


test("Chinese lives under /zh-hans and /zh-hant, and its dataset names follow the page", async () => {
  expect(localPath("/b/1009720001", "zh-hans")).toBe("/zh-hans/b/1009720001");
  expect(localPath("/b/1009720001", "zh-hant")).toBe("/zh-hant/b/1009720001");
  expect(deLocalizeUrl("https://example.org/zh-hant/t/36061000100").pathname).toBe("/t/36061000100");
  const { CATALOG, LAYER_INFO, TITLES } = await import("@bludhaven/catalog");
  const { TITLES_ZH_HANS, DOMAINS_ZH_HANS } = await import("../../../packages/catalog/src/names.zh-hans");
  expect(Object.keys(TITLES).filter((k) => !TITLES_ZH_HANS[k])).toEqual([]);
  expect(CATALOG.map((c) => c.domain).filter((d) => !DOMAINS_ZH_HANS[d])).toEqual([]);
  const { overwriteGetLocale } = await import("../src/paraglide/runtime.js");
  const layers = LAYER_INFO as Record<string, { name: string }>;
  try {
    overwriteGetLocale(() => "zh-hans");
    expect(layers.hpd?.name).toBe("HPD违规");
    overwriteGetLocale(() => "zh-hant");
    expect(layers.hpd?.name).toBe("HPD違規");
  } finally {
    overwriteGetLocale(() => "en");
  }
});
