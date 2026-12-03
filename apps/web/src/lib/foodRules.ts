// How NYC grades restaurants, in plain words: the score bands, the three kinds of violation DOHMH
// scores, a plain group and a short meaning for each common violation code, and how often each code is
// cited across the city. Pure and small, so the restaurant page, the grades guide and the search box
// share it.
//
// Sources (DOHMH): "How We Score and Grade", the inspection cycle overview, the restaurant grading FAQ,
// and "Food Service Establishment Inspection Scoring Parameters: A Guide to Conditions", which marks
// the public health hazards. Shares are computed from DOHMH's restaurant inspection results (Socrata
// 43nn-pn8j) over the three years to SHARE_AS_OF: the share of inspected restaurants cited for a code
// at least once.

/** Score bands: points found at an inspection; lower is better. */
export const BAND_A = 13;
export const BAND_B = 27;
export const bandOf = (score: number): "A" | "B" | "C" => (score <= BAND_A ? "A" : score <= BAND_B ? "B" : "C");

/** Minimum points DOHMH gives a violation of each kind; more of it found means more points. */
export const MIN_POINTS = { hazard: 7, critical: 5, general: 2 } as const;

export const SHARE_AS_OF = "2026-11-25";
/** Restaurants inspected in the three years the shares cover. */
export const SHARE_RESTAURANTS = 27158;
/** First (initial) cycle inspections in those three years, and how they scored. */
export const FIRST_INSPECTIONS = { n: 41148, median: 13, a: 0.6, b: 0.22, c: 0.18 } as const;

/**
 * Public health hazards: marked "*" in DOHMH's Guide to Conditions. They must be fixed before the
 * inspector leaves, or DOHMH can close the restaurant.
 */
const HAZARD = new Set([
  "02A",
  "02B",
  "02G",
  "02H",
  "02J",
  "03A",
  "03B",
  "03C",
  "03D",
  "03E",
  "03F",
  "04B",
  "04C",
  "04D",
  "04E",
  "04F",
  "04G",
  "04H",
  "05A",
  "05B",
  "06G",
]);

/** DOHMH's critical flag by code family, as the open data sets it: items 02–07, and operating without a permit. */
export const criticalOf = (code: string) => /^0[2-7][A-Z]$/.test(code) || code === "18-01";

export type Tier = "hazard" | "critical" | "general" | "unscored";

/**
 * A code's kind. `critical` is DOHMH's own flag (the open data marks hazards critical too). Codes from
 * other laws (smoking, menu labeling, plastics, posted signs: "15-27", "20-06") are not sanitary
 * violations and do not count toward the grade.
 */
export function tierOf(code: string, critical: boolean): Tier {
  if (HAZARD.has(code)) return "hazard";
  if (/^(15|16|18|19|20)-\d\d$|^(15|16|18|20)[A-Z]\d?$/.test(code)) return "unscored";
  return critical ? "critical" : "general";
}

export type Group = "temp" | "source" | "pests" | "contam" | "hygiene" | "cleaning" | "upkeep" | "training" | "signs";

/** The plain group a code belongs to, from its family and a few named exceptions. */
export function groupOf(code: string): Group {
  const named: Record<string, Group> = {
    "04A": "training",
    "04C": "hygiene",
    "04D": "hygiene",
    "04J": "temp",
    "04K": "pests",
    "04L": "pests",
    "04M": "pests",
    "04N": "pests",
    "04O": "pests",
    "05D": "hygiene",
    "05F": "temp",
    "06A": "hygiene",
    "06B": "hygiene",
    "06D": "cleaning",
    "06G": "training",
    "06H": "training",
    "06I": "training",
    "07A": "training",
    "08A": "pests",
    "08B": "pests",
    "08C": "pests",
    "09C": "upkeep",
    "09D": "upkeep",
    "09E": "signs",
    "10E": "temp",
    "10G": "cleaning",
    "10H": "cleaning",
    "10I": "cleaning",
    "10J": "signs",
    "10M": "signs",
    "18-11": "training",
    "28-06": "pests",
    "28-05": "contam",
  };
  if (named[code]) return named[code];
  const f = code.slice(0, 2);
  if (f === "02") return "temp";
  if (f === "03") return "source";
  if (f === "04" || f === "06" || f === "09") return "contam";
  if (f === "05" || f === "10" || f === "28" || f === "22") return "upkeep";
  return "signs";
}

