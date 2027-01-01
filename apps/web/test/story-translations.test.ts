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
  expect(storyIn(other, "zh-hans")).toMatchObject({ title: other.title, translated: false, markEnglish: true });
  expect(storyIn(other, "es")).toMatchObject({ translated: false, markEnglish: false });
});
