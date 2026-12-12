// Fixed lines Ask says (refusals, limits, progress steps, trace, compile templates), per Locale.
// Server-only: the browser bundle never loads it.
import type { Refusal } from "@bludhaven/schema";
import { locales, type Locale } from "../paraglide/runtime.js";
import { titleOf } from "@bludhaven/catalog";
import { catName } from "../lib/catNames";
import { measureWords, unitWord } from "../lib/measureWords";

export type Level = "tract" | "nta" | "zip";
type Lens = "amount" | "change";
type NychaRel = "around" | "inside" | "outside" | "compare";

const cap = (x: string) => `${x[0]!.toUpperCase()}${x.slice(1)}`;
/** "y" before an i-sound word becomes "e": "quejas e infracciones". */
const y = (next: string) => (/^h?[iíIÍ](?![aeiouáéó])/.test(next) ? "e" : "y");

const LV_EN: Record<Level, [string, string, string]> = {
  tract: ["tract", "tracts", "census tract"],
  nta: ["neighborhood", "neighborhoods", "neighborhood"],
  zip: ["ZIP code", "ZIP codes", "ZIP code"],
};
const LV_ES: Record<Level, [string, string]> = {
  tract: ["sector censal", "sectores censales"],
  nta: ["barrio", "barrios"],
  zip: ["código postal", "códigos postales"],
};
const NYCHA_ES: Record<string, string> = {
  only: "solo los residenciales",
  around: "cerca",
  inside: "dentro",
  outside: "lejos",
  compare: "cerca frente a lejos",
};

