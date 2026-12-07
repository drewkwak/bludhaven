// The local parser (UI plan, "Asking in plain words"): places, datasets, years and measure words,
// with no network. It turns a question into a QuerySpec-shaped patch of URL state; the parse line
// is then drawn from URL state, never from the question text.
import { MAX_SEL, type Lens, type Relation, type SetId, type Step, type ViewSearch } from "@bludhaven/schema";
import type { Places } from "./data";
import { isResidentialNta } from "./view";

export interface Parsed {
  /** A named set the question mentions, and how it relates to the measure ("rent around NYCHA"). */
  set?: SetId;
  rel?: Relation;
  /** "it", "them", "there": the question builds on the previous step. */
  refersBack?: boolean;
  patch: Partial<ViewSearch>;
  place?: {
    kind: "tract" | "nta" | "borough" | "address"; id: string; name: string; center: [number, number]; bin?: string; bbl?: string;
    /** Found by one word a few neighborhood names share ("Rockaways"), not by a whole name: a place known by its whole name wins. */
    loose?: boolean;
  };
  /** "Astoria vs Long Island City": two or more neighborhoods named with a compare word, as NTAs (at most 4). */
  compare?: { id: string; name: string; center: [number, number] }[];
  /**
   * Each neighborhood of a compare whole, as typed: "Astoria" is every NTA the city splits it into,
   * even when the compare's own entities (at most 4) can carry only each name's first part.
   */
  compareWhole?: { name: string; ids: string[] }[];
  /**
   * Every dataset (and category) the question names, in the order the word list ranks them: "rats,
   * noise and heat" names three. patch.layers holds the first; a question naming more stacks them all.
   */
  measures?: { dataset: string; cat?: string }[];
  understood: boolean;
}

/** A word for a dataset, and the category of it the word names, when it names one ("noise" is 311's Noise). */
export const DATASET_WORDS: [RegExp, string, string?][] = [
  // Before police and traffic words: "NYPD license plate readers" and "traffic cameras that read plates" are the cameras.
  [/ (flock|flock cameras?|flock safety|deflock|alpr|alprs|lpr|lprs|license ?plate (readers?|cameras?|scanners?)|plate (readers?|scanners?)|surveillance cameras?) /, "alpr"],
  [/ (shooting|shootings|gun|guns|(?:got|were|was|been|get|getting) shot) /, "shootings"],
  [/ (crime|crimes|felony|felonies|nypd|police|complaints? to police) /, "nypd"],
  [/ (arrest|arrests) /, "arrests"],
  [/ (crash|crashes|collision|collisions|traffic deaths?|pedestrian|cyclist) /, "collisions"],
  [/ (restaurant|restaurants|food safety|pizza|pizzeria|diner|deli|cafe|bakery|eatery|takeout|health grade|letter grade) /, "restaurants"],
  [/ (sale|sales|home prices?|property prices?|sold) /, "sales"],
  [/ (citi ?bike|bike share|bikes?(?! ?(lane|lanes|route|routes) )) /, "citibike"],
  [/ (subway|ridership|metro|train) /, "subway"],
  [/ (rat|rats|rodent|rodents) /, "rodents"],
  [/ (bed ?bugs?) /, "bedbugs"],
  [/ (tree|trees) /, "trees"],
  [/ (liquor|bars|alcohol) /, "liquor"],
  [/ (cannabis|dispensar(y|ies)|weed|marijuana) /, "cannabis"],
  [/ (child ?care|daycare) /, "childcare"],
  [/ (storefront|storefronts|vacant stores?|vacancies) /, "storefronts"],
  [/ (energy|emissions|ll84) /, "energy"],
  // Only the whole licenses set: a kind of business ("smoke shops", "laundromats") is one of DCWP's
  // categories, which Ask matches against the catalog's full list and draws as dots (ADR 0030, QA-166).
  [/ (licen[cs]es?|businesses) /, "dcwp"],
  [/ (eviction|evictions|evicted|marshal) /, "evictions"],
  // Affordable housing (the city's subsidized homes) by name only: "most affordable neighborhoods"
  // asks where rent is lowest, not where subsidized homes were built (Ask audit, Nov 30).
  [/ (affordable (housing|homes|units|apartments|lotter(y|ies))|housing new york|subsidi[sz]ed( housing| homes| units)?|income restricted) /, "affordable"],
  [/ (dob violations?|building violations?) /, "dobviol"],
  [/ (dob complaints?|building complaints?) /, "dobcomplaints"],
  [/ (violation|violations|hpd) /, "hpd"],
  [/ (litigation|litigations|housing court) /, "litigations"],
  [/ (certificates? of occupancy|new buildings?) /, "cofo"],
  [/ (permit|permits|construction|dob) /, "dob"],
  [/ (ambulance|ambulances|ems|medical emergenc(y|ies)) /, "ems"],
  [/ (noise|noisy|noisier|noisiest) /, "311x", "noise"],
  [/ (heat|hot water) /, "311x", "heat-hot-water"],
  [/ (illegal parking) /, "311x", "illegal-parking"],
  [/ (blocked driveway) /, "311x", "blocked-driveway"],
  [/ (311|complaint|complaints) /, "311x"],
  // Plain words for a topic, last so a named dataset wins: "is williamsburg safe" asks about crime.
  [/ (safe|safer|safest|unsafe|safety|dangerous|danger) /, "nypd"],
  [/ (loud|louder|loudest|quiet|quieter|quietest) /, "311x", "noise"],
  [/ (eat|eating|dining) /, "restaurants"],
];

