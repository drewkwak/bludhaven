// Restaurants by cuisine per ZIP, neighborhood or borough (the restaurant lists' cuisines.json,
// packages/pipeline/src/sets/cuisines.ts): one per open restaurant, by the cuisine the health
// department lists for it. "Which ZIP has the most Japanese restaurants", "more Japanese than pizza".

export interface CuisinesFile {
  v: 1;
  as_of: string;
  since: string;
  cuisines: string[];
  city: number[];
  borough: Record<string, number[]>;
  nta: Record<string, number[]>;
  zip: Record<string, number[]>;
  zip_boro: Record<string, string>;
  /** ZIP -> the neighborhood most of its restaurants are in (files before Dec 7 lack it). */
  zip_nta?: Record<string, string>;
}

export interface Cuisine {
  key: string;
  /** DOHMH's cuisine labels this one counts. */
  label: RegExp;
  /** The words people ask with, English and Spanish. */
  words: RegExp;
  /** The words name food by themselves ("pizza", "bakeries"); others need "restaurants" or "food" beside them. */
  food?: boolean;
  /** Dishes that name the cuisine and are food by themselves ("sushi", "tacos"). */
  dish?: RegExp;
  en: string;
  es: string;
}

/** Cuisines people ask about, by the health department's labels. Change the list, not the code. */
export const CUISINES: readonly Cuisine[] = [
  {
    key: "japanese",
    label: /^japanese$/i,
    words: /\b(japanese|japon[eé]s\w*)\b/i,
    dish: /\b(sushi|ramen)\b/i,
    en: "Japanese",
    es: "japonesa",
  },
  { key: "pizza", label: /^pizza/i, words: /\b(pizza\w*|pizzer[ií]as?)\b/i, food: true, en: "pizza", es: "pizza" },
  { key: "chinese", label: /^chinese$/i, words: /\b(chinese|chin[oa]s?)\b/i, en: "Chinese", es: "china" },
  { key: "italian", label: /^italian$/i, words: /\b(italian|italian[oa]s?)\b/i, en: "Italian", es: "italiana" },
  {
    key: "mexican",
    label: /^mexican$/i,
    words: /\b(mexican|mexican[oa]s?)\b/i,
    dish: /\b(tacos?|taquer[ií]as?)\b/i,
    en: "Mexican",
    es: "mexicana",
  },
  {
    key: "latin",
    label: /^latin/i,
    words: /\b(latin(?: american)?|latin[oa]s?|latinoamerican[oa]s?)\b/i,
    en: "Latin American",
    es: "latinoamericana",
  },
  {
    key: "caribbean",
    label: /^caribbean$/i,
    words: /\b(caribbean|caribeñ[oa]s?|jamaican)\b/i,
    en: "Caribbean",
    es: "caribeña",
  },
  { key: "american", label: /^american$/i, words: /\b(american|americanos?)\b/i, en: "American", es: "americana" },
  { key: "spanish", label: /^spanish$/i, words: /\b(spanish|españ(?:ol|ola|oles))\b/i, en: "Spanish", es: "española" },
  { key: "indian", label: /^indian$/i, words: /\b(indian|indi[oa]s|hind[uú]es)\b/i, en: "Indian", es: "india" },
  { key: "korean", label: /^korean$/i, words: /\b(korean|corean[oa]s?)\b/i, en: "Korean", es: "coreana" },
  { key: "thai", label: /^thai$/i, words: /\b(thai|tailand[eé]s\w*)\b/i, en: "Thai", es: "tailandesa" },
  {
    key: "vietnamese",
    label: /^vietnam/i,
    words: /\b(vietnamese|vietnamit\w*)\b/i,
    dish: /\bpho\b/i,
    en: "Vietnamese",
    es: "vietnamita",
  },
  {
    key: "middle_eastern",
    label: /^middle eastern$/i,
    words: /\b(middle eastern|halal|medio oriente)\b/i,
    en: "Middle Eastern",
    es: "de Oriente Medio",
  },
  {
    key: "mediterranean",
    label: /^mediterranean$/i,
    words: /\b(mediterranean|mediterr[aá]ne\w*)\b/i,
    en: "Mediterranean",
    es: "mediterránea",
  },
  { key: "greek", label: /^greek$/i, words: /\b(greek|grieg[oa]s?)\b/i, en: "Greek", es: "griega" },
  { key: "french", label: /^french$/i, words: /\b(french|franc[eé]s\w*)\b/i, en: "French", es: "francesa" },
  { key: "kosher", label: /kosher/i, words: /\b(kosher|jewish|jud[ií][oa]s?)\b/i, en: "kosher", es: "kosher" },
  {
    key: "seafood",
    label: /^seafood$/i,
    words: /\b(seafood|mariscos?|marisquer[ií]as?)\b/i,
    food: true,
    en: "seafood",
    es: "mariscos",
  },
  { key: "vegan", label: /^vegan$/i, words: /\b(vegan|vegan[oa]s?)\b/i, en: "vegan", es: "vegana" },
  {
    key: "vegetarian",
    label: /^vegetarian$/i,
    words: /\b(vegetarian|vegetarian[oa]s?)\b/i,
    en: "vegetarian",
    es: "vegetariana",
  },
  { key: "chicken", label: /^chicken$/i, words: /\b(fried chicken|chicken|pollo)\b/i, en: "chicken", es: "pollo" },
  {
    key: "burgers",
    label: /^hamburgers$/i,
    words: /\b(hamburg(?:er|ers|uesas?|ueser[ií]as?)|burgers?)\b/i,
    food: true,
    en: "burger",
    es: "hamburguesas",
  },
  {
    key: "coffee",
    label: /^coffee/i,
    words: /\b(coffee(?: shops?)?|caf[eé]s|cafeter[ií]as?)\b/i,
    food: true,
    en: "coffee",
    es: "café",
  },
  {
    key: "bakery",
    label: /^bakery/i,
    words: /\b(bakery|bakeries|panader[ií]as?|pasteler[ií]as?)\b/i,
    food: true,
    en: "bakery",
    es: "panadería",
  },
  { key: "bagels", label: /^bagels/i, words: /\bbagels?\b/i, food: true, en: "bagel", es: "bagels" },
  { key: "donuts", label: /^donuts$/i, words: /\b(donuts?|doughnuts?|donas)\b/i, food: true, en: "donut", es: "donas" },
  {
    key: "ice_cream",
    label: /^frozen desserts$/i,
    words: /\b(ice cream|gelato|frozen yogurt|helad\w*)\b/i,
    food: true,
    en: "ice cream",
    es: "helado",
  },
  { key: "juice", label: /^juice/i, words: /\b(juice|smoothies?|jugos?)\b/i, food: true, en: "juice", es: "jugos" },
  {
    key: "sandwiches",
    label: /^sandwiches$/i,
    words: /\b(sandwich(?:es)?|sándwich\w*)\b/i,
    food: true,
    en: "sandwich",
    es: "sándwiches",
  },
  {
    key: "bbq",
    label: /^barbecue$/i,
    words: /\b(bbq|barbecue|barbacoa)\b/i,
    food: true,
    en: "barbecue",
    es: "barbacoa",
  },
  {
    key: "steak",
    label: /^steakhouse$/i,
    words: /\b(steak ?houses?|steaks?)\b/i,
    food: true,
    en: "steakhouse",
    es: "carnes",
  },
  { key: "soul", label: /^soul food$/i, words: /\bsoul food\b/i, food: true, en: "soul food", es: "soul food" },
  { key: "peruvian", label: /^peruvian$/i, words: /\b(peruvian|peruan[oa]s?)\b/i, en: "Peruvian", es: "peruana" },
  { key: "african", label: /^african$/i, words: /\b(african|african[oa]s?)\b/i, en: "African", es: "africana" },
  { key: "filipino", label: /^filipino$/i, words: /\b(filipino|filipin[oa]s?)\b/i, en: "Filipino", es: "filipina" },
  { key: "turkish", label: /^turkish$/i, words: /\b(turkish|turc[oa]s?)\b/i, en: "Turkish", es: "turca" },
  { key: "russian", label: /^russian$/i, words: /\b(russian|rus[oa]s)\b/i, en: "Russian", es: "rusa" },
  { key: "polish", label: /^polish$/i, words: /\b(polish|polac[oa]s?)\b/i, en: "Polish", es: "polaca" },
  { key: "german", label: /^german$/i, words: /\b(german|aleman\w*)\b/i, en: "German", es: "alemana" },
  { key: "irish", label: /^irish$/i, words: /\b(irish|irland[eé]s\w*)\b/i, en: "Irish", es: "irlandesa" },
  {
    key: "pakistani",
    label: /^pakistani$/i,
    words: /\b(pakistani|paquistan\w*)\b/i,
    en: "Pakistani",
    es: "paquistaní",
  },
  {
    key: "bangladeshi",
    label: /^bangladeshi$/i,
    words: /\b(bangladeshi|banglades\w*)\b/i,
    en: "Bangladeshi",
    es: "bangladesí",
  },
  {
    key: "asian",
    label: /^asian/i,
    words: /\b(asian(?: fusion)?|asi[aá]tic[oa]s?)\b/i,
    en: "Asian fusion",
    es: "asiática",
  },
];

