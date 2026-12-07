// The built-in answers the page has for a question, described in plain words for Ask to choose
// among (AskRequest.fits). Each built-in answer is found by words; Ask then checks which one, if any,
// answers what was asked, so a word shared with another subject ("heat") never decides the answer.
import { DATASET_INDEX, LAYER_INFO } from "@bludhaven/catalog";
import type { EntityRef, Query } from "@bludhaven/schema";
import { BUILDING_LANES } from "@bludhaven/schema/building";
import type { Decision } from "../features/search/route";
import { answersWhen, timeAsked } from "./askFit";
import { readCat } from "./subwayCrime";
import { cuisineOf, readCuisineCat } from "./cuisines";
import { indicatorName } from "./health";

/**
 * A built-in answer offered to Ask: its description, whether the quick word check (lib/askFit)
 * finds it fits, and what showing it does.
 */
export interface BuiltIn {
  words: string;
  ok: boolean;
  /** It shows counts over time (years, a series), so it can answer "which year" or "when". */
  overTime: boolean;
  /**
   * The map's own reading of the words (a layer, a ranking), found when the answer panel has its
   * own answer too. Offered only when the panel's answer fails the word check: the panel's answer is
   * the narrower one ("buildings with the most violations" against "places by violations").
   */
  reading?: boolean;
  show: () => void;
}

/**
 * The built-in answers worth offering for a question. One about places never answers "which year
 * had the most" or "when", whatever its subject, so it isn't offered for one. Nor is one that fails
 * the quick word check (lib/askFit): an index never answers a question that counts complaints, so
 * it isn't left to a close call. And the map's own reading goes only when the panel has no answer
 * that passes.
 */
export const offered = <T extends { overTime: boolean; ok?: boolean; reading?: boolean }>(
  q: string,
  list: T[],
): T[] => {
  const fit = timeAsked(q) ? list.filter((b) => b.overTime) : list;
  const good = fit.filter((b) => b.ok !== false);
  return good.some((b) => !b.reading) ? good.filter((b) => !b.reading) : good;
};

/** Codes inside a few sets whose meaning their id doesn't say. */
const CAT_WORDS: Record<string, string> = {
  hvi: "Heat Vulnerability Index (summer heat health risk)",
  pm25: "fine particle air pollution",
  no2: "nitrogen dioxide air pollution",
  o3: "ozone",
  walk: "walkability",
  season: "cheapest month of the year to rent",
  night: "at night (10 pm to 7 am) against by day, by hour",
  day: "by day (7 am to 10 pm; mornings and afternoons) against at night, by hour",
  felony: "felonies",
  shootings: "shooting incidents",
  arrests: "arrests",
  "complaints-f": "felony complaints",
  heat: "heat and hot water complaints",
  open: "open HPD housing violations",
};

const nameOf = (id: string) =>
  (LAYER_INFO as Record<string, { name: string } | undefined>)[id]?.name ??
  DATASET_INDEX.find((d) => d.id === id)?.name ??
  id;

/** "311 service requests by type (heat hot water)", "Air quality and heat vulnerability (Heat Vulnerability Index…)". */
export function measureWords(dataset: string, cat?: string): string {
  const base = nameOf(dataset);
  if (!cat) return base;
  const words = CAT_WORDS[cat] ?? (/[a-z]{3}/i.test(cat) ? cat.replace(/^[\w-]+\./, "").replace(/[-_.]+/g, " ") : "");
  return words ? `${base} (${words})` : base;
}

/** Built-in answers whose panel says more than a ranking: what each one shows, in the words people ask with. */
const PANEL_WORDS: Record<string, (where: string) => string> = {
  "rentstab:units": (where) => `How many rent-stabilized apartments are on tax bills${where}: the count, its change since the first year on file, and the neighborhoods with the most`,
  "rentstab:lost": () => "Where rent-stabilized apartments are disappearing: neighborhoods and buildings by stabilized units lost on tax bills since the first year on file",
};

