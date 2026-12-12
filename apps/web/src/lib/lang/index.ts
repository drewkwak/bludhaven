// The phrasebook for each language the search reads (ADR 0038). English is the reader's own
// language and has none. Keyed by Locale, so a new language fails the type check until it has a
// phrasebook, or null to read its searches as typed. Each phrasebook is its own chunk, so an
// English page never downloads one and a Spanish page loads it after the first view.
import type { Locale } from "../i18n";
import { stripDiacritics } from "../text";

/** One rule: a pattern over the normalized search padded with spaces, and the reader's words for it. */
export type Rule = readonly [RegExp, string];

export interface Phrasebook {
  /** Place names written in this language, read as typed so no word rule takes them apart. */
  names?: readonly string[];
  /** Applied in order, each over the whole search: longer phrases first. */
  rules: readonly Rule[];
  /** The reader's phrases written back in this language, longest first, for offered notes. */
  back: readonly (readonly [string, string])[];
}

/** Lower case, no accents, no ¿ ¡ or other marks but those an address or a ZIP keeps. */
export function normalize(text: string): string {
  return stripDiacritics(text)
    .toLowerCase()
    .replace(/[¿¡?!,;:"“”«»()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The search in the reader's words, reading each comma-separated clause on its own. */
export function readIn(text: string, book: Phrasebook): string {
  return text
    .split(/\s*,\s+/)
    .map((part) => readClause(part, book))
    .filter(Boolean)
    .join(", ");
}

function readClause(text: string, book: Phrasebook): string {
  let s = ` ${normalize(text)} `;
  const kept: string[] = [];
  for (const name of [...(book.names ?? [])].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(` ${name} `, "g");
    for (let i = 0; i < 2; i++) s = s.replace(re, () => ` \uE000${kept.push(name) - 1}\uE000 `);
  }
  for (const [re, to] of book.rules) {
    for (let i = 0; i < 2; i++)
      s = s.replace(re, (...g) => ` ${to.replace(/\$(\d)/g, (_, n) => (g[Number(n)] as string | undefined) ?? "")} `);
  }
  return s.replace(/\uE000(\d+)\uE000/g, (_, i) => kept[Number(i)]!).replace(/\s+/g, " ").trim();
}

/** A search in the reader's words, written back in the language for a note to offer. */
export function writeBack(text: string, book: Phrasebook): string {
  let s = ` ${text} `;
  for (const [en, native] of book.back) {
    const re = new RegExp(` ${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} `, "gi");
    for (let i = 0; i < 2; i++) s = s.replace(re, ` ${native} `);
  }
  return s.trim();
}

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

const SPANISH_WORDS =
  /^(de|del|el|la|los|las|en|es|para|con|hay|que|como|cuanto|cuantos|cuantas|donde|quien|cual|mas|cerca|tal|barrio|barrios|alquiler|renta|ayuda|gratis|seguro|segura|ratas|ruido|desalojos?|quejas?|edificios?|escuelas?|refugios?|tiroteos?|delitos?|crimen|despensas?|comida|abogados?|inmigrantes|beneficios|calefaccion|duenos?|caseros?|peores|mejor|barato|barata|zonas?|inundacion|metro|parada|asma|odio|violaciones|estabilizado|cupones|solicito|grado)$/;
/** Whether a search is written in Spanish. */
export function looksSpanish(text: string): boolean {
  if (/[¿¡ñÑáéíóúÁÉÍÓÚ]/.test(text)) return true;
  const ws = stripDiacritics(text.toLowerCase()).match(/[a-z]+/g) ?? [];
  return ws.filter((w) => SPANISH_WORDS.test(w)).length >= 2;
}

/** A search in the reader's words: as typed in English, read through the phrasebook otherwise. */
export async function readerWords(text: string, lang: Locale): Promise<string> {
  const book = await phrasebookFor(lang === "en" && looksSpanish(text) ? "es" : lang);
  return book ? readIn(text, book) : text;
}

/** A search in the reader's words, written back in the page's language for a note to offer. */
export const inLanguage = (text: string, lang: Locale): string => {
  const book = loaded.get(lang);
  return book ? writeBack(text, book) : text;
};