const BY_KEY = new Map(CUISINES.map((c) => [c.key, c]));
export const cuisineOf = (key: string | undefined) => (key ? BY_KEY.get(key) : undefined);

/** Words that make a cuisine word about places to eat. */
const EATING =
  /\b(restaurants?|places|spots|joints|shops|food|eater(?:y|ies)|cuisine|restaurantes?|comida|cocina|lugares|locales)\b/i;
const RANK_W =
  /\b(most|more|fewest|least|fewer|which|where|top|best|highest|lowest|m[aá]s|menos|cu[aá]l(?:es)?|d[oó]nde|qu[eé])\b|[¿]/i;
const VERSUS_W = /\b(than|vs\.?|versus|over|outnumber\w*|compared (?:to|with))\b|(?:^|\s)que\s/i;
const LOW_W = /\b(fewest|least|fewer|lowest|menos)\b/i;

/** The cuisines a question names, in the order it names them. */
export function cuisinesAsked(q: string): Cuisine[] {
  const eating = EATING.test(q);
  const hits = CUISINES.flatMap((c) => {
    const m = (c.food || eating ? c.words.exec(q) : null) ?? c.dish?.exec(q);
    return m ? [{ c, at: m.index, end: m.index + m[0].length }] : [];
  });
  // A name inside a longer one is that one: "Latin American" is not also American.
  const own = hits.filter(
    (h) => !hits.some((o) => o !== h && o.at <= h.at && o.end >= h.end && o.end - o.at > h.end - h.at),
  );
  return own.sort((a, b) => a.at - b.at).map((x) => x.c);
}