/** The subway crime ranking (lib/subwayCrime): by station complex or by line, never by neighborhood. */
function subwayCrimeWords(cat: string | undefined): string {
  const { grain, order, kind } = readCat(cat);
  const what = kind === "violent" ? "violent felonies (murder, rape, robbery, felony assault)" : "NYPD's seven major felonies";
  const units = grain === "line" ? "subway lines (each line's stations together)" : "subway stations (station complexes)";
  const how = { count: "most first, by count", rate: "highest first, per million rides", low: "fewest first, per million rides (safest)" }[order];
  return `Ranks ${units} by ${what} reported in the subway, latest full year, ${how}`;
}

/** Restaurants by cuisine (lib/cuisines): areas by how many serve a cuisine, or where one outnumbers another. */
function cuisineWords(cat: string | undefined, where: string): string {
  const x = readCuisineCat(cat);
  if (!x) return "Restaurants by cuisine";
  const units = { zip: "ZIP codes", nta: "neighborhoods", borough: "boroughs" }[x.grain];
  const a = cuisineOf(x.a)?.en ?? x.a;
  const src = "open restaurants by the cuisine the health department lists for each, one per restaurant";
  if (x.order === "vs") return `Lists ${units}${where} where ${a} restaurants outnumber ${cuisineOf(x.b)?.en ?? x.b} restaurants, biggest gap first, with both counts (${src})`;
  return `Ranks ${units}${where} by how many ${a} restaurants they have, ${x.order === "fewest" ? "fewest" : "most"} first (${src})`;
}

const KIND: Record<string, string> = {
  nta: "neighborhoods",
  tract: "census tracts",
  zip: "ZIP codes",
  borough: "boroughs",
  lot: "buildings",
  city: "the city",
  precinct: "police precincts",
};

/** A built-in answer of the panel kind (lib/askLocal) in plain words. `name` names a place by its ref. */
/**
 * Built-in answers that read two things named in one question themselves ("more Japanese
 * restaurants than pizza"): stacking words don't take the question away from them.
 */
const READS_BOTH = new Set(["cuisines"]);
export const readsBoth = (x: Query) => x.measures.some((m) => "dataset" in m && READS_BOTH.has(m.dataset));

/** Whether a built-in answer of the panel kind shows counts over time. */
export const queryOverTime = (x: Query) => answersWhen(x);

/**
 * How a built-in answer names its places for Ask. A building is the address asked, else the one on
 * screen. An area answer to a question about an address is that address's area: otherwise Ask reads
 * "is it noisy around 350 5th Ave" as about one building and passes over the neighborhood's answer (QA-381).
 */
export function entityNamer(typed: string | undefined, onScreen: string | undefined, ntaName: (id: string) => string | undefined) {
  const around = (x: string) => (typed ? `${x} (the area around ${typed})` : x);
  return (e: EntityRef): string | undefined => {
    if (e.kind === "lot") return typed ?? onScreen;
    const n = e.kind === "nta" ? ntaName(e.id) : undefined;
    if (n) return around(n);
    if (e.kind === "tract" && typed) return `the census tract around ${typed}`;
    if (e.kind === "borough") return BOROUGHS[e.id];
    return undefined;
  };
}

/** "per resident (per capita)": a rate's denominator, so a question asking per person sees the answer is one. */
function perWords(x: Query): string {
  if (x.norm.kind !== "per" || x.norm.denominator === "none") return "";
  const d = x.norm.denominator.replace(/s$/, "");
  return d === "resident" ? " per resident (per capita)" : ` per ${d}`;
}

/** Rankings whose rows aren't neighborhoods: what each one ranks, so Ask offers it for the unit asked. */
const RANKED_UNITS: Record<string, string> = {
  precincts: "police precincts (NYPD precincts)",
  intersections: "street intersections",
};