/** What New Yorkers type, mapped to the names NTAs use. */
export const ALIASES: Record<string, string> = {
  "bed stuy": "bedford stuyvesant", bedstuy: "bedford stuyvesant", "bed-stuy": "bedford stuyvesant",
  wburg: "williamsburg", billyburg: "williamsburg", les: "lower east side", ues: "upper east side", uws: "upper west side",
  fidi: "financial district", "hells kitchen": "hell s kitchen", "hell's kitchen": "hell s kitchen", dumbo: "dumbo",
  "prospect lefferts": "prospect lefferts gardens", plg: "prospect lefferts gardens", lic: "long island city", "crown hts": "crown heights",
  "park slope": "park slope", "the village": "greenwich village", "east village": "east village", "west village": "west village",
  jfk: "john f kennedy international airport", "jfk airport": "john f kennedy international airport", "kennedy airport": "john f kennedy international airport",
  "midtown east": "east midtown",
  // Names said in Spanish, on English and Spanish pages alike.
  "el barrio": "east harlem", "spanish harlem": "east harlem", "barrio chino": "chinatown", loisaida: "lower east side",
  harlem: "harlem", "stuy town": "stuyvesant town", stuytown: "stuyvesant town", bk: "brooklyn", "the bronx": "bronx", "staten": "staten island", si: "staten island",
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

let ntaIndex: { key: string; id: string; name: string; part: string; center: [number, number] }[] | undefined;
// Built once per place list: a different list (another test's fixture) gets its own index.
let ntaIndexOf: Places["nta"] | undefined;
function ntas(p: Places) {
  if (!ntaIndex || ntaIndexOf !== p.nta) {
    ntaIndex = [];
    ntaIndexOf = p.nta;
    for (const [id, [name, , x, y]] of Object.entries(p.nta)) {
      // NTA names join neighborhoods with hyphens ("Bushwick (East)", "Fort Greene-Clinton Hill"); index each part too.
      // Each part also without its side ("Astoria (North)" and "Midtown South" are Astoria and Midtown),
      // so a name covers every NTA it is split into (place audit H).
      const split = name.split(/-(?=[A-Z])/);
      const bare = split.map((x) => x.replace(/\s*\([^)]*\)/g, "").replace(/\s+(North|South|East|West|Central)$/, "").trim());
      // "Old Astoria" is the oldest part of Astoria, so "Astoria" covers it too (QA-262).
      const parts = new Set([name, name.replace(/\s*\(.*\)/, ""), ...split, ...bare, ...bare.filter((x) => /^Old\s/.test(x)).map((x) => x.replace(/^Old\s+/, ""))]);
      for (const part of parts) if (part.length > 2) ntaIndex.push({ key: norm(part), id, name, part, center: [x, y] });
    }
    ntaIndex.sort((a, b) => b.key.length - a.key.length);
  }
  return ntaIndex;
}