export type CuisineGrain = "zip" | "nta" | "borough";
/** The areas a question ranks, by its words: ZIP codes before boroughs before neighborhoods. */
const GRAIN_W: readonly (readonly [CuisineGrain, RegExp])[] = [
  ["zip", /\b(zip ?codes?|zips?|c[oó]digos? postal(?:es)?)\b/i],
  ["borough", /\b(boroughs?|condados?|municipios?)\b/i],
  ["nta", /\b(neighbou?rhoods?|areas?|parts? of (?:the )?(?:city|town)|barrios?|zonas?|vecindarios?)\b/i],
];
export type CuisineOrder = "most" | "fewest" | "vs";
export interface CuisineAsk {
  grain: CuisineGrain;
  order: CuisineOrder;
  a: string;
  b?: string;
}

/**
 * "Which ZIP code has more Japanese restaurants than pizza places", "neighborhoods with the most
 * taquerías": the areas ranked by a cuisine's restaurants, or by how far one outnumbers another.
 */
export function cuisineAsk(q: string): CuisineAsk | undefined {
  const named = cuisinesAsked(q);
  const a = named[0];
  if (!a || !RANK_W.test(q)) return undefined;
  const grain = GRAIN_W.find(([, re]) => re.test(q))?.[0];
  if (!grain) return undefined;
  const b = named[1];
  if (b && VERSUS_W.test(q)) return { grain, order: "vs", a: a.key, b: b.key };
  return { grain, order: LOW_W.test(q) ? "fewest" : "most", a: a.key };
}