const BOROUGHS: Record<string, string> = { "36061": "Manhattan", "36005": "the Bronx", "36047": "Brooklyn", "36081": "Queens", "36085": "Staten Island" };

/** What one building's own answers show (features/place/QueryPanel), by their set and category. */
function lotRecordWords(dataset: string, cat: string | undefined): string | undefined {
  if (dataset === "transit" && cat === "near") return "The nearest subway to one building: entrance, stations on foot and lines";
  if (dataset !== "buildings" || !cat) return undefined;
  if (cat.startsWith("lane-")) {
    const lane = BUILDING_LANES.find((l) => l.key === cat.slice(5));
    return `One building's ${lane ? lane.label : cat.slice(5)}, year by year, against its block`;
  }
  return {
    rats: "Rat inspections on one building's block: the building's own and its neighbors', where rats were found",
    work: "Construction filings and permits on one building's block",
    heat: "Heat and hot water complaints at one building, by heat season",
    verdict: "A verdict on one building: whether it is a good building to live in, and its red flags",
    owner: "Who owns one building",
    sale: "When one building last sold, and for how much",
    open: "One building's open housing violations",
  }[cat];
}

/** What a list of places shows (features/place/KindPlaces, the restaurant list), by its set and category. */
function placeListWords(dataset: string, cat: string | undefined): string | undefined {
  if (dataset === "kinds" && cat) return `Every ${cat.replace(/^[^-]+-/, "").replace(/[-_]+/g, " ")} (a kind of place)`;
  if (dataset !== "restaurants") return undefined;
  return {
    all: "Restaurants, each with its latest inspection grade",
    closed: "Restaurants the city closed after an inspection",
    best: "Restaurants with the best inspection grades",
    pests: "Restaurants cited for rats, mice or roaches",
    failing: "Restaurants with failing inspections",
  }[cat ?? "all"];
}

export function describeQuery(x: Query, name: (e: EntityRef) => string | undefined = () => undefined): string {
  const ms = x.measures.map((m) => ("preset" in m ? "every dataset" : measureWords(m.dataset, m.cat)));
  const what = ms.join(" and ");
  const places = x.entities
    .filter((e) => e.kind !== "city")
    .map((e) => name(e) ?? `a ${KIND[e.kind]?.replace(/s$/, "") ?? e.kind}`);
  const where = places.length ? ` in ${places.join(", ")}` : " across the city";
  const m0 = x.measures[0];
  const panel = m0 && "dataset" in m0 ? PANEL_WORDS[`${m0.dataset}:${m0.cat ?? ""}`] : undefined;
  if (panel) return panel(where);
  const health = m0 && "dataset" in m0 && m0.dataset === "ehdp" && m0.cat ? indicatorName(Number(m0.cat.split("-")[0])) : undefined;
  if (health) return `Ranks community districts${where} by ${health} (Health Department), ${m0 && "cat" in m0 && m0.cat?.endsWith("-low") ? "lowest" : "highest"} first, latest year, against the city rate`;
  if (m0 && "dataset" in m0 && m0.dataset === "subwaycrime") return subwayCrimeWords(m0.cat);
  if (m0 && "dataset" in m0 && m0.dataset === "cuisines") return cuisineWords(m0.cat, places.length ? ` in ${places.join(", ")}` : "");
  switch (x.op) {
    case "rank": {
      const lots = x.measures.some((m) => "dataset" in m && (m.dataset === "landlords" || m.dataset === "buildings"));
      const scope = places.length ? ` in ${places.join(", ")}` : "";
      return lots
        ? `Lists individual buildings or landlords${scope} with the most ${what}, latest year`
        : `Ranks ${RANKED_UNITS[m0 && "dataset" in m0 ? m0.dataset : ""] ?? "neighborhoods"}${scope} by ${what}${perWords(x)}, latest year (which places have the most; not years, not individual buildings)`;
    }
    case "compare":
      if (x.measures.some((m) => "preset" in m))
        return `${places.join(" against ") || "Places"} side by side on everything we hold: rent, safety, upkeep, rats, noise`;
      return x.entities.some((e) => e.kind === "city")
        ? `How ${places.join(" and ") || "a place"} compares with the city on ${what}: more or less than typical${x.norm.kind === "per" && x.norm.denominator !== "none" ? ` per ${x.norm.denominator.replace(/s$/, "")}` : ""}`
        : `${places.join(" against ") || "Places"} side by side on ${what}`;
    case "trend":
      return x.time.kind === "span" && x.time.to === (x.time.from ?? 0) + 1
        ? `${what} this year to date against last year${where}`
        : `${what} year by year${where}`;
    case "profile":
      return `Everything known about ${places[0] ?? "a place"}: a profile across datasets`;
    case "records": {
      // One building's own answer says what it answers, at the address asked, as its panel does.
      const m = x.measures[0];
      const lot = x.entities.length === 1 && x.entities[0]!.kind === "lot" ? x.entities[0]! : undefined;
      const said = lot && m && "dataset" in m ? lotRecordWords(m.dataset, m.cat) : undefined;
      if (said) return `${said}${name(lot!) ? ` at ${name(lot!)}` : ""}`;
      const places = m && "dataset" in m ? placeListWords(m.dataset, m.cat) : undefined;
      if (places) return `${places}${where}, as numbered dots on the map`;
      return `A list of ${what} records${where}`;
    }
    case "relate":
      return `${what} set against each other, place by place`;
    default:
      return `A map of ${what}${where}`;
  }
}