/** Share of NYC restaurants cited for each code at least once in three years (0.5% and up). */
export const SHARE: Record<string, number> = {
  "10F": 76,
  "08A": 48,
  "10B": 46,
  "06C": 46,
  "06D": 43,
  "02G": 42,
  "02B": 33,
  "04L": 27,
  "04N": 27,
  "10G": 21,
  "04A": 18,
  "04H": 17,
  "06F": 16,
  "05D": 16,
  "06E": 15,
  "08C": 14,
  "06A": 14,
  "09C": 12,
  "04M": 12,
  "10H": 11,
  "09B": 9,
  "02H": 8,
  "09E": 8,
  "04K": 7,
  "20-04": 7,
  "10E": 7,
  "28-06": 7,
  "20-06": 6,
  "20-08": 6,
  "04J": 6,
  "08B": 6,
  "10D": 5,
  "03A": 4,
  "06B": 4,
  "19-06": 3,
  "04C": 3,
  "09A": 3,
  "05F": 3,
  "10A": 3,
  "05H": 3,
  "20-01": 2,
  "28-01": 2,
  "19-10": 2,
  "28-05": 2,
  "05C": 2,
  "19-07": 1,
  "03I": 1,
  "16-02": 1,
  "16-03": 1,
  "02C": 1,
  "28-03": 1,
  "03B": 1,
  "02A": 1,
  "02F": 1,
  "10C": 1,
  "05E": 1,
  "04O": 1,
  "05A": 1,
  "06G": 1,
  "18-11": 1,
  "28-04": 1,
  "04F": 1,
  "04E": 1,
};

/**
 * A serious citation (public health hazard or critical) that few restaurants get: cited at this share
 * of NYC restaurants or fewer in three years. The page says so, since it sets one apart.
 */
export const UNCOMMON = 10;
export const uncommonSerious = (code: string, tier: Tier) =>
  (tier === "hazard" || tier === "critical") && (SHARE[code] ?? 0) <= UNCOMMON;

type Words = { en: string; es: string };

