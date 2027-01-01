// The fixed lines Ask says (refusals, limits, fallbacks and its own progress steps), in the asking
// page's language. The browser names that language in the x-page-lang header; anything else reads
// English. Model-written text is not here: it passes the guard as written.
//
// A table per language, typed by Locale, so a new language fails the type check until it has one.
// Server code only: the browser bundle never loads it.
import type { Refusal } from "@bludhaven/schema";
import { locales, type Locale } from "../paraglide/runtime.js";
import { titleOf } from "@bludhaven/catalog";
import { catName } from "../lib/catNames";
import { measureWords, unitWord } from "../lib/measureWords";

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
  /** What the models and our checks did, as the "How we got this" steps. Dataset names stay as passed. */
  trace: {
    oneUnit: string;
    followUp: string;
    nonLatin: string;
    joinNamed: (n: number) => string;
    firstFailed: string;
    readAs: (kind: string, p: string) => string;
    kinds: Record<"data" | "private_person" | "advice" | "outside_nyc" | "not_data", string>;
    finding: (p: string) => string;
    inNyc: (place: string) => string;
    relates: (p: string) => string;
    notSure: string;
    guessLow: (name: string, p: string) => string;
    chose: (name: string, p: string) => string;
    placeOurs: (place: string) => string;
    sideBySide: (places: string) => string;
    ranked: (top: boolean, p: string) => string;
    nycha: (rel: string, p: string) => string;
    nychaWords: (rel: string) => string;
    kind: (label: string, p: string) => string;
    fit: (p: string) => string;
    fitPlain: string;
    noFit: string;
    searched: (words: string) => string;
    searchedAll: string;
    read: (name: string) => string;
    lookedUp: (phrase: string) => string;
    lookedUpPlace: string;
    yearly: string;
    ran: (recipe: string, measure: string) => string;
    sentBackAnalysis: (why: string) => string;
    cantAnswer: string;
    sentBack: (why: string) => string;
    sentBackFix: string;
    yearOutside: (year: number, name: string) => string;
    filled: (name: string, join: string | undefined, place: string | undefined) => string;
    planned: (n: number, ok: number) => string;
    deepSearched: (words: string) => string;
    deepSearchedAll: string;
    deepRead: (name: string) => string;
    deepLookedUp: (phrase: string) => string;
    deepLookedUpPlace: string;
    aDataset: string;
    aSecondDataset: string;
  };
  /** The words compile writes around a view: headline templates (with slots), notes and follow-ups. */
  compile: CompileWords;
}

export type Level = "tract" | "nta" | "zip";
type Lens = "amount" | "change";

export interface CompileWords {
  /** A count with its kind ("noise complaints"), from the unit and the category's published label. */
  /** `label` is the category's name as it may sit in a sentence (none when it holds a number); `raw` as published. */
  count: (noun: string, label: string | undefined, raw: string | undefined) => string;
  rent: { change: string; amount: string; joinAmount: string; joinChange: string };
  /** Rent and a second dataset that picks the areas: where rent rose most, the highest rent, and so on. */
  joinRent: (cmp: "top" | "bottom", change: boolean) => string;
  joinCount: (cmp: "top" | "bottom" | "any" | "none", what: string) => string;
  /** "{value} … in {place}, {period}." */
  value: (measure: string, rent: Lens | undefined) => string;
  rank: (top: boolean, measure: string, rent: Lens | undefined) => string;
  vs: (measure: string, jMeasure: string, level: Level) => string;
  join: (measure: string, rent: boolean, level: Level, phrase: string) => string;
  sideBySide: (measure: string) => string;
  nychaOnly: string;
  nycha: (measure: string, rel: "around" | "inside" | "outside" | "compare") => string;
  notes: {
    typicalTract: string;
    dollars: string;
    countedPer: (level: string | undefined) => string;
    since: (year: number) => string;
    boundaries: string;
    joinedBy: (level: Level) => string;
    zipsAround: (place: string) => string;
    fifth: (top: boolean, level: Level, jMeasure: string) => string;
    spearman: string;
    byTract: string;
    compared: (names: string[], nta: boolean) => string;
    explained: string;
  };
  /** Follow-ups a view can't open by itself; English also keeps the ones the browser replaces. */
  followups: {
    lineUp: (measure: string, jMeasure: string) => string;
    highest: ((where: string) => string) | undefined;
    rentSince: ((where: string) => string) | undefined;
    only: ((kind: string, where: string) => string) | undefined;
    everything: (place: string) => string;
    /** A dataset to open on the map; the name in parentheses is the layer's name in this language. */
    show: (id: string, noun: string, name: string) => string;
  };
  theCity: string;
  analysis: string;
  view: string;
}