/** Words of NTA names, each with the NTAs it appears in, per place list. */
let wordIndex: Map<string, string[]> | undefined;
let wordIndexOf: Places["nta"] | undefined;
/** A word in this many NTA names or more is a kind of place ("heights", "park"), not a place. */
const GENERIC_AT = 5;
// A word that names a kind of area ("by borough", "which council district") is the grain of the
// answer, never a place, though "Borough Park" and "Financial District" carry it in their names.
const AREA_UNIT = /^(borough|district|council|community|precinct|county|tract|division|section|zone|region)s?$/;

function sharedWord(s: string, p: Places): Parsed["place"] {
  if (!wordIndex || wordIndexOf !== p.nta) {
    wordIndex = new Map();
    wordIndexOf = p.nta;
    // Only the names of places where people live, and only their own words: a side in brackets
    // ("Sunset Park (Central)") is no name, and a park or an airport is found by its whole name, so
    // "Grand Central" is not Sunset Park and "Empire State Building" is not a state park (QA-219, QA-220).
    for (const [id, [name]] of Object.entries(p.nta)) {
      if (!isResidentialNta(id)) continue;
      for (const w of new Set(norm(name.replace(/\s*\([^)]*\)/g, "")).split(" "))) if (w.length >= 4) (wordIndex.get(w) ?? wordIndex.set(w, []).get(w)!).push(id);
    }
  }
  for (const typed of s.split(" ")) {
    if (typed.length < 5 || AREA_UNIT.test(typed)) continue;
    const ids = wordIndex.get(typed) ?? wordIndex.get(typed.replace(/s$/, ""));
    if (!ids || ids.length >= GENERIC_AT) continue;
    const all = [...ids].sort();
    const first = p.nta[all[0]!]!;
    return { kind: "nta", id: all.join("+"), name: all.length > 1 ? `${typed[0]!.toUpperCase()}${typed.slice(1)}` : first[0], center: [first[2], first[3]], loose: true };
  }
  return undefined;
}

/** "120 Broadway", "450 Grand St Brooklyn": a house number followed by a street. */
/** A ZIP code alone ("10001", "zip 10001", "ZIP code 10001"), which opens its page. */
/** A ZIP alone, as people type or paste it: "10001", "zip 10001", "11201-1234", "New York, NY 10017", "Brooklyn 11217". */
export const zipOnly = (text: string): string | undefined =>
  /^\s*(?:zip(?:\s*code)?:?\s*)?(?:(?:new york city|new york|nyc|manhattan|brooklyn|the bronx|bronx|queens|staten island)\s*,?\s*)?(?:ny\s*,?\s*)?(\d{5})(?:-\d{4})?\s*$/i.exec(text)?.[1];

/**
 * A New York City ZIP code with a topic ("11211 rent", "rent in 11211", "crime zip 10027"): the ZIP
 * and the question without it. A five-digit number before a street name ("11211 Bedford Ave") is an
 * address, not a ZIP; so is anything when the ZIP list (places.zip) doesn't have the number.
 */