/** What a common code means, in a few plain words. Codes not listed keep DOHMH's own text. */
export const PLAIN: Record<string, Words> = {
  "02A": { en: "Food not cooked to a safe temperature", es: "Comida no cocinada a una temperatura segura" },
  "02B": { en: "Hot food not kept at 140°F or above", es: "Comida caliente por debajo de 140 °F" },
  "02C": { en: "Leftovers not reheated to 165°F before serving", es: "Sobras servidas sin recalentar a 165 °F" },
  "02G": { en: "Cold food not kept at 41°F or below", es: "Comida fría por encima de 41 °F" },
  "02H": { en: "Cooked food not cooled down fast enough", es: "Comida cocinada que no se enfrió a tiempo" },
  "03A": { en: "Food from an unapproved or unknown source", es: "Comida de origen no aprobado o desconocido" },
  "04A": {
    en: "No manager with a food safety certificate",
    es: "Ningún encargado con certificado de manejo de alimentos",
  },
  "04C": { en: "Bare hands on ready-to-eat food", es: "Manos sin guantes en comida lista para comer" },
  "04H": { en: "Spoiled or contaminated food", es: "Comida dañada o contaminada" },
  "04J": { en: "No food thermometer at hand", es: "Sin termómetro para la comida" },
  "04K": { en: "Rats or rat droppings", es: "Ratas o excremento de ratas" },
  "04L": { en: "Mice or mouse droppings", es: "Ratones o excremento de ratones" },
  "04M": { en: "Live roaches", es: "Cucarachas vivas" },
  "04N": { en: "Flies in food or storage areas", es: "Moscas donde se prepara o guarda la comida" },
  "05C": { en: "Food equipment built or kept wrong", es: "Equipo de cocina mal instalado o mantenido" },
  "05D": { en: "No hand-washing sink where one is required", es: "Falta un lavamanos donde se requiere" },
  "05F": {
    en: "Not enough equipment to keep food hot or cold",
    es: "Falta equipo para mantener la comida fría o caliente",
  },
  "05H": { en: "No written plan for refillable containers", es: "Sin plan escrito para envases rellenables" },
  "06A": { en: "Dirty work clothes or no hair restraint", es: "Ropa de trabajo sucia o sin malla para el pelo" },
  "06B": {
    en: "Smoking, eating or drinking where food is made",
    es: "Fumar, comer o beber donde se prepara la comida",
  },
  "06C": { en: "Food or supplies left uncovered or unprotected", es: "Comida o insumos sin tapar o sin proteger" },
  "06D": { en: "Food surfaces not washed and sanitized", es: "Superficies de comida sin lavar ni desinfectar" },
  "06E": { en: "Clean utensils stored or used wrong", es: "Utensilios limpios mal guardados o mal usados" },
  "06F": { en: "Wiping cloths not kept clean between uses", es: "Trapos de limpiar sucios entre usos" },
  "08A": {
    en: "Gaps or clutter where pests can get in or hide",
    es: "Huecos o desorden donde entran o se esconden plagas",
  },
  "08B": { en: "Garbage bins without tight lids", es: "Basureros sin tapa ajustada" },
  "08C": { en: "Pesticide or chemicals misused or unlabeled", es: "Pesticidas o químicos mal usados o sin etiqueta" },
  "09A": { en: "Damaged cans not set aside", es: "Latas dañadas sin apartar" },
  "09B": { en: "Food thawed the wrong way", es: "Comida descongelada de forma incorrecta" },
  "09C": { en: "Worn or hard-to-clean food surfaces", es: "Superficies de comida gastadas o difíciles de limpiar" },
  "09E": { en: 'No "wash hands" sign at the sink', es: "Sin el letrero de lavarse las manos" },
  "10A": {
    en: "Restroom missing paper, a bin or a self-closing door",
    es: "Baño sin papel, basurero o puerta que cierre sola",
  },
  "10B": { en: "Plumbing or drainage problem", es: "Problema de plomería o desagüe" },
  "10D": { en: "Poor ventilation", es: "Mala ventilación" },
  "10E": {
    en: "No thermometer in a fridge or hot-holding unit",
    es: "Sin termómetro en la nevera o en el equipo caliente",
  },
  "10F": {
    en: "Dirty or worn non-food surfaces: floors, walls, shelves",
    es: "Pisos, paredes o estantes sucios o gastados",
  },
  "10G": { en: "Dishes not washed and sanitized the right way", es: "Platos sin lavar ni desinfectar como se debe" },
  "10H": { en: "Disposable items reused or left unprotected", es: "Desechables reutilizados o sin proteger" },
  "19-06": { en: "Plastic straws handed out without being asked", es: "Pajitas de plástico sin que las pidan" },
  "19-10": { en: "Straw sign not posted", es: "Sin el aviso sobre pajitas" },
  "20-01": { en: "Allergen notice not translated", es: "Aviso de alérgenos sin traducir" },
  "20-04": {
    en: "Choking first aid or alcohol-in-pregnancy sign missing",
    es: "Falta el afiche de atragantamiento o de alcohol y embarazo",
  },
  "20-06": { en: "Grade card not posted", es: "La letra de calificación no estaba a la vista" },
  "20-08": { en: "Healthy eating notice not posted", es: "Sin el aviso de alimentación saludable" },
  "28-01": { en: "Nuisance or unsafe condition", es: "Condición insegura o molesta" },
  "28-05": { en: "Adulterated or mislabeled food", es: "Comida adulterada o mal etiquetada" },
  "28-06": { en: "No pest control contract or records", es: "Sin contrato ni registros de control de plagas" },
};