const cap = (x: string) => `${x[0]!.toUpperCase()}${x.slice(1)}`;
/** "y" before a word that starts with an i sound is "e": "quejas e infracciones". */
const y = (next: string) => (/^h?[iíIÍ](?![aeiouáéó])/.test(next) ? "e" : "y");
const LEVEL_ES: Record<Level, { one: string; many: string }> = {
  tract: { one: "sector censal", many: "sectores censales" },
  nta: { one: "barrio", many: "barrios" },
  zip: { one: "código postal", many: "códigos postales" },
};
const NYCHA_ES: Record<string, string> = {
  only: "solo los residenciales",
  around: "cerca",
  inside: "dentro",
  outside: "lejos",
  compare: "cerca frente a lejos",
};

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
  trace: {
    oneUnit: "It asks about one apartment, and no public data is per apartment",
    followUp: "A follow-up, so Ask edits the current view",
    nonLatin: "Not in English letters, so Ask reads it more closely",
    joinNamed: (n) => `It names ${n} datasets and relates them, so Ask fills in the join`,
    firstFailed: "The first reading failed, so Ask reads it more closely",
    readAs: (kind) => `Ask read it as ${kind}`,
    kinds: {
      data: "a data question",
      private_person: "about a private person",
      advice: "a request for advice or a prediction",
      outside_nyc: "about somewhere outside NYC",
      not_data: "not a data question",
    },
    finding: () => `It asks for a finding, so Ask works it out from the data`,
    inNyc: (place) => `${place} is in NYC, so Ask reads it more closely`,
    relates: () => `It relates two datasets, so Ask fills in the join`,
    notSure: "Not sure enough, so Ask reads it more closely",
    guessLow: (name) => `Its best dataset guess, ${name}, was a weak match, so Ask reads it more closely`,
    chose: (name) => `It chose ${name}`,
    placeOurs: (place) => `The place, ${place}, came from our own list of NYC places`,
    sideBySide: (places) => `It compares ${places} side by side`,
    ranked: (top) => `Ranked ${top ? "highest" : "lowest"} first`,
    nycha: (rel) => `NYCHA: ${rel}`,
    nychaWords: (rel) => `NYCHA: ${rel}, from the question's own words`,
    kind: (label) => `Kind: ${label}`,
    fit: () => "A built-in answer fits the question",
    fitPlain: "A built-in answer fits the question",
    noFit: "None of the built-in answers fits, so Ask works it out",
    searched: (words) => `Ask searched the catalog for "${words}"`,
    searchedAll: "Ask searched the catalog",
    read: (name) => `It read the details of ${name}`,
    lookedUp: (phrase) => `It looked up the place "${phrase}"`,
    lookedUpPlace: "It looked up the place",
    yearly: "It asks which year, so our checks turned the ranking of places into the same count year by year",
    ran: (recipe, measure) => `It ran the ${recipe} analysis on ${measure}, and our code computed every number`,
    sentBackAnalysis: (why) => `Our checks sent the analysis back: ${why}`,
    cantAnswer: "It said our data can't answer this",
    sentBack: (why) => `Our checks sent its first answer back: ${why}`,
    sentBackFix: "Our checks sent its first answer back to be fixed",
    yearOutside: (year, name) => `The question names ${year}, which ${name} doesn't cover`,
    filled: (name, join, place) =>
      `It filled in the answer form with ${name}${join ? `, joined to ${join}` : ""}${place ? `, ${place}` : ""}, and our checks accepted it`,
    planned: (n, ok) => `Ask planned ${n} views; our checks accepted ${ok}`,
    deepSearched: (words) => `Searched the catalog for "${words}"`,
    deepSearchedAll: "Searched the catalog",
    deepRead: (name) => `Read the details of ${name}`,
    deepLookedUp: (phrase) => `Looked up the place "${phrase}"`,
    deepLookedUpPlace: "Looked up the place",
    aDataset: "a dataset",
    aSecondDataset: "a second dataset",
  },
  compile: {
    count: (noun, label) => `${label ? `${label} ` : ""}${noun}`,
    rent: {
      change: "change in typical rent",
      amount: "typical tract median rent",
      joinAmount: "median rent",
      joinChange: "rent change",
    },
    joinRent: (cmp, change) =>
      cmp === "top"
        ? change
          ? "where rent rose the most"
          : "with the highest rent"
        : change
          ? "where rent rose the least"
          : "with the lowest rent",
    joinCount: (cmp, what) =>
      cmp === "top"
        ? `with the most ${what}`
        : cmp === "bottom"
          ? `with the fewest ${what}`
          : cmp === "any"
            ? `with any ${what}`
            : `with no ${what}`,
    value: (measure) => `{value} ${measure} in {place}, {period}.`,
    rank: (top, measure) =>
      `${top ? "Most" : "Least"} ${measure} in {place}: {${top ? "top" : "bottom"}}, at {${top ? "top" : "bottom"}Value} ({period}).`,
    vs: (measure, jMeasure, level) =>
      `${cap(measure)} and ${jMeasure} by ${level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "tract"} in {place}: {corr} rank correlation.`,
    join: (measure, rent, level, phrase) => {
      const unit = level === "nta" ? "neighborhoods" : level === "zip" ? "ZIP codes" : "tracts";
      const lead = rent
        ? `{inValue} ${measure}`
        : `{inValue} ${measure} per ${unit.replace(/s$/, "").replace("ZIP code", "ZIP")}`;
      return `${lead} in ${unit} ${phrase}, vs {outValue} elsewhere in {place} ({period}).`;
    },
    sideBySide: (measure) => `${cap(measure)}, side by side ({period}).`,
    nychaOnly: "NYCHA developments in {place}.",
    nycha: (measure, rel) =>
      `{value} ${measure} in tracts ${rel === "compare" ? "near and away from" : rel} NYCHA developments, {period}.`,
    notes: {
      typicalTract: "Typical tract: the median of tract medians",
      dollars: "In 2025 dollars",
      countedPer: (level) =>
        `Counted per ${level === "tract" ? "census tract" : level === "nta" ? "neighborhood" : "ZIP code"}, latest full year unless one is named`,
      since: (year) => `Since ${year}, as the question names no start year`,
      boundaries: "2020 neighborhood boundaries",
      joinedBy: (level) => {
        const u = level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "census tract";
        return `Joined by ${u}: "near" means in the same ${u.replace("census ", "")}`;
      },
      zipsAround: (place) => `ZIP codes around ${place}`,
      fifth: (top, level, jMeasure) =>
        `${top ? "Most" : "Fewest"} means the ${top ? "top" : "bottom"} fifth of ${level === "nta" ? "neighborhoods" : "tracts"} by ${jMeasure}`,
      spearman: "Rank correlation (Spearman) over areas with both values; it shows a link, not a cause",
      byTract: "Answered by tract, not building by building",
      compared: (names, nta) => `${names.join(" vs ")}${nta ? ", by 2020 neighborhood" : ""}`,
      explained: "Explained only from the facts below, all from data published here",
    },
    followups: {
      lineUp: (measure, jMeasure) => `How do ${measure} and ${jMeasure} line up by tract?`,
      highest: (where) => `Where in ${where} is it highest?`,
      rentSince: (where) => `How has rent changed in ${where} since 2010?`,
      only: (kind, where) => `Only ${kind} in ${where}`,
      everything: (place) => `Everything about ${place}`,
      show: (_id, noun, name) => `Show ${noun} on the map (${name})`,
    },
    theCity: "the city",
    analysis: "Analysis",
    view: "View",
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
    fillingForm: "Ask está llenando el formulario de respuesta, y nuestras verificaciones lo están leyendo",
  },
  trace: {
    oneUnit: "Pregunta por un solo apartamento, y no hay datos públicos por apartamento",
    followUp: "Es una pregunta de seguimiento, así que Ask cambia la vista actual",
    nonLatin: "No está escrita con letras latinas, así que Ask la lee con más cuidado",
    joinNamed: (n) => `Menciona ${n} conjuntos de datos y los relaciona, así que Ask los combina`,
    firstFailed: "La primera lectura falló, así que Ask la lee con más cuidado",
    readAs: (kind) => `Ask la leyó como ${kind}`,
    kinds: {
      data: "una pregunta de datos",
      private_person: "una pregunta sobre una persona en particular",
      advice: "una solicitud de consejo o de pronóstico",
      outside_nyc: "una pregunta sobre un lugar fuera de NYC",
      not_data: "algo que no es una pregunta de datos",
    },
    finding: () => `Pide una conclusión, así que Ask la saca de los datos`,
    inNyc: (place) => `${place} está en NYC, así que Ask lee la pregunta con más cuidado`,
    relates: () => `Relaciona dos conjuntos de datos, así que Ask los combina`,
    notSure: "Sin suficiente certeza, así que Ask lee la pregunta con más cuidado",
    guessLow: (name) =>
      `El conjunto de datos más probable, ${name}, coincidía poco, así que Ask lee la pregunta con más cuidado`,
    chose: (name) => `Eligió ${name}`,
    placeOurs: (place) => `El lugar, ${place}, salió de nuestra propia lista de lugares de NYC`,
    sideBySide: (places) => `Compara ${places} lado a lado`,
    ranked: (top) => `Ordenado de ${top ? "mayor a menor" : "menor a mayor"}`,
    nycha: (rel) => `NYCHA: ${NYCHA_ES[rel] ?? rel}`,
    nychaWords: (rel) => `NYCHA: ${NYCHA_ES[rel] ?? rel}, según las palabras de la pregunta`,
    kind: (label) => `Tipo: ${catName(label, "es")}`,
    fit: () => "Una respuesta incorporada sirve para la pregunta",
    fitPlain: "Una respuesta incorporada sirve para la pregunta",
    noFit: "Ninguna respuesta incorporada sirve, así que Ask la resuelve",
    searched: (words) => `Ask buscó “${words}” en el catálogo`,
    searchedAll: "Ask buscó en el catálogo",
    read: (name) => `Leyó los detalles de ${name}`,
    lookedUp: (phrase) => `Buscó el lugar “${phrase}”`,
    lookedUpPlace: "Buscó el lugar",
    yearly:
      "Pregunta en qué año, así que nuestras verificaciones convirtieron la clasificación de lugares en el mismo conteo, año por año",
    ran: () => "Hizo un análisis con nuestros datos, y nuestro código calculó cada número",
    sentBackAnalysis: () => "Nuestras verificaciones le devolvieron el análisis para que lo corrigiera",
    cantAnswer: "Dijo que nuestros datos no pueden responder esto",
    sentBack: () => "Nuestras verificaciones le devolvieron su primera respuesta para que la corrigiera",
    sentBackFix: "Nuestras verificaciones le devolvieron su primera respuesta para que la corrigiera",
    yearOutside: (year, name) => `La pregunta menciona ${year}, que ${name} no cubre`,
    filled: (name, join, place) =>
      `Llenó el formulario de respuesta con ${name}${join ? `, combinado con ${join}` : ""}${place ? `, ${place}` : ""}, y nuestras verificaciones lo aceptaron`,
    planned: (n, ok) => `Ask planeó ${n} ${n === 1 ? "vista" : "vistas"}; nuestras verificaciones aceptaron ${ok}`,
    deepSearched: (words) => `Buscó “${words}” en el catálogo`,
    deepSearchedAll: "Buscó en el catálogo",
    deepRead: (name) => `Leyó los detalles de ${name}`,
    deepLookedUp: (phrase) => `Buscó el lugar “${phrase}”`,
    deepLookedUpPlace: "Buscó el lugar",
    aDataset: "un conjunto de datos",
    aSecondDataset: "un segundo conjunto de datos",
  },
  compile: {
    count: (noun, label, raw) =>
      label && raw
        ? measureWords({ unit: noun.replace(/ /g, "_"), catLabel: raw }, "es")
        : unitWord(noun.replace(/ /g, "_"), "es"),
    rent: {
      change: "cambio en la renta típica",
      amount: "renta mediana del sector censal típico",
      joinAmount: "renta mediana",
      joinChange: "cambio de renta",
    },
    joinRent: (cmp, change) =>
      cmp === "top"
        ? change
          ? "donde más subió la renta"
          : "con la renta más alta"
        : change
          ? "donde menos subió la renta"
          : "con la renta más baja",
    joinCount: (cmp, what) =>
      cmp === "top"
        ? `con más ${what}`
        : cmp === "bottom"
          ? `con menos ${what}`
          : cmp === "any"
            ? `con ${what}`
            : `sin ${what}`,
    value: (measure, rent) =>
      rent ? `${cap(measure)} en {place}: {value} ({period}).` : `{value} ${measure} en {place}, {period}.`,
    rank: (top, measure, rent) => {
      const slots = top ? "{top}, con {topValue}" : "{bottom}, con {bottomValue}";
      const lead =
        rent === "change"
          ? top
            ? "Donde más subió la renta"
            : "Donde menos subió la renta"
          : rent
            ? top
              ? "Renta mediana más alta"
              : "Renta mediana más baja"
            : `${top ? "Más" : "Menos"} ${measure}`;
      return `${lead} en {place}: ${slots} ({period}).`;
    },
    vs: (measure, jMeasure, level) =>
      `${cap(measure)} ${y(jMeasure)} ${jMeasure} por ${LEVEL_ES[level].one} en {place}. Correlación de rangos: {corr}.`,
    join: (measure, rent, level, phrase) =>
      `${rent ? `{inValue} de ${measure}` : `{inValue} ${measure} por ${LEVEL_ES[level].one}`} en ${LEVEL_ES[level].many} ${phrase}, frente a {outValue} en el resto de {place} ({period}).`,
    sideBySide: (measure) => `${cap(measure)}: comparación ({period}).`,
    nychaOnly: "Residenciales de NYCHA en {place}.",
    nycha: (measure, rel) =>
      `{value} ${measure} en sectores censales ${rel === "compare" ? "cerca y lejos de" : rel === "around" ? "cerca de" : rel === "inside" ? "dentro de" : "lejos de"} los residenciales de NYCHA, {period}.`,
    notes: {
      typicalTract: "Sector censal típico: la mediana de las medianas de cada sector censal",
      dollars: "En dólares de 2025",
      countedPer: (level) =>
        `Contado por ${(level === "tract" || level === "nta" ? LEVEL_ES[level] : LEVEL_ES.zip).one}, en el último año completo, salvo que la pregunta indique otro`,
      since: (year) => `Desde ${year}, porque la pregunta no indica un año de inicio`,
      boundaries: "Límites de barrios de 2020",
      joinedBy: (level) =>
        `Combinados por ${LEVEL_ES[level].one}: “cerca” quiere decir en el mismo ${LEVEL_ES[level].one}`,
      zipsAround: (place) => `Códigos postales alrededor de ${place}`,
      fifth: (top, level, jMeasure) =>
        `“${top ? "Más" : "Menos"}” quiere decir el 20 % ${top ? "más alto" : "más bajo"} de los ${level === "nta" ? "barrios" : "sectores censales"} según ${jMeasure}`,
      spearman:
        "Correlación de rangos (Spearman) entre las zonas que tienen los dos valores; muestra una relación, no una causa",
      byTract: "Respondido por sector censal, no edificio por edificio",
      compared: (names, nta) => `${names.join(" vs ")}${nta ? ", según los barrios de 2020" : ""}`,
      explained: "Explicado solo con los datos de abajo, todos publicados aquí",
    },
    followups: {
      lineUp: (measure, jMeasure) => `¿Cómo se relacionan ${measure} ${y(jMeasure)} ${jMeasure} por sector censal?`,
      highest: undefined,
      rentSince: undefined,
      only: undefined,
      everything: (place) => `Todo sobre ${place}`,
      show: (id, noun, name) =>
        `Ver ${unitWord(noun.replace(/ /g, "_"), "es")} en el mapa (${titleOf(id, name, "es")})`,
    },
    theCity: "la ciudad",
    analysis: "Análisis",
    view: "Vista",
  },
};

