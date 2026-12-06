// The listed studies' titles and lines in the page's language. cards.ts stays plain data, because the
// card image worker imports it; the app shows these words instead.
import { m } from "../../paraglide/messages.js";
import type { StudyCard } from "./cards";
import type { Locale } from "../../paraglide/runtime.js";

/** Every listed card has an entry; the test holds this to STUDY_CARDS. */
type Words = typeof m.side_card_stab_title;
export const CARD_WORDS: Record<string, { title: Words; line: Words }> = {
  "you-might-be-rent-stabilized": { title: m.side_card_stab_title, line: m.side_card_stab_line },
  "the-building-not-the-block": { title: m.side_card_bldg_title, line: m.side_card_bldg_line },
};

export const cardTitle = (c: StudyCard, locale?: Locale) =>
  CARD_WORDS[c.slug]?.title({}, locale ? { locale } : {}) ?? c.title;
export const cardLine = (c: StudyCard) => CARD_WORDS[c.slug]?.line() ?? c.line;
