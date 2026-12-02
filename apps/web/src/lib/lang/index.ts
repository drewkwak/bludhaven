// The phrasebook for each language the search reads (lib/lang/phrasebook). English is the reader's
// own language and has none. Keyed by Locale, so a new language fails the type check until it has
// a phrasebook, or null to read its searches as typed. Each phrasebook is its own chunk, so an
// English page never downloads one and a Spanish page loads it after the first view.
import type { Locale } from "../i18n";
import { readIn, writeBack, type Phrasebook } from "./phrasebook";

const BOOKS: Record<Locale, (() => Promise<Phrasebook>) | null> = {
  en: null,
  es: () => import("./es").then((x) => x.es),
};
const loaded = new Map<Locale, Phrasebook>();

/** Load the page language's phrasebook (nothing for English). Later calls are free. */
export async function phrasebookFor(lang: Locale): Promise<Phrasebook | null> {
  const have = loaded.get(lang);
  if (have) return have;
  const load = BOOKS[lang];
  if (!load) return null;
  const book = await load();
  loaded.set(lang, book);
  return book;
}

/** A search in the reader's words: as typed in English, read through the phrasebook otherwise. */
export async function readerWords(text: string, lang: Locale): Promise<string> {
  const book = await phrasebookFor(lang);
  return book ? readIn(text, book) : text;
}

/**
 * A search in the reader's words, written back in the page's language for a note to offer. A note
 * follows a search, which loaded the phrasebook; before that the reader's words stand.
 */
export const inLanguage = (text: string, lang: Locale): string => {
  const book = loaded.get(lang);
  return book ? writeBack(text, book) : text;
};