const LEVEL_ZH: Record<Level, string> = { tract: "人口普查区", nta: "社区", zip: "邮编区" };
const LEVEL_ZH_HANT: Record<Level, string> = { tract: "人口普查區", nta: "社區", zip: "郵編區" };
const NYCHA_ZH: Record<string, string> = {
  only: "只看公共住房",
  around: "附近",
  inside: "内部",
  outside: "远离",
  compare: "附近与远离对比",
};
const NYCHA_ZH_HANT: Record<string, string> = {
  only: "只看公共住房",
  around: "附近",
  inside: "內部",
  outside: "遠離",
  compare: "附近與遠離對比",
};

const JOIN_RENT_ZH: Record<"top" | "bottom", string> = { top: "租金最高", bottom: "租金最低" };
const JOIN_RENT_ZH_HANT: Record<"top" | "bottom", string> = { top: "租金最高", bottom: "租金最低" };
const JOIN_RENT_CHANGE_ZH: Record<"top" | "bottom", string> = { top: "租金涨幅最大", bottom: "租金涨幅最小" };
const JOIN_RENT_CHANGE_ZH_HANT: Record<"top" | "bottom", string> = { top: "租金漲幅最大", bottom: "租金漲幅最小" };
const JOIN_COUNT_ZH: Record<"top" | "bottom" | "any" | "none", string> = {
  top: "{what}最多",
  bottom: "{what}最少",
  any: "有{what}",
  none: "没有{what}",
};
const JOIN_COUNT_ZH_HANT: Record<"top" | "bottom" | "any" | "none", string> = {
  top: "{what}最多",
  bottom: "{what}最少",
  any: "有{what}",
  none: "沒有{what}",
};
const RANK_RENT_ZH: Record<"change" | "amount", [string, string]> = {
  change: ["租金涨幅最大的地方", "租金涨幅最小的地方"],
  amount: ["租金中位数最高的地方", "租金中位数最低的地方"],
};
const RANK_RENT_ZH_HANT: Record<"change" | "amount", [string, string]> = {
  change: ["租金漲幅最大的地方", "租金漲幅最小的地方"],
  amount: ["租金中位數最高的地方", "租金中位數最低的地方"],
};
const NYCHA_REL_ZH: Record<"around" | "inside" | "outside" | "compare", string> = {
  compare: "NYCHA公共住房附近与远离的",
  around: "NYCHA公共住房附近的",
  inside: "NYCHA公共住房内的",
  outside: "远离NYCHA公共住房的",
};
const NYCHA_REL_ZH_HANT: Record<"around" | "inside" | "outside" | "compare", string> = {
  compare: "NYCHA公共住房附近與遠離的",
  around: "NYCHA公共住房附近的",
  inside: "NYCHA公共住房內的",
  outside: "遠離NYCHA公共住房的",
};
const ZH: AskWords = {
  refusal: {
    no_data: "我们的数据集暂时还没有涵盖这方面的内容。",
    private_person: "提问只涉及地点，不涉及个人，所以无法回答关于特定某人的问题。",
    advice: "提问只显示公开数据，不提供预测或建议。以下数据集或许有帮助。",
    outside_nyc: "提问只涵盖纽约市范围内的内容。",
    not_data: "提问回答的是关于纽约市公开数据的问题。",
  },
  listTails: ["以下是与您输入内容相符的数据集。", "相符的数据集："],
  noList: "请输入一个社区，例如“Astoria”，或输入两个进行比较，例如“Astoria vs Harlem”。",
  off: "此服务器未启用提问功能。请试试输入社区、数据集或年份。",
  poolEmpty: "共享提问额度已用完，以下是与您输入内容相符的数据集。",
  limit: {
    month: "提问本月的预算已用完，下月1日恢复",
    day: "今天的共享额度已用完，其余额度留给本月稍后使用",
    ip: "您的网络已达到今天的上限，明天重置",
    session: "您已达到今天书面回答的上限，明天重置",
  },
  limitTail: (why) => `${why}。租金、治安、大楼和社区的问题仍可回答，地图和搜索也照常可用。相符的数据集：`,
  noMatch: "在我们的数据中找不到相符的内容。以下数据集最接近。",
  deepNone: "无法用我们的数据完成这项分析。以下数据集最接近。",
  deepDown: "深入分析暂时无法使用。",
  down: "提问功能暂时无法使用。以下数据集与您输入的内容相符。",
  unavailable: "提问功能暂时无法使用",
  steps: {
    reading: "正在阅读问题",
    checkingFits: "正在查看已有的答案",
    fitCached: "有现成的答案符合这个问题",
    sorting: "正在分析这个问题需要什么",
    lookingUp: "正在查找",
    planning: "正在规划视图",
    readingPlace: "正在读取我们数据中关于这个地点的内容",
    searchCatalog: (words) => `正在目录中搜索“${words}”`,
    searchCatalogAll: "正在搜索目录",
    readingDataset: (name) => `正在读取${name}的详细资料`,
    lookingUpPlace: (words) => `正在查找“${words}”`,
    lookingUpThePlace: "正在查找这个地点",
    writingUp: "正在撰写规划好的视图",
    fillingForm: "正在填写答案表，我们的检查程序正在审阅",
  },
  trace: {
    oneUnit: "问的是单个公寓，而公开数据没有按公寓划分的",
    followUp: "这是追问，所以修改当前视图",
    nonLatin: "不是用英文字母写的，所以更仔细地阅读",
    joinNamed: (n) => `问题提到${n}个数据集并把它们联系起来，所以将它们合并`,
    firstFailed: "第一次解读失败，所以更仔细地阅读",
    readAs: (kind) => `解读为${kind}`,
    kinds: {
      data: "数据问题",
      private_person: "关于特定个人的问题",
      advice: "请求建议或预测",
      outside_nyc: "关于纽约市以外地方的问题",
      not_data: "不是数据问题",
    },
    finding: () => "问题要求得出结论，所以从数据中推算",
    inNyc: (place) => `${place}在纽约市，所以更仔细地阅读问题`,
    relates: () => "问题把两个数据集联系起来，所以将它们合并",
    notSure: "把握不够，所以更仔细地阅读问题",
    guessLow: (name) => `最可能的数据集${name}相符程度不高，所以更仔细地阅读问题`,
    chose: (name) => `选用了${name}`,
    placeOurs: (place) => `地点${place}来自我们自己的纽约市地点列表`,
    sideBySide: (places) => `并排比较${places.replace(/, /g, "、")}`,
    ranked: (top) => `按${top ? "从高到低" : "从低到高"}排列`,
    nycha: (rel) => `NYCHA：${NYCHA_ZH[rel] ?? rel}`,
    nychaWords: (rel) => `NYCHA：${NYCHA_ZH[rel] ?? rel}，依据问题中的字词`,
    kind: (label) => `类别：${catName(label, "zh-hans")}`,
    fit: () => "有现成的答案符合这个问题",
    fitPlain: "有现成的答案符合这个问题",
    noFit: "没有现成的答案符合，所以自行推算",
    searched: (words) => `在目录中搜索了“${words}”`,
    searchedAll: "搜索了目录",
    read: (name) => `读取了${name}的详细资料`,
    lookedUp: (phrase) => `查找了地点“${phrase}”`,
    lookedUpPlace: "查找了地点",
    yearly: "问题问的是哪一年，所以我们的检查程序把地点排名改为逐年的同一计数",
    ran: () => "用我们的数据做了分析，每个数字都由我们的程序计算",
    sentBackAnalysis: () => "我们的检查程序把分析退回修改",
    cantAnswer: "它表示我们的数据无法回答这个问题",
    sentBack: () => "我们的检查程序把第一次的答案退回修改",
    sentBackFix: "我们的检查程序把第一次的答案退回修改",
    yearOutside: (year, name) => `问题提到${year}年，但${name}没有涵盖这一年`,
    filled: (name, join, place) =>
      `用${name}${join ? `（与${join}合并）` : ""}${place ? `、${place}` : ""}填写了答案表，我们的检查程序已接受`,
    planned: (n, ok) => `规划了${n}个视图，我们的检查程序接受了${ok}个`,
    deepSearched: (words) => `在目录中搜索了“${words}”`,
    deepSearchedAll: "搜索了目录",
    deepRead: (name) => `读取了${name}的详细资料`,
    deepLookedUp: (phrase) => `查找了地点“${phrase}”`,
    deepLookedUpPlace: "查找了地点",
    aDataset: "一个数据集",
    aSecondDataset: "第二个数据集",
  },
  compile: {
    count: (noun, label, raw) =>
      label && raw
        ? measureWords({ unit: noun.replace(/ /g, "_"), catLabel: raw }, "zh-hans")
        : unitWord(noun.replace(/ /g, "_"), "zh-hans"),
    rent: {
      change: "典型租金变化",
      amount: "典型人口普查区租金中位数",
      joinAmount: "租金中位数",
      joinChange: "租金变化",
    },
    joinRent: (cmp, change) => (change ? JOIN_RENT_CHANGE_ZH : JOIN_RENT_ZH)[cmp],
    joinCount: (cmp, what) => JOIN_COUNT_ZH[cmp].replace("{what}", what),
    value: (measure) => `{place}的${measure}：{value}（{period}）。`,
    rank: (top, measure, rent) => {
      const slots = top ? "{top}，为{topValue}" : "{bottom}，为{bottomValue}";
      const lead = rent
        ? RANK_RENT_ZH[rent === "change" ? "change" : "amount"][top ? 0 : 1]
        : `${measure}${top ? "最多" : "最少"}的地方`;
      return `{place}${lead}：${slots}（{period}）。`;
    },
    vs: (measure, jMeasure, level) => `{place}各${LEVEL_ZH[level]}的${measure}与${jMeasure}：等级相关系数为{corr}。`,
    join: (measure, rent, level, phrase) =>
      `{place}${phrase ? `${phrase}的` : ""}${LEVEL_ZH[level]}，${rent ? measure : `每个${LEVEL_ZH[level]}的${measure}`}为{inValue}，{place}其他地方为{outValue}（{period}）。`,
    sideBySide: (measure) => `${measure}并排比较（{period}）。`,
    nychaOnly: "{place}的NYCHA公共住房。",
    nycha: (measure, rel) => `${NYCHA_REL_ZH[rel]}人口普查区，${measure}：{value}（{period}）。`,
    notes: {
      typicalTract: "典型人口普查区：各人口普查区中位数的中位数",
      dollars: "按2025年美元计",
      countedPer: (level) =>
        `按${level === "tract" || level === "nta" ? LEVEL_ZH[level] : LEVEL_ZH.zip}计算，除非问题指明年份，否则取最近一个完整年度`,
      since: (year) => `从${year}年起算，因为问题没有指明起始年份`,
      boundaries: "2020年社区边界",
      joinedBy: (level) => `按${LEVEL_ZH[level]}合并：“附近”指在同一个${LEVEL_ZH[level]}内`,
      zipsAround: (place) => `${place}周边的邮编区`,
      fifth: (top, level, jMeasure) =>
        `“${top ? "最多" : "最少"}”指按${jMeasure}排在${top ? "前" : "后"}20%的${level === "nta" ? "社区" : "人口普查区"}`,
      spearman: "等级相关（Spearman），只计算两项数值都有的地区；显示的是关联，不是因果",
      byTract: "按人口普查区回答，不是逐栋大楼",
      compared: (names, nta) => `${names.join(" vs ")}${nta ? "（按2020年社区）" : ""}`,
      explained: "只根据以下事实解释，全部来自此处公布的数据",
    },
    followups: {
      lineUp: (measure, jMeasure) => `各人口普查区的${measure}与${jMeasure}有什么关系？`,
      highest: undefined,
      rentSince: undefined,
      only: undefined,
      everything: (place) => `关于${place}的一切`,
      show: (id, noun, name) =>
        `在地图上查看${unitWord(noun.replace(/ /g, "_"), "zh-hans")}（${titleOf(id, name, "zh-hans")}）`,
    },
    theCity: "全市",
    analysis: "分析",
    view: "视图",
  },
};
const ZH_HANT: AskWords = {
  refusal: {
    no_data: "我們的數據集暫時還沒有涵蓋這方面的內容。",
    private_person: "提問只涉及地點，不涉及個人，所以無法回答關於特定某人的問題。",
    advice: "提問只顯示公開數據，不提供預測或建議。以下數據集或許有幫助。",
    outside_nyc: "提問只涵蓋紐約市範圍內的內容。",
    not_data: "提問回答的是關於紐約市公開數據的問題。",
  },
  listTails: ["以下是與您輸入內容相符的數據集。", "相符的數據集："],
  noList: "請輸入一個社區，例如“Astoria”，或輸入兩個進行比較，例如“Astoria vs Harlem”。",
  off: "此服務器未啟用提問功能。請試試輸入社區、數據集或年份。",
  poolEmpty: "共享提問額度已用完，以下是與您輸入內容相符的數據集。",
  limit: {
    month: "提問本月的預算已用完，下月1日恢復",
    day: "今天的共享額度已用完，其餘額度留給本月稍後使用",
    ip: "您的網絡已達到今天的上限，明天重置",
    session: "您已達到今天書面回答的上限，明天重置",
  },
  limitTail: (why) => `${why}。租金、治安、大樓和社區的問題仍可回答，地圖和搜索也照常可用。相符的數據集：`,
  noMatch: "在我們的數據中找不到相符的內容。以下數據集最接近。",
  deepNone: "無法用我們的數據完成這項分析。以下數據集最接近。",
  deepDown: "深入分析暫時無法使用。",
  down: "提問功能暫時無法使用。以下數據集與您輸入的內容相符。",
  unavailable: "提問功能暫時無法使用",
  steps: {
    reading: "正在閱讀問題",
    checkingFits: "正在查看已有的答案",
    fitCached: "有現成的答案符合這個問題",
    sorting: "正在分析這個問題需要什麼",
    lookingUp: "正在查找",
    planning: "正在規劃視圖",
    readingPlace: "正在讀取我們數據中關於這個地點的內容",
    searchCatalog: (words) => `正在目錄中搜索“${words}”`,
    searchCatalogAll: "正在搜索目錄",
    readingDataset: (name) => `正在讀取${name}的詳細資料`,
    lookingUpPlace: (words) => `正在查找“${words}”`,
    lookingUpThePlace: "正在查找這個地點",
    writingUp: "正在撰寫規劃好的視圖",
    fillingForm: "正在填寫答案表，我們的檢查程序正在審閱",
  },
  trace: {
    oneUnit: "問的是單個公寓，而公開數據沒有按公寓劃分的",
    followUp: "這是追問，所以修改當前視圖",
    nonLatin: "不是用英文字母寫的，所以更仔細地閱讀",
    joinNamed: (n) => `問題提到${n}個數據集並把它們聯繫起來，所以將它們合併`,
    firstFailed: "第一次解讀失敗，所以更仔細地閱讀",
    readAs: (kind) => `解讀為${kind}`,
    kinds: {
      data: "數據問題",
      private_person: "關於特定個人的問題",
      advice: "請求建議或預測",
      outside_nyc: "關於紐約市以外地方的問題",
      not_data: "不是數據問題",
    },
    finding: () => "問題要求得出結論，所以從數據中推算",
    inNyc: (place) => `${place}在紐約市，所以更仔細地閱讀問題`,
    relates: () => "問題把兩個數據集聯繫起來，所以將它們合併",
    notSure: "把握不夠，所以更仔細地閱讀問題",
    guessLow: (name) => `最可能的數據集${name}相符程度不高，所以更仔細地閱讀問題`,
    chose: (name) => `選用了${name}`,
    placeOurs: (place) => `地點${place}來自我們自己的紐約市地點列表`,
    sideBySide: (places) => `並排比較${places.replace(/, /g, "、")}`,
    ranked: (top) => `按${top ? "從高到低" : "從低到高"}排列`,
    nycha: (rel) => `NYCHA：${NYCHA_ZH_HANT[rel] ?? rel}`,
    nychaWords: (rel) => `NYCHA：${NYCHA_ZH_HANT[rel] ?? rel}，依據問題中的字詞`,
    kind: (label) => `類別：${catName(label, "zh-hant")}`,
    fit: () => "有現成的答案符合這個問題",
    fitPlain: "有現成的答案符合這個問題",
    noFit: "沒有現成的答案符合，所以自行推算",
    searched: (words) => `在目錄中搜索了“${words}”`,
    searchedAll: "搜索了目錄",
    read: (name) => `讀取了${name}的詳細資料`,
    lookedUp: (phrase) => `查找了地點“${phrase}”`,
    lookedUpPlace: "查找了地點",
    yearly: "問題問的是哪一年，所以我們的檢查程序把地點排名改為逐年的同一計數",
    ran: () => "用我們的數據做了分析，每個數字都由我們的程序計算",
    sentBackAnalysis: () => "我們的檢查程序把分析退回修改",
    cantAnswer: "它表示我們的數據無法回答這個問題",
    sentBack: () => "我們的檢查程序把第一次的答案退回修改",
    sentBackFix: "我們的檢查程序把第一次的答案退回修改",
    yearOutside: (year, name) => `問題提到${year}年，但${name}沒有涵蓋這一年`,
    filled: (name, join, place) =>
      `用${name}${join ? `（與${join}合併）` : ""}${place ? `、${place}` : ""}填寫了答案表，我們的檢查程序已接受`,
    planned: (n, ok) => `規劃了${n}個視圖，我們的檢查程序接受了${ok}個`,
    deepSearched: (words) => `在目錄中搜索了“${words}”`,
    deepSearchedAll: "搜索了目錄",
    deepRead: (name) => `讀取了${name}的詳細資料`,
    deepLookedUp: (phrase) => `查找了地點“${phrase}”`,
    deepLookedUpPlace: "查找了地點",
    aDataset: "一個數據集",
    aSecondDataset: "第二個數據集",
  },
  compile: {
    count: (noun, label, raw) =>
      label && raw
        ? measureWords({ unit: noun.replace(/ /g, "_"), catLabel: raw }, "zh-hant")
        : unitWord(noun.replace(/ /g, "_"), "zh-hant"),
    rent: {
      change: "典型租金變化",
      amount: "典型人口普查區租金中位數",
      joinAmount: "租金中位數",
      joinChange: "租金變化",
    },
    joinRent: (cmp, change) => (change ? JOIN_RENT_CHANGE_ZH_HANT : JOIN_RENT_ZH_HANT)[cmp],
    joinCount: (cmp, what) => JOIN_COUNT_ZH_HANT[cmp].replace("{what}", what),
    value: (measure) => `{place}的${measure}：{value}（{period}）。`,
    rank: (top, measure, rent) => {
      const slots = top ? "{top}，為{topValue}" : "{bottom}，為{bottomValue}";
      const lead = rent
        ? RANK_RENT_ZH_HANT[rent === "change" ? "change" : "amount"][top ? 0 : 1]
        : `${measure}${top ? "最多" : "最少"}的地方`;
      return `{place}${lead}：${slots}（{period}）。`;
    },
    vs: (measure, jMeasure, level) =>
      `{place}各${LEVEL_ZH_HANT[level]}的${measure}與${jMeasure}：等級相關係數為{corr}。`,
    join: (measure, rent, level, phrase) =>
      `{place}${phrase ? `${phrase}的` : ""}${LEVEL_ZH_HANT[level]}，${rent ? measure : `每個${LEVEL_ZH_HANT[level]}的${measure}`}為{inValue}，{place}其他地方為{outValue}（{period}）。`,
    sideBySide: (measure) => `${measure}並排比較（{period}）。`,
    nychaOnly: "{place}的NYCHA公共住房。",
    nycha: (measure, rel) => `${NYCHA_REL_ZH_HANT[rel]}人口普查區，${measure}：{value}（{period}）。`,
    notes: {
      typicalTract: "典型人口普查區：各人口普查區中位數的中位數",
      dollars: "按2025年美元計",
      countedPer: (level) =>
        `按${level === "tract" || level === "nta" ? LEVEL_ZH_HANT[level] : LEVEL_ZH_HANT.zip}計算，除非問題指明年份，否則取最近一個完整年度`,
      since: (year) => `從${year}年起算，因為問題沒有指明起始年份`,
      boundaries: "2020年社區邊界",
      joinedBy: (level) => `按${LEVEL_ZH_HANT[level]}合併：“附近”指在同一個${LEVEL_ZH_HANT[level]}內`,
      zipsAround: (place) => `${place}周邊的郵編區`,
      fifth: (top, level, jMeasure) =>
        `“${top ? "最多" : "最少"}”指按${jMeasure}排在${top ? "前" : "後"}20%的${level === "nta" ? "社區" : "人口普查區"}`,
      spearman: "等級相關（Spearman），只計算兩項數值都有的地區；顯示的是關聯，不是因果",
      byTract: "按人口普查區回答，不是逐棟大樓",
      compared: (names, nta) => `${names.join(" vs ")}${nta ? "（按2020年社區）" : ""}`,
      explained: "只根據以下事實解釋，全部來自此處公佈的數據",
    },
    followups: {
      lineUp: (measure, jMeasure) => `各人口普查區的${measure}與${jMeasure}有什麼關係？`,
      highest: undefined,
      rentSince: undefined,
      only: undefined,
      everything: (place) => `關於${place}的一切`,
      show: (id, noun, name) =>
        `在地圖上查看${unitWord(noun.replace(/ /g, "_"), "zh-hant")}（${titleOf(id, name, "zh-hant")}）`,
    },
    theCity: "全市",
    analysis: "分析",
    view: "視圖",
  },
};

const WORDS: Record<Locale, AskWords> = { en: EN, es: ES, "zh-hans": ZH, "zh-hant": ZH_HANT };

/** The asking page's language, from the header the browser sends; English when absent or unknown. */
export function askLocale(req: Request): Locale {
  const l = req.headers.get("x-page-lang");
  return (locales as readonly string[]).includes(l ?? "") ? (l as Locale) : "en";
}

export const askWords = (l: Locale): AskWords => WORDS[l];

/** Every language's list tails, so a message in any of them can drop its promise of a list. */
export const LIST_TAILS = Object.values(WORDS).flatMap((w) => w.listTails);