/** The query category: "zip-vs-japanese-pizza", "nta-most-chinese" (the URL keeps letters, digits, - and _). */
export const cuisineCat = (x: CuisineAsk) => [x.grain, x.order, x.a, ...(x.b ? [x.b] : [])].join("-");

const GRAINS: readonly CuisineGrain[] = ["zip", "nta", "borough"];
const ORDERS: readonly CuisineOrder[] = ["most", "fewest", "vs"];

export function readCuisineCat(cat: string | undefined): CuisineAsk | undefined {
  const [g, o, a = "", b = ""] = (cat ?? "").split("-");
  const grain = GRAINS.find((x) => x === g);
  const order = ORDERS.find((x) => x === o);
  if (grain === undefined || order === undefined || !cuisineOf(a)) return undefined;
  if (order !== "vs") return { grain, order, a };
  return cuisineOf(b) ? { grain, order, a, b } : undefined;
}

/** A place with too few restaurants for "fewest" to mean anything. */
export const MIN_RESTAURANTS = 25;

export interface CuisineRanked {
  id: string;
  a: number;
  b: number;
  all: number;
}

const countOf = (file: CuisinesFile, key: string | undefined) => {
  const c = cuisineOf(key);
  const at = c ? file.cuisines.flatMap((l, i) => (c.label.test(l) ? [i] : [])) : [];
  return (row: number[]) => at.reduce((s, i) => s + (row[i] ?? 0), 0);
};

/**
 * The areas in order: most of a cuisine first; fewest first among places with at least
 * MIN_RESTAURANTS; or, for "A over B", the places where A outnumbers B, widest gap first.
 */
/** Every place at the ask's level (within a borough, when given) with both cuisines' counts and all its restaurants. */
export function placeCounts(file: CuisinesFile, x: CuisineAsk, borough?: string): CuisineRanked[] {
  const a = countOf(file, x.a);
  const b = countOf(file, x.b);
  const inBoro = (id: string) =>
    !borough ||
    x.grain === "borough" ||
    (x.grain === "zip" ? file.zip_boro[id] === borough : NTA_BORO[id.slice(0, 2)] === borough);
  return Object.entries(file[x.grain])
    .filter(([id]) => inBoro(id))
    .map(([id, row]) => ({ id, a: a(row), b: b(row), all: row.reduce((s, n) => s + n, 0) }));
}

export function rankCuisines(
  file: CuisinesFile,
  x: CuisineAsk,
  borough?: string,
): { rows: CuisineRanked[]; places: number } {
  const all = placeCounts(file, x, borough);
  if (x.order === "vs")
    return {
      rows: all.filter((r) => r.a > r.b).sort((p, q) => q.a - q.b - (p.a - p.b) || q.a - p.a),
      places: all.length,
    };
  if (x.order === "fewest") {
    const big = all.filter((r) => r.all >= MIN_RESTAURANTS);
    return { rows: big.sort((p, q) => p.a - q.a || q.all - p.all), places: big.length };
  }
  return { rows: all.filter((r) => r.a > 0).sort((p, q) => q.a - p.a || q.all - p.all), places: all.length };
}

/** The city's total for a cuisine. */
export const cityCount = (file: CuisinesFile, key: string | undefined) => countOf(file, key)(file.city);

const NTA_BORO: Record<string, string> = { MN: "36061", BX: "36005", BK: "36047", QN: "36081", SI: "36085" };
