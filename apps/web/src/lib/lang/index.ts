// The phrasebook for each language the search reads (lib/lang/phrasebook). English is the reader's
// own language and has none. Keyed by Locale, so a new language fails the type check until it has
// a phrasebook, or null to read its searches as typed.
import type { Locale } from "../i18n";
import { es } from "./es";
import { readIn, writeBack, type Phrasebook } from "./phrasebook";

const BOOKS: Record<Locale, Phrasebook | null> = { en: null, es };

/** A search in the reader's words: as typed in English, read through the phrasebook otherwise. */
export const readerWords = (text: string, lang: Locale): string => {
  const book = BOOKS[lang];
  return book ? readIn(text, book) : text;
};

/** A search in the reader's words, written back in the page's language for a note to offer. */
export const inLanguage = (text: string, lang: Locale): string => {
  const book = BOOKS[lang];
  return book ? writeBack(text, book) : text;
};