/**
 * "Which year had the most noise complaints": the words find a ranking of places, and the same
 * counts year by year answer it. A ranking of a citywide or borough measure becomes its yearly
 * series there; one of buildings or landlords has none, so it stays as it is.
 */
export function overTimeOf(x: Query): Query | undefined {
  if (x.op !== "rank") return undefined;
  if (x.measures.some((m) => "preset" in m || m.dataset === "buildings" || m.dataset === "landlords")) return undefined;
  const where = x.entities.find((e) => e.kind === "borough" || e.kind === "city");
  return {
    op: "trend",
    entities: [where ?? { kind: "city", id: "nyc" }],
    time: { kind: "series" },
    norm: { kind: "raw" },
    measures: x.measures,
  };
}

/** What each section of a building's page answers (lib/lotSection, lib/askLocal's hrefs). */
const BUILDING_SECTION = new Map<string, string>([
  ["home-report", "One building's report: its problems, violations, owner and history"],
  ["sunlight", "One building's sunlight: hours of direct sun through the year, a 3D sun view, and what new buildings nearby would block"],
  ["then", "One building through history: city aerial photos by year and old tax photos"],
  ["subway", "One building's subway: nearest stations, lines, next trains, elevators and delays"],
  ["utilities", "One building's internet providers and energy grade"],
  ["network", "Who owns one building, and the owner's other buildings"],
  ["sales", "One building's sales: when it sold and for how much"],
  ["stabilized", "Whether one building has rent-stabilized apartments"],
  ["block", "One building's block: the buildings next door and their problems"],
  ["strip", "One building's violations, complaints, evictions, permits and court cases"],
]);
/** What the home view of one address answers, led by the part asked about (/compare?at=). */
const HOME_VIEW: Record<string, string> = {
  "": "What surrounds one address: flood risk, schools, the nearest subway, noise and safety",
  flood: "One address's flood risk: flood zones, storm surge and sea level rise maps",
  schools: "One address's zoned public schools",
  noise: "Noise around one address: 311 noise complaints nearby",
  safety: "Safety around one address: crime nearby",
};

