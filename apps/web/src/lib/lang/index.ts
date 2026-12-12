// The phrasebook for each language the search reads (lib/lang/phrasebook). English is the reader's
// own language and has none. Keyed by Locale, so a new language fails the type check until it has
// a phrasebook, or null to read its searches as typed. Each phrasebook is its own chunk, so an
// English page never downloads one and a Spanish page loads it after the first view.
import type { Locale } from "../i18n";
import { readIn, writeBack, type Phrasebook } from "./phrasebook";

const BOOKS: Record<Locale, (() => Promise<Phrasebook>) | null> = {
  en: null,
  es: () => import("./es").then((x) => x.es),
  "zh-hans": () => import("./zh-hans").then((x) => x.zhHans),
  "zh-hant": () => import("./zh-hans").then((x) => x.zhHant),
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

/**
 * Words only Spanish uses, among those people type in a search: two of them, or a Spanish mark (¿, ¡,
 * an accent, ñ), say the search is Spanish whatever page it was typed on. English place names that
 * share one ("El Barrio", "La Guardia") have only that one.
 */
const SPANISH_WORDS =
  /^(de|del|el|la|los|las|en|es|para|con|hay|que|como|cuanto|cuantos|cuantas|donde|quien|cual|mas|cerca|tal|barrio|barrios|alquiler|renta|ayuda|gratis|seguro|segura|ratas|ruido|desalojos?|quejas?|edificios?|escuelas?|refugios?|tiroteos?|delitos?|crimen|despensas?|comida|abogados?|inmigrantes|beneficios|calefaccion|duenos?|caseros?|peores|mejor|barato|barata|zonas?|inundacion|metro|parada|asma|odio|violaciones|estabilizado|cupones|solicito|grado)$/;
/** Whether a search is written in Spanish. */
export function looksSpanish(text: string): boolean {
  if (/[¿¡ñÑáéíóúÁÉÍÓÚ]/.test(text)) return true;
  const ws = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z]+/g) ?? [];
  return ws.filter((w) => SPANISH_WORDS.test(w)).length >= 2;
}

/** Any Chinese character says a search is Chinese, on whatever page it was typed. */
const HAN = /\p{Script=Han}/u;
/** The language a search is read in: Chinese anywhere, Spanish on an English page, else the page's. */
function languageOf(text: string, lang: Locale): Locale {
  if (HAN.test(text)) return lang.startsWith("zh") ? lang : "zh-hans";
  return lang === "en" && looksSpanish(text) ? "es" : lang;
}

/**
 * A search in the reader's words: as typed in English, read through the phrasebook otherwise. A
 * Spanish search typed on an English page is read as Spanish too, and a Chinese one as Chinese on
 * any page: the page's language is the visitor's setting, not the language of every question.
 */
export async function readerWords(text: string, lang: Locale): Promise<string> {
  const book = await phrasebookFor(languageOf(text, lang));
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