const EN = {
  refusal: {
    no_data: "None of our datasets covers that yet.",
    private_person: "Ask covers places, not people, so it can't answer questions about a specific person.",
    advice: "Ask shows public data, not predictions or advice. These datasets may help.",
    outside_nyc: "Ask only covers New York City.",
    not_data: "Ask answers questions about New York City's public data.",
  } as Record<Refusal, string>,
  listTails: [
    "Here are the datasets that match your words.",
    "Here are the datasets that match your words",
    "Matching datasets:",
  ] as readonly string[],
  noList: 'Type a neighborhood, like "Astoria", or two to compare, like "Astoria vs Harlem".',
  off: "Ask isn't set up on this server. Try a neighborhood, a dataset or a year.",
  poolEmpty: "The shared question pool is empty, so here are the datasets that match your words.",
  limit: {
    month: "Ask is out of this month's budget until the 1st",
    day: "Today's share of the pool is used up; the rest is for later this month",
    ip: "Your network hit today's limit. It resets tomorrow",
    session: "You've hit today's limit for written answers. It resets tomorrow",
  },
  limitTail: (why: string) =>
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
    searchCatalog: (words: string) => `Ask is searching the catalog for "${words}"`,
    searchCatalogAll: "Ask is searching the catalog",
    readingDataset: (name: string) => `Ask is reading the details of ${name}`,
    lookingUpPlace: (words: string) => `Ask is looking up "${words}"`,
    lookingUpThePlace: "Ask is looking up the place",
    writingUp: "Ask is writing up the views it planned",
    fillingForm: "Ask is filling in the answer form, and our checks are reading it",
  },
  trace: {
    oneUnit: "It asks about one apartment, and no public data is per apartment",
    followUp: "A follow-up, so Ask edits the current view",
    nonLatin: "Not in English letters, so Ask reads it more closely",
    joinNamed: (n: number) => `It names ${n} datasets and relates them, so Ask fills in the join`,
    firstFailed: "The first reading failed, so Ask reads it more closely",
    readAs: (kind: string, _p: string) => `Ask read it as ${kind}`,
    kinds: {
      data: "a data question",
      private_person: "about a private person",
      advice: "a request for advice or a prediction",
      outside_nyc: "about somewhere outside NYC",
      not_data: "not a data question",
    } as Record<"data" | "private_person" | "advice" | "outside_nyc" | "not_data", string>,
    finding: (_p: string) => "It asks for a finding, so Ask works it out from the data",
    inNyc: (place: string) => `${place} is in NYC, so Ask reads it more closely`,
    relates: (_p: string) => "It relates two datasets, so Ask fills in the join",
    notSure: "Not sure enough, so Ask reads it more closely",
    guessLow: (name: string, _p: string) => `Its best dataset guess, ${name}, was a weak match, so Ask reads it more closely`,
    chose: (name: string, _p: string) => `It chose ${name}`,
    placeOurs: (place: string) => `The place, ${place}, came from our own list of NYC places`,
    sideBySide: (places: string) => `It compares ${places} side by side`,
    ranked: (top: boolean, _p: string) => `Ranked ${top ? "highest" : "lowest"} first`,
    nycha: (rel: string, _p: string) => `NYCHA: ${rel}`,
    nychaWords: (rel: string) => `NYCHA: ${rel}, from the question's own words`,
    kind: (label: string, _p: string) => `Kind: ${label}`,
    fit: (_p: string) => "A built-in answer fits the question",
    fitPlain: "A built-in answer fits the question",
    noFit: "None of the built-in answers fits, so Ask works it out",
    searched: (words: string) => `Ask searched the catalog for "${words}"`,
    searchedAll: "Ask searched the catalog",
    read: (name: string) => `It read the details of ${name}`,
    lookedUp: (phrase: string) => `It looked up the place "${phrase}"`,
    lookedUpPlace: "It looked up the place",
    yearly: "It asks which year, so our checks turned the ranking of places into the same count year by year",
    ran: (recipe: string, measure: string) => `It ran the ${recipe} analysis on ${measure}, and our code computed every number`,
    sentBackAnalysis: (why: string) => `Our checks sent the analysis back: ${why}`,
    cantAnswer: "It said our data can't answer this",
    sentBack: (why: string) => `Our checks sent its first answer back: ${why}`,
    sentBackFix: "Our checks sent its first answer back to be fixed",
    yearOutside: (year: number, name: string) => `The question names ${year}, which ${name} doesn't cover`,
    filled: (name: string, join: string | undefined, place: string | undefined) =>
      `It filled in the answer form with ${name}${join ? `, joined to ${join}` : ""}${place ? `, ${place}` : ""}, and our checks accepted it`,
    planned: (n: number, ok: number) => `Ask planned ${n} views; our checks accepted ${ok}`,
    deepSearched: (words: string) => `Searched the catalog for "${words}"`,
    deepSearchedAll: "Searched the catalog",
    deepRead: (name: string) => `Read the details of ${name}`,
    deepLookedUp: (phrase: string) => `Looked up the place "${phrase}"`,
    deepLookedUpPlace: "Looked up the place",
    aDataset: "a dataset",
    aSecondDataset: "a second dataset",
  },
  compile: {
    count: (noun: string, label: string | undefined, _raw: string | undefined) => `${label ? `${label} ` : ""}${noun}`,
    rent: { change: "change in typical rent", amount: "typical tract median rent", joinAmount: "median rent", joinChange: "rent change" },
    joinRent: (cmp: "top" | "bottom", change: boolean) =>
      (cmp === "top" ? ["where rent rose the most", "with the highest rent"] : ["where rent rose the least", "with the lowest rent"])[change ? 0 : 1]!,
    joinCount: (cmp: "top" | "bottom" | "any" | "none", what: string) =>
      ({ top: `with the most ${what}`, bottom: `with the fewest ${what}`, any: `with any ${what}`, none: `with no ${what}` })[cmp],
    value: (measure: string, _rent: Lens | undefined) => `{value} ${measure} in {place}, {period}.`,
    rank: (top: boolean, measure: string, _rent: Lens | undefined) =>
      `${top ? "Most" : "Least"} ${measure} in {place}: {${top ? "top" : "bottom"}}, at {${top ? "top" : "bottom"}Value} ({period}).`,
    vs: (measure: string, jMeasure: string, level: Level) =>
      `${cap(measure)} and ${jMeasure} by ${LV_EN[level][0]} in {place}: {corr} rank correlation.`,
    join: (measure: string, rent: boolean, level: Level, phrase: string) => {
      const [one, many] = LV_EN[level];
      const lead = rent ? `{inValue} ${measure}` : `{inValue} ${measure} per ${one.replace("ZIP code", "ZIP")}`;
      return `${lead} in ${many} ${phrase}, vs {outValue} elsewhere in {place} ({period}).`;
    },
    sideBySide: (measure: string) => `${cap(measure)}, side by side ({period}).`,
    nychaOnly: "NYCHA developments in {place}.",
    nycha: (measure: string, rel: NychaRel) =>
      `{value} ${measure} in tracts ${rel === "compare" ? "near and away from" : rel} NYCHA developments, {period}.`,
    notes: {
      typicalTract: "Typical tract: the median of tract medians",
      dollars: "In 2025 dollars",
      countedPer: (level: string | undefined) =>
        `Counted per ${LV_EN[level === "tract" || level === "nta" ? level : "zip"][2]}, latest full year unless one is named`,
      since: (year: number) => `Since ${year}, as the question names no start year`,
      boundaries: "2020 neighborhood boundaries",
      joinedBy: (level: Level) => `Joined by ${LV_EN[level][2]}: "near" means in the same ${LV_EN[level][0]}`,
      zipsAround: (place: string) => `ZIP codes around ${place}`,
      fifth: (top: boolean, level: Level, jMeasure: string) =>
        `${top ? "Most" : "Fewest"} means the ${top ? "top" : "bottom"} fifth of ${level === "nta" ? "neighborhoods" : "tracts"} by ${jMeasure}`,
      spearman: "Rank correlation (Spearman) over areas with both values; it shows a link, not a cause",
      byTract: "Answered by tract, not building by building",
      compared: (names: string[], nta: boolean) => `${names.join(" vs ")}${nta ? ", by 2020 neighborhood" : ""}`,
      explained: "Explained only from the facts below, all from data published here",
    },
    followups: {
      lineUp: (measure: string, jMeasure: string) => `How do ${measure} and ${jMeasure} line up by tract?`,
      highest: ((where: string) => `Where in ${where} is it highest?`) as ((where: string) => string) | undefined,
      rentSince: ((where: string) => `How has rent changed in ${where} since 2010?`) as ((where: string) => string) | undefined,
      only: ((kind: string, where: string) => `Only ${kind} in ${where}`) as ((kind: string, where: string) => string) | undefined,
      everything: (place: string) => `Everything about ${place}`,
      show: (_id: string, noun: string, name: string) => `Show ${noun} on the map (${name})`,
    },
    theCity: "the city",
    analysis: "Analysis",
    view: "View",
  },
};