export const plainOf = (code: string, es: boolean): string | undefined => {
  const w = PLAIN[code];
  return w ? (es ? w.es : w.en) : undefined;
};

/** The codes the guide lists, most cited first. */
export const COMMON = Object.keys(SHARE)
  .filter((c) => PLAIN[c] && SHARE[c]! >= 5)
  .sort((a, b) => SHARE[b]! - SHARE[a]!);

/** "02B", "02-b", "4L", "10 f": a DOHMH violation code a search names, or undefined. */
export function codeIn(q: string): string | undefined {
  const m = /\b(?:0?([2-9])|(10))\s?-?\s?([a-p])\b/i.exec(q);
  if (!m) return undefined;
  const code = `${m[2] ?? `0${m[1]}`}${m[3]!.toUpperCase()}`;
  return SHARE[code] != null || PLAIN[code] || HAZARD.has(code) ? code : undefined;
}

/**
 * A search that asks how restaurant grades work, what a score means, or what a violation code is:
 * "what does 02B mean", "what's a bad restaurant score", "how are restaurants graded", "grade pending".
 * Searches for restaurants themselves ("restaurants with a C grade in Astoria") are not this.
 */
export function gradesAsked(q: string): boolean {
  const s = q.toLowerCase().trim();
  if (
    /\b(in|near|nearby|around|on)\s+(the\s+)?[a-z]/.test(s) &&
    !/\b(mean|means|meaning|explain\w*|significa|why)\b/.test(s)
  )
    return false;
  // "Apt 2B", "the 4 train", "2B bedroom": a home or a route, not a violation code.
  if (/\b(apt|apartment|unit|floor|bed(room)?s?|bath(room)?s?|br|train|bus|line|room|suite|piso|apartamento)\b/.test(s))
    return false;
  const code = codeIn(s);
  if (
    code &&
    /\b(mean|means|meaning|what|why|violation|code|significa|qu[eé])(?![\p{L}\d])/u.test(
      s.replace(/\b0?\d{1,2}\s?-?\s?[a-p]\b/i, ""),
    )
  )
    return true;
  if (code && /^\s*(dohmh\s+|violation\s+|code\s+)?0?\d{1,2}\s?-?\s?[a-p]\s*\??\s*$/i.test(s)) return true;
  const food = /\b(restaurants?|food|health|inspection|sanitary|dohmh|restaurantes?|sanitari[oa]s?|salud|comida)\b/;
  const grade =
    /\b(grades?|grading|graded|scores?|scoring|scored|points?|letters?|ratings?|calificaci[oó]n(es)?|califica\w*|nota|puntos?|puntaje|letra)\b/;
  const how =
    /\b(how|what|what'?s|why|mean|means|meaning|explain\w*|work|works|system|bad|good|cómo|como|qu[eé]|significa|funciona|malo|mala|buena?)(?![\p{L}\d])/u;
  if (food.test(s) && grade.test(s) && how.test(s)) return true;
  if (/\bgrade pending\b|\bcalificaci[oó]n pendiente\b/.test(s)) return true;
  if (
    /\b(critical|public health hazard|general) violations?\b.*\b(mean|what)\b|\bwhat (is|are|does) (a |an )?(critical|public health hazard)/.test(
      s,
    )
  )
    return true;
  if (/\b(what|qu[eé]) (does|do|is|es|significa)\b.*\b(an? |una? )?(b|c)\b.*\b(grade|letra|restaurant\w*)/.test(s))
    return true;
  if (/\bhow (do|does) (nyc |the city )?(restaurant|health) inspections? work\b/.test(s)) return true;
  return false;
}