/** A built-in answer that opens a page or a map view, in plain words. */
export function describeHref(href: string): string {
  const u = new URL(href, "http://x");
  const path = u.pathname;
  if (path.startsWith("/benefits"))
    return "The benefits checkup: which assistance programs a household may qualify for and how to apply";
  if (path.startsWith("/restaurant-grades"))
    return "How NYC grades restaurants: the score bands, when a letter is given, and what violation codes mean";
  if (path.startsWith("/s/")) return `A study: ${path.slice(3).replace(/-/g, " ")}`;
  // A building page opened at one section answers what that section shows, about the address asked:
  // "how much sun does 350 5th Ave get" is the Sunlight section, not a list of the building's problems.
  const asked = u.searchParams.get("a") ?? u.searchParams.get("n") ?? undefined;
  const at = asked ? ` at ${asked.split("|").filter(Boolean).join(" and ")}` : "";
  if (path.startsWith("/b/")) return `${BUILDING_SECTION.get(u.hash.slice(1)) ?? BUILDING_SECTION.get("home-report")}${at}`;
  if (path.startsWith("/compare")) return `${HOME_VIEW[u.searchParams.get("at") ?? ""] ?? HOME_VIEW[""]}${at}`;
  if (path.startsWith("/z/")) return "A ZIP code's page";
  if (path.startsWith("/biz/")) return "A business's page";
  const layers = (u.searchParams.get("layers") ?? "").split(",").filter((l) => l && l !== "boro");
  if (layers.includes("asp")) return "A map of alternate side parking and street cleaning rules at a spot";
  if (layers.includes("help")) {
    const kinds = new URLSearchParams(u.hash.slice(1)).get("hk");
    return `A map of free help nearby (${kinds ? kinds.replace(/,/g, ", ") : "food, shelter, health, legal aid, Wi-Fi, restrooms"})`;
  }
  if (layers.includes("restrooms")) return "A map of public restrooms nearby";
  if (layers.some((l) => /subway/.test(l))) return "A subway station with its next trains";
  if (layers.length)
    return viewWords(
      {
        layers,
        cat: u.searchParams.get("cat") ?? undefined,
        rank: u.searchParams.get("rank") ?? undefined,
        lens: u.searchParams.get("lens") ?? undefined,
      },
      undefined,
    );
  return `A page of the site (${path})`;
}

/** A map view (layers, a category, a rank or a change lens) at a place, in plain words. */
export function viewWords(
  p: { layers?: string[]; cat?: string; rank?: string; lens?: string; level?: string },
  place: string | undefined,
): string {
  const layers = (p.layers ?? []).filter((l) => l !== "boro");
  const what = layers.length
    ? layers.map((l, i) => measureWords(l, i === 0 ? p.cat : undefined)).join(" and ")
    : "median rent";
  const where = place ? ` in ${place}` : " across the city";
  if (p.rank)
    return `Ranks neighborhoods by ${what}${where}, ${p.rank === "bottom" ? "lowest" : "highest"} first, latest year (which places; not years, not individual buildings)`;
  if (p.lens === "change") return `A map of how ${what} changed${where}`;
  return `A map of ${what}${where}, latest year`;
}

/** The search box's own answer to a question (features/search/route), in plain words, and whether the word check finds it fits. */
export function describeDecision(d: Decision, text: string): { words: string; ok: boolean; overTime: boolean } {
  const when = timeAsked(text);
  switch (d.do) {
    case "page":
      return { words: describeHref(d.href), ok: !when, overTime: false };
    case "place": {
      const t = d.patch?.lens === "change";
      return { words: viewWords(d.patch ?? {}, d.place.name), ok: !when || t, overTime: t };
    }
    case "nav":
    case "stack": {
      const t = d.patch.lens === "change";
      return { words: viewWords(d.patch, undefined), ok: !when || t, overTime: t };
    }
    case "people":
      return {
        words: "Who lives in a place: census race, ancestry and origin, one five-year estimate",
        ok: !when,
        overTime: false,
      };
    default:
      return { words: "An answer from the search", ok: false, overTime: false };
  }
}