export type AskWords = typeof EN;
export type CompileWords = AskWords["compile"];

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
    finding: () => "Pide una conclusión, así que Ask la saca de los datos",
    inNyc: (place) => `${place} está en NYC, así que Ask lee la pregunta con más cuidado`,
    relates: () => "Relaciona dos conjuntos de datos, así que Ask los combina",
    notSure: "Sin suficiente certeza, así que Ask lee la pregunta con más cuidado",
    guessLow: (name) => `El conjunto de datos más probable, ${name}, coincidía poco, así que Ask lee la pregunta con más cuidado`,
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
    yearly: "Pregunta en qué año, así que nuestras verificaciones convirtieron la clasificación de lugares en el mismo conteo, año por año",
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
      label && raw ? measureWords({ unit: noun.replace(/ /g, "_"), catLabel: raw }, "es") : unitWord(noun.replace(/ /g, "_"), "es"),
    rent: { change: "cambio en la renta típica", amount: "renta mediana del sector censal típico", joinAmount: "renta mediana", joinChange: "cambio de renta" },
    joinRent: (cmp, change) =>
      (cmp === "top" ? ["donde más subió la renta", "con la renta más alta"] : ["donde menos subió la renta", "con la renta más baja"])[change ? 0 : 1]!,
    joinCount: (cmp, what) => ({ top: `con más ${what}`, bottom: `con menos ${what}`, any: `con ${what}`, none: `sin ${what}` })[cmp],
    value: (measure, rent) =>
      rent ? `${cap(measure)} en {place}: {value} ({period}).` : `{value} ${measure} en {place}, {period}.`,
    rank: (top, measure, rent) => {
      const lead =
        rent === "change" ? (top ? "Donde más subió la renta" : "Donde menos subió la renta")
        : rent ? (top ? "Renta mediana más alta" : "Renta mediana más baja")
        : `${top ? "Más" : "Menos"} ${measure}`;
      return `${lead} en {place}: ${top ? "{top}, con {topValue}" : "{bottom}, con {bottomValue}"} ({period}).`;
    },
    vs: (measure, jMeasure, level) =>
      `${cap(measure)} ${y(jMeasure)} ${jMeasure} por ${LV_ES[level][0]} en {place}. Correlación de rangos: {corr}.`,
    join: (measure, rent, level, phrase) =>
      `${rent ? `{inValue} de ${measure}` : `{inValue} ${measure} por ${LV_ES[level][0]}`} en ${LV_ES[level][1]} ${phrase}, frente a {outValue} en el resto de {place} ({period}).`,
    sideBySide: (measure) => `${cap(measure)}: comparación ({period}).`,
    nychaOnly: "Residenciales de NYCHA en {place}.",
    nycha: (measure, rel) =>
      `{value} ${measure} en sectores censales ${{ compare: "cerca y lejos de", around: "cerca de", inside: "dentro de", outside: "lejos de" }[rel]} los residenciales de NYCHA, {period}.`,
    notes: {
      typicalTract: "Sector censal típico: la mediana de las medianas de cada sector censal",
      dollars: "En dólares de 2025",
      countedPer: (level) =>
        `Contado por ${LV_ES[level === "tract" || level === "nta" ? level : "zip"][0]}, en el último año completo, salvo que la pregunta indique otro`,
      since: (year) => `Desde ${year}, porque la pregunta no indica un año de inicio`,
      boundaries: "Límites de barrios de 2020",
      joinedBy: (level) => `Combinados por ${LV_ES[level][0]}: “cerca” quiere decir en el mismo ${LV_ES[level][0]}`,
      zipsAround: (place) => `Códigos postales alrededor de ${place}`,
      fifth: (top, level, jMeasure) =>
        `“${top ? "Más" : "Menos"}” quiere decir el 20 % ${top ? "más alto" : "más bajo"} de los ${level === "nta" ? "barrios" : "sectores censales"} según ${jMeasure}`,
      spearman: "Correlación de rangos (Spearman) entre las zonas que tienen los dos valores; muestra una relación, no una causa",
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
      show: (id, noun, name) => `Ver ${unitWord(noun.replace(/ /g, "_"), "es")} en el mapa (${titleOf(id, name, "es")})`,
    },
    theCity: "la ciudad",
    analysis: "Análisis",
    view: "Vista",
  },
};

const WORDS: Record<Locale, AskWords> = { en: EN, es: ES };

/** The asking page's language from x-page-lang; English when absent or unknown. */
export function askLocale(req: Request): Locale {
  const l = req.headers.get("x-page-lang");
  return (locales as readonly string[]).includes(l ?? "") ? (l as Locale) : "en";
}

export const askWords = (l: Locale): AskWords => WORDS[l];
export const LIST_TAILS = Object.values(WORDS).flatMap((w) => w.listTails);
