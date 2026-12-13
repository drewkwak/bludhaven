// A story's translated card has a translated page, and a page in a language with some translated
// stories marks the rest as English.
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { STORIES } from "../src/features/stories/list";
import { storyIn, TRANSLATED_CARDS } from "../src/features/stories/translations";

test("every translated card has its page, and every page its card", () => {
  for (const [lang, cards] of Object.entries(TRANSLATED_CARDS)) {
    for (const path of Object.keys(cards)) {
      expect(STORIES.some((s) => s.path === path)).toBe(true);
      expect(existsSync(new URL(`../src/features/stories/${lang}/${path.slice(3)}.html`, import.meta.url))).toBe(true);
    }
  }
});

test("cards follow the page's language", () => {
  const assaults = STORIES.find((s) => s.path === "/s/assaults-on-asian-new-yorkers");
  const other = STORIES.find((s) => s.path !== "/s/assaults-on-asian-new-yorkers");
  if (!assaults || !other) throw new Error("stories.json changed");
  expect(storyIn(assaults, "en")).toMatchObject({ title: assaults.title, translated: true, markEnglish: false });
  expect(storyIn(assaults, "zh-hans")).toMatchObject({
    title: "亚裔纽约人遭受的严重伤害案翻了一倍",
    card: assaults.cover,
    translated: true,
  });
  expect(storyIn(assaults, "zh-hant").title).toBe("亞裔紐約人遭受的嚴重傷害案翻了一倍");
  expect(storyIn(assaults, "es")).toMatchObject({
    title: "Se duplicaron las agresiones graves contra neoyorquinos asiáticos",
    translated: true,
    markEnglish: false,
  });
  // A story missing from a language's table keeps its English card, marked as English.
  const fresh = { ...other, path: "/s/not-translated-yet" };
  expect(storyIn(fresh, "zh-hans")).toMatchObject({ title: other.title, translated: false, markEnglish: true });
});

test("every story is translated into Spanish and Chinese", () => {
  for (const lang of ["es", "zh-hans", "zh-hant"] as const)
    for (const s of STORIES) expect(TRANSLATED_CARDS[lang]?.[s.path], `${lang} ${s.path}`).toBeDefined();
});

/** A translated page's own text, without its style, scripts' code or tags. */
const read = (lang: string, slug: string) =>
  Bun.file(new URL(`../src/features/stories/${lang}/${slug}.html`, import.meta.url)).text();

const HTML_LANG: Record<string, string> = { es: "es", "zh-hans": "zh-Hans", "zh-hant": "zh-Hant" };

test("translated pages name their language and address, and link within it", async () => {
  for (const lang of ["es", "zh-hans", "zh-hant"])
    for (const s of STORIES) {
      const slug = s.path.slice(3);
      const html = await read(lang, slug);
      expect(html).toContain(`<html lang="${HTML_LANG[lang]}"`);
      expect(html).toContain(`<link rel="canonical" href="__ORIGIN__/${lang}/s/${slug}">`);
      // Chinese stays out of search until the language is indexed; Spanish is indexed.
      expect(html.includes('<meta name="robots" content="noindex">')).toBe(lang !== "es");
      // Site links keep the page's language: a bare /path is only a story asset, the icon or /go.
      for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g))
        expect(href, `${lang}/${slug} ${href}`).toMatch(new RegExp(`^/(${lang}/|s/[a-z0-9-]+/|favicon|icon|go\\?)`));
    }
});
