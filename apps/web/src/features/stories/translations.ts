// The stories' cards in the languages a story has been translated into (its page is
// stories/<lang>/<slug>.html, served at /<lang>/s/<slug>). A story without one keeps its English
// card, marked as English, and its address sends readers to the English page.
import type { Locale } from "../../lib/i18n";
import type { StoryCard } from "./list";

/** What a card says, in the story's own translation. */
export interface StoryWords {
  title: string;
  dek: string;
  coverAlt: string;
}

const ZH_HANS: Record<string, StoryWords> = {
  "/s/assaults-on-asian-new-yorkers": {
    title: "亚裔纽约人遭受的严重伤害案翻了一倍",
    dek: "按人口计算的亚裔纽约人重罪伤害案，2015年至2024年，数据来自纽约市警察局报案记录。",
    coverAlt: "戴口罩的悼念游行者举着写有“我们也是美国人”的标语牌",
  },
};

const ZH_HANT: Record<string, StoryWords> = {
  "/s/assaults-on-asian-new-yorkers": {
    title: "亞裔紐約人遭受的嚴重傷害案翻了一倍",
    dek: "按人口計算的亞裔紐約人重罪傷害案，2015年至2024年，數據來自紐約市警察局報案記錄。",
    coverAlt: "戴口罩的悼念遊行者舉著寫有“我們也是美國人”的標語牌",
  },
};

/** Translated cards by language; English is stories.json itself. */
export const TRANSLATED_CARDS: Partial<Record<Locale, Record<string, StoryWords>>> = {
  "zh-hans": ZH_HANS,
  "zh-hant": ZH_HANT,
};

/**
 * A card as a page in this language shows it: whether its words (and its page) are in that
 * language, and whether to mark it as English, which a language with some translated stories does
 * (one with none says so once, above the list).
 */
export function storyIn(st: StoryCard, l: Locale): StoryCard & { translated: boolean; markEnglish: boolean } {
  const table = TRANSLATED_CARDS[l];
  const w = table?.[st.path];
  // The share image carries the English headline; a translated card shows the cover picture instead.
  if (w) return { ...st, ...w, card: st.cover, translated: true, markEnglish: false };
  return { ...st, translated: l === "en", markEnglish: table !== undefined };
}
