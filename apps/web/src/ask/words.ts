// The fixed lines Ask says (refusals, limits, fallbacks and its own progress steps), in the asking
// page's language. The browser names that language in the x-page-lang header; anything else reads
// English. Model-written text is not here: it passes the guard as written.
//
// A table per language, typed by Locale, so a new language fails the type check until it has one.
// Server code only: the browser bundle never loads it.
import type { Refusal } from "@bludhaven/schema";
import { locales, type Locale } from "../paraglide/runtime.js";

export interface AskWords {
  refusal: Record<Refusal, string>;
  /** The datasets a fallback lists follow these words; with none to list, `noList` replaces them. */
  listTails: readonly string[];
  noList: string;
  off: string;
  poolEmpty: string;
  limit: { month: string; day: string; ip: string; session: string };
  /** After a limit: what still works without Ask, then the matching datasets. */
  limitTail: (why: string) => string;
  noMatch: string;
  deepNone: string;
  deepDown: string;
  down: string;
  /** The stream broke before an answer. */
  unavailable: string;
  steps: {
    reading: string;
    checkingFits: string;
    fitCached: string;
    sorting: string;
    lookingUp: string;
    planning: string;
    readingPlace: string;
    searchCatalog: (words: string) => string;
    searchCatalogAll: string;
    readingDataset: (name: string) => string;
    lookingUpPlace: (words: string) => string;
    lookingUpThePlace: string;
    writingUp: string;
    fillingForm: string;
  };
}

const EN: AskWords = {
  refusal: {
    no_data: "None of our datasets covers that yet.",
    private_person: "Ask covers places, not people, so it can't answer questions about a specific person.",
    advice: "Ask shows public data, not predictions or advice. These datasets may help.",
    outside_nyc: "Ask only covers New York City.",
    not_data: "Ask answers questions about New York City's public data.",
  },
  listTails: [
    "Here are the datasets that match your words.",
    "Here are the datasets that match your words",
    "Matching datasets:",
  ],
  noList: 'Type a neighborhood, like "Astoria", or two to compare, like "Astoria vs Harlem".',
  off: "Ask isn't set up on this server. Try a neighborhood, a dataset or a year.",
  poolEmpty: "The shared question pool is empty, so here are the datasets that match your words.",
  limit: {
    month: "Ask is out of this month's budget until the 1st",
    day: "Today's share of the pool is used up; the rest is for later this month",
    ip: "Your network hit today's limit. It resets tomorrow",
    session: "You've hit today's limit for written answers. It resets tomorrow",
  },
  limitTail: (why) =>
    `${why}. Rent, safety, building and neighborhood questions still answer, and the map and search still work. Matching datasets:`,
  noMatch: "I couldn't match that to our data. These datasets come closest.",
  deepNone: "The analysis couldn't be put together from our data. These datasets come closest.",
  deepDown: "Deep analysis is unavailable right now.",
  down: "Ask is unavailable right now. These datasets match your words.",
  unavailable: "Ask is unavailable right now",
  steps: {
    reading: "Reading the question",
    checkingFits: "Ask is checking the answers it already has",
    fitCached: "A built-in answer fits the question",
    sorting: "Ask is sorting out what the question needs",
    lookingUp: "Ask is looking it up",
    planning: "Ask is planning the views",
    readingPlace: "Ask is reading what our data holds about the place",
    searchCatalog: (words) => `Ask is searching the catalog for "${words}"`,
    searchCatalogAll: "Ask is searching the catalog",
    readingDataset: (name) => `Ask is reading the details of ${name}`,
    lookingUpPlace: (words) => `Ask is looking up "${words}"`,
    lookingUpThePlace: "Ask is looking up the place",
    writingUp: "Ask is writing up the views it planned",
    fillingForm: "Ask is filling in the answer form, and our checks are reading it",
  },
};

const ES: AskWords = {
  refusal: {
    no_data: "Ninguno de nuestros conjuntos de datos cubre eso todavía.",
    private_person: "Ask trata de lugares, no de personas, así que no responde preguntas sobre alguien en particular.",
    advice: "Ask muestra datos públicos, no predicciones ni consejos. Estos datos pueden servirte.",
    outside_nyc: "Ask solo cubre la ciudad de Nueva York.",
    not_data: "Ask responde preguntas sobre los datos públicos de la ciudad de Nueva York.",
  },
  listTails: ["Estos son los datos que coinciden con lo que escribiste.", "Datos que coinciden:"],
  noList: "Escribe un barrio, como “Astoria”, o dos para compararlos, como “Astoria vs Harlem”.",
  off: "Ask no está activado en este servidor. Prueba con un barrio, un conjunto de datos o un año.",
  poolEmpty: "Se acabaron las preguntas compartidas, así que estos son los datos que coinciden con lo que escribiste.",
  limit: {
    month: "Ask agotó el presupuesto de este mes hasta el día 1",
    day: "Se acabó la parte de hoy; el resto queda para más adelante este mes",
    ip: "Tu red llegó al límite de hoy. Se reinicia mañana",
    session: "Llegaste al límite de hoy de respuestas escritas. Se reinicia mañana",
  },
  limitTail: (why) =>
    `${why}. Las preguntas sobre renta, seguridad, edificios y barrios siguen respondiéndose, y el mapa y la búsqueda siguen funcionando. Datos que coinciden:`,
  noMatch: "No encontré eso en nuestros datos. Estos son los que más se acercan.",
  deepNone: "No se pudo armar el análisis con nuestros datos. Estos son los que más se acercan.",
  deepDown: "El análisis a fondo no está disponible en este momento.",
  down: "Ask no está disponible en este momento. Estos datos coinciden con lo que escribiste.",
  unavailable: "Ask no está disponible en este momento",
  steps: {
    reading: "Leyendo la pregunta",
    checkingFits: "Ask está revisando las respuestas que ya tiene",
    fitCached: "Una respuesta incorporada sirve para la pregunta",
    sorting: "Ask está viendo qué necesita la pregunta",
    lookingUp: "Ask lo está buscando",
    planning: "Ask está planeando las vistas",
    readingPlace: "Ask está leyendo lo que nuestros datos tienen sobre el lugar",
    searchCatalog: (words) => `Ask está buscando “${words}” en el catálogo`,
    searchCatalogAll: "Ask está buscando en el catálogo",
    readingDataset: (name) => `Ask está leyendo los detalles de ${name}`,
    lookingUpPlace: (words) => `Ask está buscando “${words}”`,
    lookingUpThePlace: "Ask está buscando el lugar",
    writingUp: "Ask está redactando las vistas que planeó",
    fillingForm: "Ask está llenando el formulario de respuesta, y nuestras revisiones lo están leyendo",
  },
};

const WORDS: Record<Locale, AskWords> = { en: EN, es: ES };

/** The asking page's language, from the header the browser sends; English when absent or unknown. */
export function askLocale(req: Request): Locale {
  const l = req.headers.get("x-page-lang");
  return (locales as readonly string[]).includes(l ?? "") ? (l as Locale) : "en";
}

export const askWords = (l: Locale): AskWords => WORDS[l];

/** Every language's list tails, so a message in any of them can drop its promise of a list. */
export const LIST_TAILS = Object.values(WORDS).flatMap((w) => w.listTails);