export function zipTopic(text: string, zips: Record<string, unknown> | undefined, isAddress: (t: string) => boolean): { zip: string; rest: string } | undefined {
  const m = /(?:^|[\s,(])(?:zip(?:\s*code)?\s*)?(1[01]\d{3})(?=$|[\s,.?!)])/i.exec(text);
  if (!m) return undefined;
  const zip = m[1]!;
  if (zips ? !zips[zip] : !/^1(0[0-4]|1[0-6])/.test(zip)) return undefined;
  if (isAddress(text)) return undefined;
  const rest = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`
    .replace(/\b(in|for|at|around|near|of|by)\s*([,.?!]*)\s*$/i, "$2").replace(/\s+/g, " ").replace(/\s+([,.?!])/g, "$1").trim();
  return /[a-z]/i.test(rest) ? { zip, rest } : undefined;
}

export const looksLikeAddress = (text: string) => /^\s*\d+[a-z]?(-\d+)?\s+[a-z0-9]/i.test(text) && !/^\s*(19|20)\d{2}\b/.test(text);

/**
 * Addresses go to NYC's own geocoder (GeoSearch, the plan's fallback until the D1 index exists).
 * Only the typed address is sent; nothing about the session is.
 */
export async function geocode(text: string): Promise<Parsed["place"] | undefined> {
  return (await geocodeAll(text))[0]?.place;
}

export interface GeoCandidate { place: NonNullable<Parsed["place"]>; house?: string; street?: string; borough?: string }
/** Up to ten candidates from the city's geocoder, most likely first. It always answers, so check them (lib/addressMatch). */
export async function geocodeAll(text: string): Promise<GeoCandidate[]> {
  const u = new URL("https://geosearch.planninglabs.nyc/v2/search");
  u.searchParams.set("text", text.slice(0, 100));
  u.searchParams.set("size", "10");
  const r = await fetch(u, { signal: AbortSignal.timeout(5000) }).catch(() => undefined);
  if (!r?.ok) return [];
  type F = { geometry: { coordinates: [number, number] }; properties: { label: string; housenumber?: string; street?: string; borough?: string; addendum?: { pad?: { bbl?: string; bin?: string } } } };
  const fs = ((await r.json()) as { features?: F[] }).features ?? [];
  return fs.map((f) => {
    const pad = f.properties.addendum?.pad;
    return { house: f.properties.housenumber, street: f.properties.street, borough: f.properties.borough,
      place: { kind: "address" as const, id: f.properties.label, name: f.properties.label, center: f.geometry.coordinates,
        ...(pad?.bbl && /^[1-5]\d{9}$/.test(pad.bbl) ? { bbl: pad.bbl } : {}), ...(pad?.bin ? { bin: pad.bin } : {}) } };
  });
}

const KNOWN = new Set("the a an in of on at for to and or is are was were what whats where which how show me map by per with near around from since between vs versus did does do has have had my our this that it them there those these about all every city nyc new york five boroughs borough neighborhood neighborhoods area tract tracts zip zips please manhattan brooklyn queens bronx staten island".split(" "));
/** Words left after removing the place name and words the parser knows. */
function unknownWords(s: string, placeName: string): string[] {
  const p = ` ${norm(placeName)} `;
  return s.replace(p, " ").split(" ").filter((w) => w.length > 2 && !KNOWN.has(w) && !/^(19|20)\d\d$/.test(w) && !p.includes(` ${w} `));
}

/**
 * `here` is the place on screen (the selection, else the focus): "here", "my block" and "near me"
 * mean it. Without one, such a question goes to Ask, which reads the view.
 */
export function parseQuestion(text: string, places: Places | undefined, here?: Parsed["place"]): Parsed {
  let s = ` ${norm(text)} `;
  for (const [a, b] of Object.entries(ALIASES)) s = s.replace(` ${norm(a)} `, ` ${b} `);
  const patch: Partial<ViewSearch> = {};
  let understood = false;
  let lens: Lens | undefined;
  // Every form of a move ("rising", "has grown", "declines"), so "where is rent rising fastest" ranks the change.
  const MOVE = / (chang\w*|since|ris(?:e|es|en|ing)|rose|grew|grow\w*|increas\w*|climb\w*|jump\w*|soar\w*|fall\w*|fell|drop\w*|declin\w*|decreas\w*|up|down) /;
  const FALL = / (fall\w*|fell|drop\w*|declin\w*|decreas\w*) /;
  if (MOVE.test(s)) lens = "change";
  else if (/ (rent|rents|how much|cost|costs|median|amount|price|prices|expensive|cheap|cheapest|inexpensive) /.test(s) || / affordable (?!(housing|homes|units|apartments|lotter))/.test(s)) lens = "amount";
  if (lens) { patch.lens = lens; understood = true; }
  if (/ (nominal|not adjusted|without inflation) /.test(s)) { patch.dollars = "nominal"; understood = true; }
  else if (/ (inflation|real|adjusted) /.test(s)) patch.dollars = "real";
  const years = [...s.matchAll(/ (19|20)(\d{2})\b/g)].map((m) => Number(m[1]! + m[2]!));
  if (years.length) {
    understood = true;
    // A span names its start: "since 2016", "from 2016 to 2025", "between 2016 and 2025", "2016-2025" (the dash is a space by now).
    const span = / since | from | between /.test(s) || / (19|20)\d{2} (?:(?:to|through|thru|until|and) )?(19|20)\d{2} /.test(s);
    if (span || patch.lens === "change") {
      patch.from = Math.min(...years);
      if (years.length > 1) patch.year = Math.max(...years);
    } else patch.year = years[years.length - 1]!;
  }
  // A ranking word alone ("where do people get evicted the most") says nothing about what to rank,
  // so it counts as understood only alongside a measure or dataset word (checked below).
  // "Most affordable" and "least expensive" are the cheapest, whichever way the superlative points;
  // "noisiest" and "quietest" rank noise the way the word says.
  if (/ (most|more) (affordable|inexpensive|reasonabl\w*) | (least|less) expensive /.test(s)) patch.rank = "bottom";
  else if (/ (most|highest|biggest|largest|fastest|top|priciest|expensive|most expensive|noisiest|loudest|worst|dirtiest|most dangerous) /.test(s)) patch.rank = "top";
  else if (/ (least|fewest|lowest|smallest|slowest|bottom|cheapest|cheap|fell|quietest|safest|cleanest) /.test(s) || / affordable (?!(housing|homes|units|apartments|lotter))/.test(s)) patch.rank = "bottom";
  // "Where are there less rats": the comparative asks the same ranking as "least" (QA-466).
  if (!patch.rank && / where (?:are|is) there (?:less|fewer) /.test(s)) patch.rank = "bottom";
  if (!patch.rank && / where (?:are|is) there more (?!than )/.test(s)) patch.rank = "top";
  // "Falling fastest" ranks the largest falls first.
  if (patch.rank === "top" && FALL.test(s) && !/ (ris(?:e|es|en|ing)|rose|grew|grow\w*|increas\w*) /.test(s)) patch.rank = "bottom";
  if (MOVE.test(s) && / (ris(?:e|es|en|ing)|rose|grew|increas\w*|chang\w*|fell|fall\w*|drop\w*|declin\w*) /.test(s) && patch.rank && !patch.from) patch.lens = "change";
  if (/ (3d|relief|extrude|height) /.test(s)) { patch.relief = true; understood = true; }
  else if (/ (flat|2d) /.test(s)) patch.relief = false;
  // Dataset words: the first match turns that dataset on as an overlay.
  // Asked with rent, the dataset rides as rings over rent; asked alone, it colors the map itself.
  const withRent = / (rent|rents|rental) (?!stabili|regulated )/.test(s);
  for (const [re, ds, cat] of DATASET_WORDS)
    if (re.test(s)) { patch.layers = withRent ? ["rent", ds, "boro"] : [ds, "boro"]; if (cat) patch.cat = cat; understood = true; break; }
  // Every measure named, each word read once: "noise complaints" is 311's noise, not also all of 311.
  const measures: { dataset: string; cat?: string }[] = [];
  let rest = s;
  for (const [re, ds, cat] of DATASET_WORDS) {
    // A record word right after a measure is that measure's ("rat complaints" is rats, not also 311).
    const g = new RegExp(`(?:${re.source})(?:\\s*(?:complaints?|reports?|requests?|calls?|cases?)(?= ))?`, "g");
    if (!g.test(rest)) continue;
    rest = rest.replace(g, "  ");
    if (!measures.some((m) => m.dataset === ds && (m.cat === cat || !cat))) measures.push(cat ? { dataset: ds, cat } : { dataset: ds });
  }
  // "Is rent going up", "where is rent rising fastest": now, so the change over the last two
  // five-year survey periods that don't overlap (2015–19 to 2020–24), not since the first on file
  // (Ask audit, Nov 30). The survey runs about two years behind, so its latest period ends then.
  if (patch.lens === "change" && !patch.layers?.length && !patch.from && !/ since | from | ever | over the (years|decades?) /.test(s)
    && / (going (up|down)|ris(es|ing)|climbing|increasing|falling|dropping|declining|lately|recently|these days|now) /.test(s))
    patch.from = new Date().getFullYear() - 7;
  // A dataset named both whole and by a category is the category.
  const named = measures.filter((m) => m.cat || !measures.some((x) => x.dataset === m.dataset && x.cat));
  const catWord = / (felony|felonies|misdemeanors?|violations?) /.exec(s);
  // "Bedbugs" means units reported with bedbugs: the filing count mostly counts buildings saying none (QA-122).
  if (patch.layers?.includes("bedbugs")) patch.cat = "infested_units";
  if (patch.layers?.includes("nypd") && catWord) patch.cat = catWord[1]!.startsWith("fel") ? "felony" : catWord[1]!.startsWith("misd") ? "misdemeanor" : "violation";
  // "cheapest neighborhood in Manhattan" ranks neighborhoods; "rents in my neighborhood" doesn't.
  if (/ (neighborhood|neighbourhood|nta)s? /.test(s) && (!/ in /.test(s) || / (neighborhood|neighbourhood|nta)s? (in|of|across) /.test(s))) patch.level = "nta";
  else if (/ (zip|zips|zipcode|zip code) /.test(s)) patch.level = "zip";
  else if (/ tracts? /.test(s)) patch.level = "tract";

  let place: Parsed["place"];
  if (places) {
    const tract = /\btract (\d{1,4}(?:\.\d{2})?)\b/.exec(s);
    for (const [id, [name, x, y]] of Object.entries(places.borough))
      if (s.includes(` ${norm(name)} `) || (name === "Manhattan" && / (manhattan|the city) /.test(s)))
        place = { kind: "borough", id, name, center: [x, y] };
    for (const n of ntas(places))
      if (s.includes(` ${n.key} `)) {
        // A neighborhood split into several NTAs ("Bedford-Stuyvesant (East)" and "(West)") focuses on all of them.
        const all = [...new Set(ntas(places).filter((m) => m.key === n.key).map((m) => m.id))].sort();
        // Named by the words that matched ("Astoria", "Midtown"), not by the first NTA's full name.
        const name = all.length > 1 ? n.part.replace(/\s*\(.*\)$/, "") : n.name;
        place = { kind: "nta", id: all.join("+"), name, center: n.center };
        break;
      }
    // A name no NTA is called by, but that a few NTA names share as a word ("the Rockaways"): all of
    // them, homes first. A word many names share ("heights", "park") names no place (place audit I).
    if (!place) {
      const hit = sharedWord(s, places);
      if (hit) place = hit;
    }
    if (tract) {
      const want = `Census tract ${tract[1]}`;
      const hits = Object.entries(places.tract).filter(([, t]) => t[0] === want && (!place || place.kind !== "borough" || t[2] === place.name));
      if (hits[0]) {
        const [id, t] = hits[0];
        place = { kind: "tract", id, name: `${t[0]}, ${t[2]}`, center: [t[3], t[4]] };
      }
    }
    if (place) understood = true;
  }
  let set: SetId | undefined;
  if (/ (nycha|public housing|housing projects|the projects|projects) /.test(s)) set = "nycha";
  let rel: Relation | undefined;
  // "Is Bushwick safer than Greenpoint", "more expensive than": a comparative names a compare too.
  // "Which is safer, Williamsburg or Bushwick": two places joined by "or" under a comparative or a
  // "which" ask to choose between them; kept a compare only when both are found (below).
  const either = / or /.test(s) && / (which|whichever|better|worse|more|less|[a-z]{3,}er) /.test(s);
  const compared = / (compare|compared|vs|versus) | (?:[a-z]+er|more [a-z]+|less [a-z]+) than /.test(s);
  if (compared || either) rel = "compare";
  else if (/ (outside|away from|far from|not near) /.test(s)) rel = "outside";
  else if (/ (inside|within|in nycha|on nycha) /.test(s) && set) rel = "inside";
  else if (/ (around|near|nearby|next to|surrounding|close to|by) /.test(s)) rel = "around";
  let compare: Parsed["compare"];
  let compareWhole: Parsed["compareWhole"];
  if (rel === "compare" && places && !set) {
    // Longest names first, each matched once and blanked out so "east harlem" doesn't also read as "harlem".
    let rest = s;
    const found: { id: string; name: string; center: [number, number]; at: number; part: string }[][] = [];
    for (const n of ntas(places)) {
      const at = rest.indexOf(` ${n.key} `);
      if (at < 0) continue;
      rest = rest.slice(0, at) + " " + "_".repeat(n.key.length) + " " + rest.slice(at + n.key.length + 2);
      const ids = [...new Set(ntas(places).filter((m) => m.key === n.key).map((m) => m.id))].sort();
      found.push(ids.map((id) => ({ id, name: places.nta[id]![0], center: [places.nta[id]![2], places.nta[id]![3]] as [number, number], at, part: n.part })));
    }
    if (found.length >= 2) {
      found.sort((a, b) => a[0]!.at - b[0]!.at);
      // A neighborhood split into several NTAs brings all its parts while they fit in a selection;
      // otherwise each name brings its first part, which its column names exactly.
      const all = found.flat();
      const pick = all.length <= MAX_SEL ? all : found.map((g) => g[0]!).slice(0, 4);
      compare = [...new Map(pick.map((x) => [x.id, { id: x.id, name: x.name, center: x.center }])).values()];
      if (compare.length < 2) compare = undefined;
      else compareWhole = found.slice(0, 4).map((g) => ({ name: g[0]!.part, ids: g.map((x) => x.id) }));
    }
  }
  // "Rats or mice near Bushwick": an "or" that doesn't join two places is no compare.
  if (rel === "compare" && !compared && !compare)
    rel = / (outside|away from|far from|not near) /.test(s) ? "outside" : / (inside|within|in nycha|on nycha) /.test(s) && set ? "inside" : / (around|near|nearby|next to|surrounding|close to|by) /.test(s) ? "around" : undefined;
  const refersBack = / (it|them|there|those|these|that) /.test(s);
  if (set || (rel && refersBack)) understood = true;
  // Words the parser doesn't know ("evicted", "pizza", "landlords") with a place but no measure go to
  // Ask rather than quietly showing rent: a measure or dataset must be named, or the question must be
  // only a place ("bushwick").
  const measured = !!lens || !!patch.layers || !!set;
  if (patch.rank && !measured) understood = false;
  // Even one: "smokeshops in bed stuy" is about smoke shops, not the place's rent (Nov 30).
  if (place && !measured && unknownWords(s, place.name).length > 0) understood = false;
  // "Here", "near me", "my block": the place is the one on screen, which the parser can't see, so Ask
  // reads it from the view (QA-146: "highest noise complaints here" ranked the whole city).
  if (!place && / (here|near me|around me|nearby|(this|my|our) (block|street|area|tract|neighborhood|neighbourhood|building|zip|corner)) /.test(s)) {
    if (here && measured) {
      place = here;
      // A ranking inside one tract has nothing to rank: rank its neighborhood's tracts (QA-146).
      const t = here.kind === "tract" ? places?.tract[here.id] : undefined;
      const n = t ? places?.nta[t[1]] : undefined;
      if (patch.rank && t && n) place = { kind: "nta", id: t[1], name: n[0], center: [n[2], n[3]] };
      understood = true;
    } else understood = false;
  }
  const crimeCat = catWord ? (catWord[1]!.startsWith("fel") ? "felony" : catWord[1]!.startsWith("misd") ? "misdemeanor" : "violation") : undefined;
  for (const m of named) if (m.dataset === "nypd" && !m.cat && crimeCat) m.cat = crimeCat;
  if (compare) understood = true;
  return { patch, place, compare, ...(compareWhole ? { compareWhole } : {}), understood, set, rel, refersBack, ...(named.length > 1 ? { measures: named } : {}) };
}

/** The next question stack: start a new one, or build on the current one. */
export function nextSteps(p: Parsed, current: Step[], mentionsRent: boolean): Step[] | undefined {
  const lastSet = [...current].map((s, i) => [s, i] as const).reverse().find(([s]) => s.kind === "set");
  if (p.set && !p.rel && !mentionsRent) return [{ kind: "set", set: p.set }];
  if (p.rel || (p.set && mentionsRent)) {
    let base = current;
    let ref = lastSet?.[1];
    if (p.set && (!lastSet || (lastSet[0].kind === "set" && lastSet[0].set !== p.set))) {
      base = [{ kind: "set", set: p.set }];
      ref = 0;
    }
    if (ref === undefined) return undefined;
    return [...base.slice(0, 5), { kind: "measure", measure: "rent", rel: p.rel ?? "around", ref }];
  }
  return undefined;
}

/** Words after "in" that are not a place: "my area", "the city", "2024", "the last 30 days", "general". */
// After "in", a way to cut or show the answer rather than a place: "in ethnic demographic", "in
// racial terms", "in percent", "in a table", "in detail", "in order".
const NOT_A_PLACE =
  /^(?:my|our|this|that|these|those|here|there|the (?:city|five boroughs|area)|nyc|new york(?: city)?|the past|(?:the )?(?:last|past|previous|prior|recent|few|couple)\b|recent\w*|general|total|all|\d|(?:(?:the|a|an|their|its)\s+)?(?:ethnic\w*|racial\w*|races?|demographic\w*|terms?|percent\w*|proportion\w*|per (?:capita|person|resident)\w*|detail\w*|order|rank\w*|a? ?(?:list|table|chart|graph)s?|numbers?|aggregate|summary|short|brief|plain (?:english|words))\b)/i;
/**
 * The place a question names that no place matched ("rats in Narnia"): the map then shows the whole
 * city, and the note says so rather than falling back silently (place audit I).
 */
export function unknownPlace(text: string, p: Parsed): string | undefined {
  if (p.place || p.compare) return undefined;
  return trailingPlace(text)?.name;
}
/**
 * The name a question ends on after "in", "near", "around", "close to", "next to" or "outside"
 * ("rats near Grand Central"), and the question without it ("rats"); undefined when that is no name.
 */
export function trailingPlace(text: string): { name: string; rest: string; by: string } | undefined {
  const t = text.trim();
  // The name may close a clause rather than the question: "what's being built near the Empire State
  // Building, will there be construction noise" (QA-251). The words after the comma stay in the question.
  const m = /\b(in|near|around|close to|next to|outside)\s+([a-z][a-z0-9' .&-]{1,60}?)\s*(?:[,;?!]+\s*([^]*?))?[?.!]*$/i.exec(t);
  const name = m?.[2]?.trim();
  if (!m || !name || NOT_A_PLACE.test(name) || !/[a-z]{2}/i.test(name)) return undefined;
  const after = m[3]?.trim() ?? "";
  return { name, rest: [t.slice(0, m.index).replace(/[\s,]+$/, ""), after].filter(Boolean).join(", "), by: m[1]!.toLowerCase() };
}

/** The neighborhoods a compare names, each whole, when they hold every selected NTA; else undefined. */
export function wholeOf(q: string, places: Places, ids: readonly string[]): { name: string; ids: string[] }[] | undefined {
  const whole = parseQuestion(q, places).compareWhole;
  return whole && whole.length >= 2 && ids.every((id) => whole.some((g) => g.ids.includes(id))) ? whole : undefined;
}
