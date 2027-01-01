// Questions Ask answers from the screen and the address index, with no model call (ADR 0015):
// a building named by its address, "this building" when one is on screen, and two addresses to
// compare. Each becomes a query on lot entities (`op=profile&e=lot:…&m=@home`, or `op=compare`).
// One building opens its own page at the section that answers, or the home view for its surroundings.
import { THEN, homeViewAt, lotSection } from "./lotSection";
import { m as msg } from "../paraglide/messages.js";
import { lineAsked } from "./subwayLine";
import { yearRangeOf } from "./yearRange";
import { hateAsked, hateQuery } from "./hate";
import { birthAsked, birthQuery, withoutCountry } from "./birthplace";
import { cuisineAsk, cuisineCat } from "./cuisines";
import { MAX_SEL, serializeQuery, type EntityRef, type MeasureRef, type Query, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { bblOfAddress, boroughsOfAddress, networkOfLot } from "./building";
import { asksProfile, profileEntity, profileQuery, profileQuestion } from "./profile";
import { perHomeAsked, topLotsAsked } from "./topLots";
import { catOf } from "./categoryRank";
import { laneAsked, laneOf } from "./lotLane";
import { loadManifest, loadPlaces } from "./data";
import type { Category } from "./eventFrame";
import { DATASET_WORDS, geocodeAll, parseQuestion, trailingPlace, type Parsed } from "./parse";
import { airAsked, airPlace } from "./airAsked";
import { findLeading, findName, loadNames, lotOfName, namedLotOf, namedPlaceOf, nearestTract, tractOfName } from "./namedPlaces";
import { canopyQuestion, hotspotAsked, hourNoiseQuestion, noiseHourAsked, responseAsked, restaurantAsk, trendQuestion } from "./questions";
import { pubJson } from "./pub";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import { commonAsked, MEASURE_TOPIC, measureTopic, PLACE_TOPICS, placeTopicOf, placeVerdictOf, topicsNamed } from "./placeVerdict";
import { turnOf } from "./followup";
import { seasonQuestion } from "./rentSeasons";
import { crimeKindsAsked, violenceAsked } from "./crime";

const BORO_FIPS: Record<string, string> = { manhattan: "36061", brooklyn: "36047", queens: "36081", bronx: "36005", "staten island": "36085" };
import { addressAt, addressesIn, namedBuilding, nearAddress, ownerOfName } from "./addresses";
import { parkHref, parkingQuestion } from "./parkAsk";
import { restroomHref, restroomQuestion } from "./restroomAsk";
import { middleOf, sameName } from "./tripWhere";
import { fromHere, judgesTrip, SUBWAY_MAP_HREF, subwayMapHref, tripEnds, tripOf, tripToOf, type Trip } from "./tripAsk";
import { namesParam } from "./asked";
import { pickAsked, pickMeasure, type EhdpIndex } from "./health";

export { addressesIn };

/** The question with its (first) address swapped for another: "is 123 Main St good" at "123 Main St, Queens". */
export function withAddress(q: string, address: string): string {
  const old = addressesIn(q, 1)[0] ?? addressAt(q);
  if (!old) return `${q.replace(/[?.!\s]+$/, "")} at ${address}`;
  const i = q.toLowerCase().indexOf(old.toLowerCase());
  return i < 0 ? `${q.replace(/[?.!\s]+$/, "")} at ${address}` : q.slice(0, i) + address + q.slice(i + old.length);
}

const THIS_LOT_RE = /\b(this|my|our|the|that) (building|address|apartment|apt|place|block|street|landlord|owner)\b|\b(is|was) (this|it) (an? |the )?(\w+ ){0,2}(building|apartment|apt|place|landlord)\b|\b(rent|live|living|move|lease) (here|there)\b|\bnext door\b|\bnearest (subway|train|station|school)\b|\bwho owns (it|this)\b|\b(is|was) (this|it) (a|an) (good|bad|decent|okay|ok|safe|nice|well-run)?\s*(building|apartment|apt|place|landlord)\b|\bshould i (rent|live|move|sign|take) (here|this|it)\b/i;
/** The question is about the building on screen. */
export const asksThisLot = (q: string) => THIS_LOT_RE.test(q);

export const lotQuery = (bbls: string[]): Query => ({
  op: bbls.length > 1 ? "compare" : "profile",
  entities: bbls.map((id): EntityRef => ({ kind: "lot", id })),
  measures: [{ preset: "home" }],
  time: { kind: "latest" },
  norm: { kind: "raw" },
});

/**
 * What a building question needs before it can open, decided without the network: the addresses
 * to resolve, or the lot already on screen. Undefined when the question is not about a building.
 */
/** `about`: the question was already read as about the building on screen (lib/handoff asksHere, QA-194). */
export function lotPlan(q: string, onScreen: string | undefined, about = false): { addresses: string[] } | { bbls: string[] } | undefined {
  // "Is 1 City Point a good building…": a number and a name, tried against the address points (QA-84).
  const named = namedBuilding(q);
  const a = addressesIn(q).length ? addressesIn(q) : named ? [named] : [];
  // Two or more addresses are homes side by side, with or without a compare word ("350 5th Ave
  // and 1200 Bedford Ave").
  if (a.length >= 2) return { addresses: a.slice(0, 4) };
  if (a.length === 1) return { addresses: a };
  if (!a.length && onScreen && (about || asksThisLot(q))) return { bbls: [onScreen] };
  return undefined;
}

/**
 * Where one building's question is answered. The home view (/compare) holds what is around the
 * building: flood maps, schools, the nearest subway, noise and safety. The building page (/b) holds
 * the building's own records, owner and sales; the anchor opens the section that answers.
 */
export function lotHref(q: string, bbl: string, homeView: string, asked?: string): string {
  // Around the building (schools, flood, noise, safety, the subway): the home view, led by that part.
  const lead = homeViewAt(q);
  if (lead !== null) return lead ? `${homeView}${homeView.includes("?") ? "&" : "?"}at=${lead}` : homeView;
  const at = lotSection(q);
  return `/b/${bbl}${asked ? `?${new URLSearchParams({ a: asked })}` : ""}${at ? `#${at}` : ""}`;
}

/** A building this many times the floors of the next one with the same address is the one meant. */
const LANDMARK_RATIO = 3;
const LANDMARK_FLOORS = 10;
/** Of one address in several boroughs, the lot that towers over the rest, if one does. */
async function landmarkOf(boot: Boot, labels: string[], signal: AbortSignal): Promise<string | undefined> {
  const m = await loadManifest(boot.root, boot.datasets, "buildings");
  if (!m?.files?.lots) return undefined;
  const lots = await Promise.all(labels.map(async (l) => {
    const bbl = await bblOfAddress(boot, l, signal).catch(() => undefined);
    const block = bbl ? await pubJson<BlockFile>(`${m.files!.lots}${blockOf(bbl)}.json`).catch(() => null) : null;
    return bbl ? { bbl, floors: block?.lots[bbl]?.f ?? 0 } : undefined;
  }));
  const known = lots.filter((x): x is { bbl: string; floors: number } => !!x).sort((a, b) => b.floors - a.floors);
  const [top, next] = known;
  return top && top.floors >= LANDMARK_FLOORS && (!next || top.floors >= LANDMARK_RATIO * Math.max(1, next.floors)) && known.length === labels.length ? top.bbl : undefined;
}

/**
 * A building's lot by its name: in the index of place names ("Stuy Town", "the Empire State
 * Building"), else when the city's geocoder knows a place by exactly that name.
 */
export async function bblOfName(name: string, boot?: Boot): Promise<string | undefined> {
  const index = boot ? await loadNames(boot) : undefined;
  const named = index ? findName(name, index) : undefined;
  const lot = named ? lotOfName(named) : undefined;
  if (lot) return lot;
  const norm = (x: string) => x.toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const want = norm(name);
  return (await geocodeAll(name)).find((h) => !!h.place.bbl && norm(h.place.name.split(",")[0]!) === want)?.place.bbl;
}

/** "Who owns 1 Stuyvesant Oval", "what did this building last sell for": a fact about the lot, answered in a sentence. */
export function lotFactAsked(q: string): "owner" | "sale" | undefined {
  const s = q.toLowerCase();
  if (/\b(violations?|complaints?|evict\w*|network|other buildings|what else)\b/.test(s)) return undefined;
  if (/\bwho (?:owns|is the owner|is the landlord|is my landlord|runs|manages)\b|\b(?:owner|landlord) of\b|\bowned by\b/.test(s)) return "owner";
  if (/\b(?:last )?(?:sold|sell|sale price)\b|\bsell for\b|\bwhat did (?:it|this|the) .{0,30}(?:sell|go) for\b/.test(s)) return "sale";
  return undefined;
}
export const lotFactQuery = (bbl: string, kind: "owner" | "sale"): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "buildings", cat: kind }] });

/** "How much sun does 350 5th Ave get?", "is this apartment sunny": the building's sunlight (ADR 0025). */
export const sunQuestion = (q: string) =>
  (/\b(sun|sunny|sunnier|sunniest|sunlit|sunlight|sunshine|daylight|natural light|south[- ]facing|bright|dark)\b/i.test(q) ||
    /\b(?:how much|enough|good|much|any|direct|more|less) light\b|\bget(?:s|ting)? (?:\w+ )?light\b/i.test(q)) &&
  !/\b(sunset park|sunnyside|dark ?sky|light (?:pollution|rail)|street ?lights?|traffic lights?)\b/i.test(q);
/** "Is anything being built next to 350 5th Ave?": approved new buildings nearby and the sun they would take. */
export const plannedQuestion = (q: string) =>
  /\b(being built|getting built|will be built|(?:building|tower|anything|something)s? (?:is |are )?going up|new (?:buildings?|towers?|developments?|construction)|towers?|high[- ]rises?)\b/i.test(q) &&
  /\b(next door|next to|nearby|near|beside|around|across|behind|adjacent|block|street|me|us|here|this)\b/i.test(q);
/** A question about the building in the past opens the page's Then view (lib/lotSection THEN). */
export const thenHref = (bbl: string, asked?: string) => `/b/${bbl}${asked ? `?${new URLSearchParams({ a: asked })}` : ""}#then`;
/** A building question about sunlight or a new building going up opens the page's Sunlight section and the sun view. */
export const sunHref = (bbl: string, asked?: string) => `/b/${bbl}${asked ? `?${new URLSearchParams({ a: asked })}` : ""}#sunlight`;

/** "Is there construction planned next door?": DOB filings and permits on the building's block (features/place/BlockWork). */
export const blockWorkQuestion = (q: string) =>
  /\b(construction|permits?|renovat\w*|demoli\w*|scaffold\w*|jackhammer\w*|being built|going up|job filings?)\b/i.test(q) && /\b(next door|nearby|near|block|street|neighbou?rs?|neighbou?ring|around|adjacent|beside)\b/i.test(q);
export const blockWorkQuery = (bbl: string): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "buildings", cat: "work" }] });

/** "How far is the nearest subway?": the entrance, stations on foot and the half-hour reach (features/place/NearestSubway). */
export const subwayQuestion = (q: string) => /\b(subway|train|station|metro)s?\b/i.test(q) && /\b(nearest|closest|how far|far from|near(by)?|walk\w*|distance)\b/i.test(q);
/**
 * "Are the elevators ever broken?", "how bad are the delays", "next train": what the subway set
 * knows about the station a building uses, on the building page's Subway panel (features/subway).
 */
export const subwayDetailQuestion = (q: string) =>
  /\b(subway|trains?|stations?|metro|mta)\b/i.test(q) &&
  /\b(elevators?|escalators?|lifts?|broken|out of service|step[- ]free|accessible|wheelchair|strollers?|stairs|delays?|late|reliab\w*|on time|crowd\w*|busy|packed|rush hour|how bad|next trains?|arrivals?|elevated|el train|overhead|noisy|loud|1 am|2 am|3 am|4 am|overnight|late night)\b/i.test(q);
export const subwayHref = (bbl: string, asked?: string, to?: string) => {
  const p = new URLSearchParams({ ...(asked ? { a: asked } : {}), ...(to ? { to } : {}) }).toString();
  return `/b/${bbl}${p ? `?${p}` : ""}#subway`;
};

export const subwayQuery = (bbl: string): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "transit", cat: "near" }] });

/** "Has this building had heat complaints in winter?": HPD heat complaints by heat season (features/place/HeatSeason). */
export const heatQuestion = (q: string) => /\b(heat(?:ing)?|hot water|radiators?|boiler|cold)\b/i.test(q) && !/\b(heat (?:wave|index|island)|hottest|summer|temperature)\b/i.test(q);
/** "Are there rats on this street?", "mice on this block": rodent inspections on the building's block. */
export const ratQuestion = (q: string) => /\b(rats?|mice|mouse|rodents?|vermin)\b/i.test(q) && !/\b(restaurants?|eater(y|ies)|bed ?bugs?)\b/i.test(q);
export const ratQuery = (bbl: string): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "buildings", cat: "rats" }] });
/** "How many evictions has this building had?": one lane's records at the lot by year. */
export const laneQuery = (bbl: string, lane: string): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "series" }, norm: { kind: "per", denominator: "homes" }, measures: [{ dataset: "buildings", cat: `lane-${lane}` }] });
/** "Is 1 Stuyvesant Oval a good building to rent in?", "should I rent here", "any red flags": a judgment, answered with a verdict first (QA-74). */
export const verdictQuestion = (q: string) =>
  !/\b(neighbou?rhood|area|block|street|school|subway|train|crime|safe|safety|flood|noise|noisy)\b/i.test(q)
  && (/\b(red flags?|should i (?:rent|live|move|sign|take)|worth renting)\b/i.test(q)
    || (/\b(good|bad|decent|okay|ok|worth|recommend\w*|avoid)\b/i.test(q) && /\b(building|apartment|apt|place|rent|renting|live|living|move|lease|landlord|here)\b/i.test(q)));
export const verdictQuery = (bbl: string): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "series" }, norm: { kind: "per", denominator: "homes" }, measures: [{ dataset: "buildings", cat: "verdict" }] });
export const heatQuery = (bbl: string): Query => ({ op: "records", entities: [{ kind: "lot", id: bbl }], time: { kind: "series" }, norm: { kind: "raw" }, measures: [{ dataset: "buildings", cat: "heat" }] });

/** "How noisy is this block at night?": 311 noise between 10 pm and 7 am (features/place/NightNoise). */
export const nightNoiseQuery = (es: EntityRef[], hour: "night" | "day" = "night"): Query => ({ op: "trend", entities: es.slice(0, 4), time: { kind: "series" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: "noise311", cat: hour }] });
/** A neighborhood or tract named in a night-noise question; a building's comes through the lot plan. */
/**
 * The places on screen: the one selected, or else the places the answer on screen is about
 * ("Where: Bushwick" after a Bushwick answer, QA-127), when they are neighborhoods or tracts.
 */
export function placesHere(s: Pick<ViewSearch, "sel" | "focus" | "query">): EntityRef[] {
  const one = profileEntity(s);
  if (one) return [one];
  // A place split in parts ("nta:BK0401+BK0402", Bushwick's West and East), selected or in focus.
  const parts = (v?: string) => {
    const m = v && /^(tract|nta):([A-Za-z0-9]{1,16}(?:\+[A-Za-z0-9]{1,16}){1,3})$/.exec(v);
    return m ? m[2]!.split("+").map((id): EntityRef => ({ kind: m[1] as "tract" | "nta", id })) : [];
  };
  // Or two to four parts selected together ("sel=nta:BK0401,nta:BK0402" after a Bushwick answer).
  const each = s.sel.map((v) => /^(tract|nta):([A-Za-z0-9]{1,16})$/.exec(v));
  if (s.sel.length > 1 && s.sel.length <= 4 && each.every((m) => m && m[1] === each[0]![1])) return each.map((m): EntityRef => ({ kind: m![1] as "tract" | "nta", id: m![2]! }));
  if (s.sel.length || s.focus) return s.sel.length === 1 ? parts(s.sel[0]) : !s.sel.length ? parts(s.focus) : [];
  const es = s.query?.entities ?? [];
  const kind = es[0]?.kind;
  return es.length && es.length <= 4 && (kind === "nta" || kind === "tract") && es.every((e) => e.kind === kind) ? es : [];
}
export async function nightNoisePlace(q: string, boot: Boot, search?: Pick<ViewSearch, "sel" | "focus" | "query">): Promise<Query | undefined> {
  if (!hourNoiseQuestion(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  if (p.place && (p.place.kind === "nta" || p.place.kind === "tract")) return nightNoiseQuery(p.place.id.split("+").map((id) => ({ kind: p.place!.kind as "nta" | "tract", id })), noiseHourAsked(q));
  // "Is my street noisy at night?" with a neighborhood or tract on screen: that place (QA-127).
  const here = search && (asksStreetNoise(q) || asksPlaceHere(q)) ? placesHere(search).filter((e) => e.kind === "nta" || e.kind === "tract") : [];
  return here.length ? nightNoiseQuery(here, noiseHourAsked(q)) : undefined;
}
/** "Is my street noisy at night?": a street or block is a place for night noise, not a building to name (QA-127). */
export const asksStreetNoise = (q: string) => hourNoiseQuestion(q) && /\b(?:my|our) (?:street|block)\b/i.test(q);

/** "Everything about Bushwick", "what's unusual about Astoria right now": the profile of the one place named. */
export async function namedProfileQuery(q: string, boot: Boot): Promise<Query | undefined> {
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  const k = p.place?.kind;
  // A neighborhood in parts ("Astoria" is several NTAs) has a profile per part: the first (QA-158).
  return p.place && !p.compare && (k === "nta" || k === "tract") ? profileQuery({ kind: k, id: p.place.id.split("+")[0]! }) : undefined;
}

/** Whether a question names a place the parser knows. */
async function placeNamed(q: string, boot: Boot): Promise<boolean> {
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  return !!(geo?.files?.places && parseQuestion(q, await loadPlaces(geo)).place);
}

/** "Is crime going up in my neighborhood?": one place's yearly count, the latest year against before (features/place/PlaceTrend). */
export async function placeTrendQuery(q: string, c: { search: Pick<ViewSearch, "sel" | "focus">; boot: Boot }): Promise<Query | undefined> {
  if (!trendQuestion(q)) return undefined;
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  const ds = p.patch.layers?.find((l) => l !== "boro");
  if (!ds || ds === "rent" || !c.boot.root.datasets[ds]) return undefined;
  const here = !p.place && /\b(my|our|this|here|the selected)\b/i.test(q) ? profileEntity(c.search) : undefined;
  const entities: EntityRef[] = p.place && (p.place.kind === "nta" || p.place.kind === "tract") ? p.place.id.split("+").slice(0, 4).map((id) => ({ kind: p.place!.kind as "nta" | "tract", id }))
    : here ? [here] : [];
  if (!entities.length) return undefined;
  return { op: "trend", entities, time: { kind: "series" }, norm: { kind: "raw" }, measures: [p.patch.cat ? { dataset: ds, cat: p.patch.cat } : { dataset: ds }] };
}

/**
 * "What sort of crimes in Bed-Stuy" (the crimetypes set by offense) and "where did the murders
 * happen in Bed-Stuy" (the violence set's murders and shootings, as dots): the neighborhood named, the one on screen for
 * "here", or the city. A trend ("are murders going up") stays with the yearly counts.
 */
export async function crimeQuery(q: string, c: { search: Pick<ViewSearch, "sel" | "focus">; boot: Boot }): Promise<Query | undefined> {
  const kinds = !!c.boot.root.datasets.crimetypes && crimeKindsAsked(q);
  const violence = !kinds && !!c.boot.root.datasets.violence && !trendQuestion(q) ? violenceAsked(q) : undefined;
  if (!kinds && !violence) return undefined;
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo");
  const p = geo?.files?.places ? parseQuestion(q, await loadPlaces(geo)) : undefined;
  const here = !p?.place && /\b(my|our|this|here|near me|around me|nearby|the selected)\b/i.test(q) ? profileEntity(c.search) : undefined;
  const entities: EntityRef[] = p?.place?.kind === "nta" ? p.place.id.split("+").slice(0, 4).map((id) => ({ kind: "nta" as const, id }))
    : p?.place?.kind === "borough" ? [{ kind: "borough", id: p.place.id }]
    : here?.kind === "nta" ? [here] : [{ kind: "city", id: "nyc" }];
  return { op: "records", entities, time: { kind: "latest" }, norm: { kind: "raw" }, measures: [kinds ? { dataset: "crimetypes" } : { dataset: "violence", cat: violence }] };
}

/** "Is Bushwick safe?", "is Astoria noisy?": a neighborhood judgment, not a trend ("is crime going up") or a rank. */
export const placeVerdictQuestion = (q: string) => (trendQuestion(q) ? undefined : placeTopicOf(q));
/** "Is that normal in Bushwick", "lots of bedbugs in Astoria?": the measure the words name, judged for the place (lib/placeVerdict measureTopic). */
function commonMeasure(q: string, p: Parsed): { dataset: string; cat?: string } | undefined {
  if (!commonAsked(q) || trendQuestion(q)) return undefined;
  const layer = p.patch.layers?.find((l) => l !== "boro" && l !== "rent");
  return layer ? (p.patch.cat ? { dataset: layer, cat: p.patch.cat } : { dataset: layer }) : undefined;
}
/**
 * The judgment on the neighborhood named, or the one on screen for "is my neighborhood safe"
 * (features/place/PlaceVerdict): the place against the city per resident, as a compare with the city.
 */
export async function placeVerdictQuery(q: string, c: { search: Pick<ViewSearch, "sel" | "focus">; boot: Boot }): Promise<Query | undefined> {
  const t0 = placeVerdictQuestion(q);
  if (!t0 && !commonAsked(q)) return undefined;
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  if (p.compare) return undefined;
  const cm = t0 ? undefined : commonMeasure(q, p);
  const t = t0 ?? (cm ? measureTopic(`${MEASURE_TOPIC}${cm.dataset}${cm.cat ? `.${cm.cat}` : ""}`) : undefined);
  if (!t || (t.key !== "rent" && !c.boot.root.datasets.acs) || !t.measures.some((m) => c.boot.root.datasets[m.dataset])) return undefined;
  const here = !p.place && /\b(my|our|this|here|the selected)\b/i.test(q) ? profileEntity(c.search) : undefined;
  // A borough is its neighborhoods summed (features/place/PlaceVerdict), not a dead end (Ask audit Q12).
  if (p.place?.kind === "borough" && t.key !== "rent")
    return { op: "compare", entities: [{ kind: "borough", id: p.place.id }, { kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" },
      measures: t.measures.map(({ dataset, cat }) => (cat ? { dataset, cat } : { dataset })) };
  const ids = p.place?.kind === "nta" ? p.place.id.split("+").slice(0, 4) : here?.kind === "nta" ? [here.id] : [];
  if (!ids.length) return undefined;
  return {
    op: "compare", entities: [...ids.map((id): EntityRef => ({ kind: "nta", id })), { kind: "city", id: "nyc" }],
    time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: t.measures.map(({ dataset, cat }) => (cat ? { dataset, cat } : { dataset })),
  };
}
/** "When's the cheapest time to rent in Astoria?": the cheapest-month study's figure for the place (features/place/RentSeason). */
export async function seasonQuery(q: string, c: { search: Pick<ViewSearch, "sel" | "focus">; boot: Boot }): Promise<Query | undefined> {
  if (!seasonQuestion(q)) return undefined;
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo").catch(() => undefined);
  const p = geo?.files?.places ? parseQuestion(q, await loadPlaces(geo)) : undefined;
  const here = !p?.place && /\b(my|our|this|here|the selected)\b/i.test(q) ? profileEntity(c.search) : undefined;
  const es: EntityRef[] = p?.place?.kind === "nta" ? p.place.id.split("+").slice(0, 4).map((id) => ({ kind: "nta", id }))
    : p?.place?.kind === "borough" ? [{ kind: "borough", id: p.place.id }]
      : here?.kind === "nta" ? [here] : [{ kind: "city", id: "nyc" }];
  return { op: "records", entities: es, time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "rent", cat: "season" }] };
}
/** "Most walkable areas with parks": shops, subway entries and trees per km², and park land (features/place/WalkRank). */
export const walkQuery = (q: string): Query | undefined => (/\b(walkab\w*|walk to everything|pedestrian[- ]friendly|most to walk to)\b/i.test(q) && !/\b(this|my|our)\b/i.test(q)
  ? { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "per", denominator: "km2" }, measures: [{ dataset: "area", cat: "walk" }] } : undefined);

/** Subway stations or lines as the things asked about ("which subway station", "safest subway line"). */
const SUBWAY_GRAIN_Q = /\b(subway|train|metro|mta)\s+(stations?|stops?|lines?)\b|\b(stations?|lines?)\b.{0,30}\b(subway|metro)\b|\bestaci(?:ó|o)n(?:es)? de(?:l)? metro\b|\bl[ií]neas? de(?:l)? metro\b/i;
/** Crime asked of them. */
const SUBWAY_CRIME_WORDS = /\b(crimes?|criminal|dangerous|safe|safer|safest|unsafe|felon\w*|assaults?|robber\w*|violent|violence|attacks?|crimen\w*|delitos?|peligros\w*|segur[ao]s?|m[aá]s segur[ao]s?|violen\w*|asaltos?|robos?)\b/i;
/**
 * "Which subway station has the most crimes", "safest subway line": NYPD's major felonies in the
 * subway by station or line (subwaycrime). The category says what is ranked and how:
 * "station|line" : "count|rate|low" : "major|violent". "Most crimes" counts; "dangerous" and
 * "safest" are per million rides, so a busy station isn't worst for being busy.
 */
export function subwayCrimeQuery(q: string): Query | undefined {
  if (!SUBWAY_GRAIN_Q.test(q) || !SUBWAY_CRIME_WORDS.test(q)) return undefined;
  const grain = /\blines?\b|\bl[ií]neas?\b/i.test(q) ? "line" : "station";
  const low = /\b(safe|safer|safest|least|fewest|lowest|segur\w*|menos)\b/i.test(q);
  const rate = /\b(dangerous|risk\w*|per (rider|ride|passenger)|chance|peligros\w*)\b/i.test(q) || (grain === "line" && !/\b(most|more|m[aá]s) (crimes?|crimen\w*|delitos?)\b/i.test(q));
  let order = "count";
  if (rate) order = "rate";
  if (low) order = "low";
  const kind = /\b(violent|violence|assaults?|robber\w*|attacks?|violen\w*|asaltos?|robos?)\b/i.test(q) ? "violent" : "major";
  return { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "subwaycrime", cat: `${grain}-${order}-${kind}` }] };
}

/**
 * "Which ZIP code has more Japanese restaurants than pizza places", "neighborhoods with the most
 * taquerías": areas ranked by restaurants of a cuisine (lib/cuisines), within a borough when one is named.
 */
export function cuisineQuery(q: string): Query | undefined {
  const x = cuisineAsk(q);
  if (!x) return undefined;
  const boro = x.grain === "borough" ? undefined : landlordBorough(q);
  return { op: "rank", entities: boro ? [{ kind: "borough", id: boro }] : [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "cuisines", cat: cuisineCat(x) }] };
}

const LANDLORD_Q = /\b(worst|bad|most|top|biggest|which)\b.*\b(landlords?|owners?|management compan(?:y|ies)|property managers?)\b/i;
/** "¿Qué caseros del Bronx tienen más quejas?", "los peores dueños de edificios". */
const LANDLORD_Q_ES = /(?:^|[\s¿])(?:peor\w*|m[aá]s|qu[eé]|cu[aá]les)\s.*\b(?:caseros?|dueños?|propietarios?|arrendadores?)\b|\b(?:caseros?|dueños?|propietarios?)\b.*(?:\bpeor\w*|\bm[aá]s(?:\s|$))/i;
/** The landlords index's measures, by the words that ask for them. */
export function landlordMeasure(q: string): string | undefined {
  if (!(LANDLORD_Q.test(q) || LANDLORD_Q_ES.test(q)) || /\b(this|my|our|mi|mis|este|nuestro)\b/i.test(q)) return undefined;
  const s = q.toLowerCase();
  // "Most heat complaints", "no heat or hot water": HPD's heat complaints, not every complaint.
  if (/\b(heat|heating|hot water|calefacci[oó]n|agua caliente)\b/.test(s)) return "heat";
  return /evict|desaloj/.test(s) ? "evict" : /court|litigat|harass|su(e|ed|ing)\b|corte|demand|acoso/.test(s) ? "litig" : /complain|queja/.test(s) ? "hpdcomp" : /\bdob\b/.test(s) ? "dobviol" : /\becb\b/.test(s) ? "ecb" : "hpdviol";
}
/** "Worst landlords in the Bronx": the borough named, ranked over each network's buildings there. */
export const landlordBorough = (q: string) => Object.entries(BORO_FIPS).find(([w]) => new RegExp(`\\b${w}\\b`, "i").test(q))?.[1];
/** "Does this landlord have a lot of violations?": a building's landlord against all landlords. */
const THIS_LANDLORD_Q = /\b(landlord|owner|management|llc)s?\b.*\b(violation|complain|evict|court|su(e|ed|ing)|harass|bad|good|record|problem)|\b(violation|complain|evict|court|record)s?\b.*\b(landlord|owner)\b/i;
export function thisLandlordMeasure(q: string): string | undefined {
  if (!THIS_LANDLORD_Q.test(q) || !/\b(this|my|our|the|that)\b/i.test(q)) return undefined;
  const s = q.toLowerCase();
  return /evict/.test(s) ? "evict" : /court|harass|su(e|ed|ing)\b/.test(s) ? "litig" : /complain/.test(s) ? "hpdcomp" : "hpdviol";
}
export const networkQuery = (id: string, cat: string): Query => ({ op: "profile", entities: [{ kind: "network", id }], measures: [{ dataset: "landlords", cat }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } });
const SAFETY_Q = /\b(safest|safe|most dangerous|dangerous|least safe|unsafe)\b.*\b(neighbou?rhoods?|areas?|places?|parts? of|tracts?|zip codes?|zips?)\b/i;
/** "Safest neighborhoods for families": felonies, shootings and pedestrians hurt, per resident. */
export function safetyQuery(q: string): Query | undefined {
  if (!SAFETY_Q.test(q) || /\b(this|my|our)\b/i.test(q)) return undefined;
  // "Safest neighborhood in Brooklyn": ranked among that borough's places.
  const boro = Object.entries(BORO_FIPS).find(([w]) => new RegExp(`\\b${w}\\b`, "i").test(q))?.[1];
  return {
    op: "rank", entities: boro ? [{ kind: "borough", id: boro }] : [], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" },
    measures: [{ dataset: "nypd", cat: "felony" }, { dataset: "shootings" }, { dataset: "collisions", cat: "pedestrians_injured" },
      // "For families", "for kids": parks and schools ride beside the order (features/place/MultiRank).
      ...(/\b(famil\w*|kids?|child(ren)?|raise|raising)\b/i.test(q) ? [{ dataset: "area", cat: "park" }, { dataset: "schools" }] : [])],
  };
}
/** "Anti-Asian hate crimes in Queens": the hate counts, for the borough or neighborhoods named (lib/hate). */
async function hateLocal(q: string, boot: Boot): Promise<Query | undefined> {
  if (!hateAsked(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  const p = geo?.files?.places ? parseQuestion(q, await loadPlaces(geo)) : undefined;
  const pl = p?.place;
  const at: EntityRef[] = pl?.kind === "borough" ? [{ kind: "borough", id: pl.id }] : pl?.kind === "nta" || pl?.kind === "tract" ? pl.id.split("+").slice(0, 4).map((id) => ({ kind: pl.kind as "nta" | "tract", id })) : [];
  return hateQuery(q, at);
}
/** "Where do Dominicans live", "immigrants in Jackson Heights": the birthplace set, for the borough or neighborhoods named (lib/birthplace). */
async function birthLocal(q: string, boot: Boot): Promise<Query | undefined> {
  if (!birthAsked(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  // The country comes out first: "people from Jamaica" is not Jamaica, Queens.
  const p = geo?.files?.places ? parseQuestion(withoutCountry(q), await loadPlaces(geo)) : undefined;
  const pl = p?.place;
  if (pl?.kind === "borough") return birthQuery(q, [{ kind: "borough", id: pl.id }]);
  return birthQuery(q, pl?.kind === "nta" ? pl.id.split("+").slice(0, 4).map((id) => ({ kind: "nta" as const, id })) : []);
}
/** The building a question names inside it (lib/buildingByName), read with the places' own names. */
async function namedInside(q: string, boot: Boot): Promise<{ bbl: string; name: string } | undefined> {
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const [places, { buildingInText }] = await Promise.all([loadPlaces(geo), import("./buildingByName")]);
  return buildingInText(q, boot, places);
}
/** "Which precincts have the most complaints?": precincts ranked per resident (the precincts set). */
export function precinctQuery(q: string): Query | undefined {
  if (!/\bprecincts?\b/i.test(q) || !/\b(most|which|worst|highest|top|fewest|least|lowest|safest|rank)/i.test(q) || /\b(this|my|our)\b/i.test(q)) return undefined;
  const s = q.toLowerCase();
  // The law category after a hyphen ("complaints-f"): a measure's category is one URL-safe word.
  const cat = /shoot/.test(s) ? "shootings" : /arrest/.test(s) ? "arrests" : /felon|violent|serious/.test(s) ? "complaints-f" : "complaints";
  return { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: "precincts", cat }] };
}
/** "Heat complaints", "no heat": 311 heat and hot water in buildings, not the summer heat index or heat illness. */
const heatComplaint = (q: string) => /\bheat (and hot water )?(complaints?|calls?|reports?|violations?|problems?|outages?|issues?)\b|\bno heat\b|\bwithout heat\b/i.test(q);
/** "Where is air quality worst?", "hottest neighborhoods": the environment set (air survey, heat index). */
export function environmentQuery(q: string): Query | undefined {
  // "Heat complaints", "no heat": 311 heat and hot water in buildings, not the summer heat index.
  if (/\b(this|my|our)\b/i.test(q) || heatComplaint(q)) return undefined;
  const s = q.toLowerCase();
  const cat = /\b(hottest|heat|heat ?waves?|coolest|summer heat)\b/.test(s) ? "hvi"
    : /\b(no2|nitrogen)\b/.test(s) ? "no2" : /\bozone|\bo3\b/.test(s) ? "o3"
    : /\b(air quality|air pollution|polluted|pollution|pm ?2\.?5|fine particles|smog|dirtiest air|cleanest air)\b/.test(s) || airAsked(s) ? "pm25" : undefined;
  // "Air quality in Mott Haven", "air quality": answered at the place named, or the city, with no ranking word.
  if (!cat || !airAsked(s) && !/\b(where|which|worst|best|most|least|hottest|coolest|neighbou?rhoods?|areas?|zip|places?)\b/.test(s)) return undefined;
  return { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "environment", cat }] };
}
/** License-plate readers: Flock and the others, by the words people use (lib/parse turns the same words into the layer). */
export const cameraWords = (q: string) => /\b(flock( safety)?|deflock|a?lprs?|licen[cs]e[ -]?plate (readers?|cameras?|scanners?)|plate (readers?|scanners?)|surveillance cameras?)\b/i.test(q);
/**
 * "How many license plate readers are in Bushwick?", "flock cameras near 350 5th Ave": a count
 * from the alpr set (features/place/CameraCount). A plain "flock cameras" is a map, not a count.
 */
export function cameraQuery(q: string, s: Pick<ViewSearch, "sel" | "focus">): Query | undefined {
  // Camera words alone ("flock cameras") get the citywide count too, so the panel says what the dots are (QA-112).
  if (!cameraWords(q)) return undefined;
  const e = /\b(near me|nearby|around me|here|this (place|area|neighbou?rhood|tract)|my (area|neighbou?rhood|block))\b/i.test(q) ? profileEntity(s) : undefined;
  return { op: "records", entities: [e ?? { kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "alpr" }] };
}

/** "Most dangerous intersections in Queens", "where do cyclists get hit most?": the intersections set. */
export function intersectionQuery(q: string): Query | undefined {
  const s = q.toLowerCase();
  const cyc = /\b(cyclists?|bikers?|bicycl|bikes?)\b/.test(s) && /\b(hit|struck|injur|hurt|crash|killed|dangerous)/.test(s);
  const ped = /\b(pedestrians?|walkers?)\b/.test(s) && /\b(hit|struck|injur|hurt|crash|killed|dangerous)/.test(s);
  if (!/\b(intersections?|corners?|crossings?)\b/.test(s) && !cyc && !ped) return undefined;
  if (/\b(this|my|our)\b/.test(s) || !/\b(most|worst|dangerous|deadl|where|which|top)/.test(s)) return undefined;
  // A named borough is the answer's place, so the map frames it and the Where chip names it.
  const boro = Object.entries(BORO_FIPS).find(([w]) => new RegExp(`\\b${w}\\b`).test(s))?.[1];
  return { op: "rank", entities: boro ? [{ kind: "borough", id: boro }] : [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "intersections", cat: cyc ? "cyc" : ped ? "ped" : "severity" }] };
}
/**
 * "Where do 311 complaints go unanswered longest?": average days to close, by neighborhood, for every
 * request or the kind named (matched on the 311 categories' own words; "loud" reads as noise).
 */
export function responseQuery(q: string, cats: readonly Category[] = []): Query | undefined {
  const s = q.toLowerCase();
  if (!responseAsked(s)) return undefined;
  const cat = catOf(s.replace(/\bloud\b/g, "noise").replace(/\b(311|longest|slowest|fastest|close|closed|unanswered|ignored|response|time|wait)\b/g, " "), cats);
  return { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "311x", cat: cat ? `days_open-${cat}` : "days_open" }] };
}
/**
 * "Where are street trees dying?": a share of a category, ranked (lib/share.ts). The first measure
 * names the base dataset (`share.trees`), the rest are the categories whose share is ranked.
 */
export function shareQuery(q: string): Query | undefined {
  const s = q.toLowerCase();
  if (!/\btrees?\b/.test(s) || /\b(this|my|our)\b/.test(s)) return undefined;
  const cats = /\b(dying|dead|die|unhealthy|sick|poor (health|condition|shape)|worst health|in bad shape)\b/.test(s) ? ["poor", "unknown"]
    : /\b(healthiest|healthy|best health|thriving|good (health|condition|shape))\b/.test(s) ? ["good"] : undefined;
  if (!cats) return undefined;
  return { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "share", cat: "trees" }, ...cats.map((cat) => ({ dataset: "trees", cat }))] };
}
/**
 * "Which restaurants have been closed?", "best grades in the East Village", "failed inspection near
 * me": a restaurant list. "Near me" and "here" take the place on screen; a named place is read by the
 * panel from the question.
 */
export function restaurantQuery(q: string, s: Pick<ViewSearch, "sel" | "focus">): Query | undefined {
  const cat = restaurantAsk(q);
  if (!cat) return undefined;
  const e = /\b(near me|nearby|around me|here|this (place|area|neighbou?rhood|tract)|my (area|neighbou?rhood|block))\b/i.test(q) ? profileEntity(s) : undefined;
  return { op: "records", entities: [e ?? { kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "restaurants", cat }] };
}
/**
 * "Laundromats in Astoria", "libraries near Grand Central": a kind of place in an area, as numbered
 * dots (features/place/KindPlaces). The area is the neighborhood, borough or tract named, the one on
 * screen for "near me", or a spot the panel reads from the question.
 */
export async function kindPlacesQuery(q: string, c: { search: Pick<ViewSearch, "sel" | "focus">; boot: Boot }): Promise<Query | undefined> {
  const { kindMatch } = await import("./kindPlaces");
  const m = await kindMatch(q, c.boot);
  if (!m) return undefined;
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo");
  const p = geo?.files?.places ? parseQuestion(q, await loadPlaces(geo)).place : undefined;
  const here = !p && /\b(near me|nearby|around me|around here|here|my (area|neighbou?rhood|block))\b/i.test(q) ? profileEntity(c.search) : undefined;
  // A records query holds one entity: a neighborhood of several parts ("Astoria") is its first part
  // here, and the panel reads the whole of it back from the question (features/place/KindPlaces).
  const entities: EntityRef[] = p?.kind === "nta" ? [{ kind: "nta", id: p.id.split("+")[0]! }]
    : p?.kind === "borough" || p?.kind === "tract" ? [{ kind: p.kind, id: p.id }]
    : here ? [here] : [{ kind: "city", id: "nyc" }];
  return { op: "records", entities, time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "kinds", cat: `${m.source}-${m.key}`.slice(0, 48) }] };
}
/** "Buildings with the most open violations": the buildings set's citywide top lots, by count or per home. */
export const topLotsQuery = (q: string): Query | undefined => (topLotsAsked(q)
  ? { op: "rank", entities: [], time: { kind: "latest" }, norm: perHomeAsked(q) ? { kind: "per", denominator: "homes" } : { kind: "raw" }, measures: [{ dataset: "buildings", cat: "open" }] }
  : undefined);
/**
 * "Cheapest neighborhoods near Midtown with low crime": neighborhoods by median rent, near a place or
 * in a borough, with crime when asked (features/place/AffordableRank reads the place and radius).
 */
export function affordableQuery(q: string): Query | undefined {
  const s = q.toLowerCase();
  // A place to rent ("cheap 2 bedroom near the L train", QA-129) asks the same as "cheap neighborhoods".
  const line = lineAsked(q);
  if (!/\b(cheap\w*|affordable|inexpensive|low(est)? rents?|least expensive|budget)\b/.test(s) || !(line || /\b(neighbou?rhoods?|areas?|places?|parts? of|where|apartments?|apts?|studios?|bedrooms?|\d ?br|\d ?beds?|rentals?)\b/.test(s))) return undefined;
  // A ranking by crime or distance, or "still affordable" (each row's recent change answers "still").
  if (!(line || /\b(crime|safe\w*|felon\w*|near|close to|within|commute|still|anymore|left)\b/.test(s)) || /\b(this|my|our)\b/.test(s)) return undefined;
  // A named borough is the answer's place (QA-89), so the map frames it and the Where chip names it.
  const boro = Object.entries(BORO_FIPS).find(([w]) => new RegExp(`\\b${w}\\b`).test(s))?.[1];
  return { op: "rank", entities: boro ? [{ kind: "borough", id: boro }] : [], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: "rent" }, { dataset: "nypd", cat: "felony" }] };
}
/** "Which neighborhoods are gentrifying?": the stated composite in lib/gentrify. */
export const gentrifyQuery = (q: string): Query | undefined => (/\bgentrif\w*|\bgentrified\b/i.test(q) && !/\b(this|my|our)\b/i.test(q)
  ? { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "rent" }, { dataset: "dobbisjobs", cat: "new-building" }, { dataset: "sales", cat: "median_price" }] }
  : undefined);
/** A question about where something is worse or better, which a health indicator might answer. */
export const asksWhere = (q: string) => /\b(where|which|rates?|hottest|coolest|by (neighbou?rhoods?|areas?|districts?|zip)|highest|most|worst|lowest|least|fewest)\b/i.test(q) && !/\b(this|my|our)\b/i.test(q);
/** "Asthma rates by neighborhood": the Health Department portal's indicator the question names, by district. */
/** A health measure named on its own or in a borough ("asthma in Queens"): its ranking, as if asked where. */
const HEALTH_NAMED = /\b(asthma\w*|diabet\w*|obes\w*|smok\w*|overdos\w*|hypertension|high blood pressure|heart disease|cancer|air (quality|pollution)|pollut\w*|pm ?2\.?5|truck traffic|traffic density|lead poisoning|hospitali[sz]ations?|emergency (room|department) visits?|life expectancy|infant mortality|premature deaths?)\b/i;
const healthNamed = (q: string) => HEALTH_NAMED.test(q) && !/\b(this|my|our)\b/i.test(q);
export async function healthQuery(q: string, boot: Boot): Promise<Query | undefined> {
  if ((!asksWhere(q) && !healthNamed(q)) || heatComplaint(q)) return undefined;
  const m = await loadManifest(boot.root, boot.datasets, "ehdp");
  if (!m?.files?.index) return undefined;
  const idx = await pubJson<EhdpIndex>(m.files.index);
  // "Hottest" asks for temperature, which the portal measures at the surface in summer.
  const ind = pickAsked(q.replace(/\b(hottest|hotter|coolest|cooler)\b/gi, "summer surface temperature"), idx.indicators);
  const pm = ind && pickMeasure(ind);
  // "In Queens": the districts of that borough (only districts carry one; health neighborhoods don't).
  const boro = pm?.geo === "CD" ? landlordBorough(q) : undefined;
  return ind && pm ? { op: "rank", entities: boro ? [{ kind: "borough", id: boro }] : [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "ehdp", cat: `${ind.id}-${pm.m.id}${/\b(lowest|least|fewest|lack\w*|without|farthest|coolest|cooler)\b/i.test(q) ? "-low" : ""}` }] } : undefined;
}
/** "Do evictions track rent increases?": a count set against rent change, neighborhood by neighborhood. */
const RELATE_Q = /\b(track|tracks|tracking|follow|follows|related|relate|linked|link|correlat\w*|tied to|go(?:es)? (?:up )?(?:along )?with|rise with|rises with)\b/i;
export const relateRentQuery = (q: string): Query | undefined => {
  if (!RELATE_Q.test(q) || !/\brents?\b/i.test(q)) return undefined;
  const t = ` ${q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  const ds = DATASET_WORDS.find(([re, id]) => id !== "rent" && re.test(t))?.[1];
  return ds ? { op: "relate", entities: [], time: { kind: "series" }, norm: { kind: "per", denominator: "homes" }, measures: [{ dataset: ds }, { dataset: "rent" }] } : undefined;
};

/**
 * "Does a new bike lane reduce crashes?", or just "bike lanes": lib/bikelanes' before-and-after with a
 * comparison group, which lists where the protected lanes went. Another dataset named alongside
 * ("bike lanes and rent") is a different question.
 */
const LANE_WORDS = /\bbike ?lanes?\b|\bprotected (bike )?lanes?\b|\bbike routes?\b|\bcycle ?(lanes?|tracks?)\b/i;
export const bikeLaneQuery = (q: string): Query | undefined => {
  if (!LANE_WORDS.test(q)) return undefined;
  const t = ` ${q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  const other = / rents? /.test(t) || DATASET_WORDS.some(([re, id]) => id !== "collisions" && re.test(t));
  return /\b(crash\w*|collisions?|injur\w*|safer|safety|reduce|work|help|effect)\b/i.test(q) || !other
    ? { op: "relate", entities: [], time: { kind: "series" }, norm: { kind: "raw" }, measures: [{ dataset: "bikelanes" }, { dataset: "collisions", cat: "cyclists_injured" }] }
    : undefined;
};
/** "Where are rent-stabilized units disappearing?": stabilized units lost on tax bills, by neighborhood. */
export const stabQuery = (q: string): Query | undefined => (/\b(rent[- ]?stabili[sz]ed|stabili[sz]ed|rent[- ]?regulated|stabili[sz]ation)\b/i.test(q) && /\b(disappear\w*|lost|los(e|ing|s)|declin\w*|fewer|drop\w*|vanish\w*|shrink\w*|where|which)\b/i.test(q) && !/\b(this|my|our)\b/i.test(q)
  ? { op: "rank", entities: [], time: { kind: "series" }, norm: { kind: "raw" }, measures: [{ dataset: "rentstab", cat: "lost" }] }
  : undefined);
/** "How many rent-stabilized apartments are in the Bronx", "rent stabilized units in Harlem": a count, not one building's status. */
export const stabCountAsked = (q: string) => /\b(rent[- ]?stabili[sz]ed|stabili[sz]ed|rent[- ]?regulated)\b/i.test(q)
  && (/\b(how many|number of|count|total|cu[aá]nt[oa]s|apartments|units|homes|housing|buildings)\b/i.test(q) || /^\s*(rent[- ]?stabili[sz]ed|stabili[sz]ed|rent[- ]?regulated)\s*$/i.test(q))
  && !/\b(cheaper|cost\w*|pric\w*|afford\w*|rents? (?:is|are)|qualify|eligible|apply|find|get one|waitlist|vacan\w*)\b/i.test(q)
  && !/\b(this|my|our|is|are (?:they|these|those))\b(?! there)/i.test(q.replace(/^how many [\w -]+? (are|is)\b/i, "")) && !/\d/.test(q) && !stabQuery(q);
export async function stabCountQuery(q: string, boot: Boot): Promise<Query | undefined> {
  if (!stabCountAsked(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  const p = geo?.files?.places ? parseQuestion(q, await loadPlaces(geo)) : undefined;
  let entities: EntityRef[] = [{ kind: "city", id: "nyc" }];
  if (p?.place?.kind === "nta") entities = p.place.id.split("+").slice(0, 4).map((id) => ({ kind: "nta" as const, id }));
  if (p?.place?.kind === "borough") entities = [{ kind: "borough", id: p.place.id }];
  return { op: "rank", entities, time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "rentstab", cat: "units" }] };
}
/** "Where are new apartments being built?": net new apartments by neighborhood, from the Housing Database. */
export const newHomesQuery = (q: string): Query | undefined => (/\b(new|newly built|built|building|construction of|added)\b/i.test(q) && /\b(apartments?|homes?|housing|units?|condos?|rentals?)\b/i.test(q) && /\b(where|which|most)\b/i.test(q) && /\b(built|building|going up|construct\w*|new)\b/i.test(q) && !/\b(this|my|our|afford\w*|stabili[sz]ed|violations?|next door)\b/i.test(q)
  ? { op: "rank", entities: [], time: { kind: "span", from: new Date().getFullYear() - 5 }, norm: { kind: "raw" }, measures: [{ dataset: "housing-database-project-level", cat: "net_units" }] }
  : undefined);
/**
 * "Astoria vs Long Island City": two to four neighborhoods named with a compare word, side by side
 * (features/place/CompareMost). With no dataset named, on every renter measure. A neighborhood
 * judgment asked of both ("is Bushwick vs Greenpoint safe", "rats in Astoria vs Bushwick", or a
 * follow-up "compare to Greenpoint") leads with that judgment's measures. Any other dataset ("rent in
 * A vs B") stays with the models' compare layout, which is about that one measure.
 */
/** Housing measures a compare can name beside the judgments ("the Bronx vs Brooklyn on evictions and heat"). */
const COMPARE_EXTRA: [RegExp, MeasureRef][] = [
  [/\bevict\w*|\bdesalojos?\b/i, { dataset: "evictions" }],
  [/\b(no heat|heat( and hot water)?( complaints?)?|hot water|calefacci[oó]n)\b(?! (index|waves?|vulnerability|stress))/i, { dataset: "311x", cat: "heat-hot-water" }],
  [/\b(hpd|housing (code )?violations?|code violations?|building violations?)\b/i, { dataset: "hpd" }],
];
export async function compareQuery(q: string, boot: Boot): Promise<Query | undefined> {
  // Two or more judgments named ("for rent and safety") are each a row; rent alone is the models' compare.
  const named = topicsNamed(q);
  const extra = COMPARE_EXTRA.filter(([re]) => re.test(q) && !/\bheat ?(index|waves?)\b/i.test(q)).map(([, m]) => m).filter((m) => boot.root.datasets[m.dataset]);
  const several = named.length + extra.length >= 2;
  if (!/\b(vs\.?|versus|compare|compared)\b|\b(?:[a-z]+er|more [a-z]+|less [a-z]+) than\b/i.test(q) || (!several && /\b(rent|rents)\b/i.test(q))) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  // "Crime in the Bronx vs Brooklyn": two boroughs side by side, as two neighborhoods would be.
  const boros = p.compare ? [] : Object.entries(BORO_FIPS)
    .map(([w, id]) => ({ id, at: q.search(new RegExp(`\\b${w}\\b`, "i")) }))
    .filter((b) => b.at >= 0).sort((a, b) => a.at - b.at).map((b) => b.id);
  if ((!p.compare || p.compare.length < 2) && boros.length < 2) return undefined;
  const entities: EntityRef[] = p.compare ? p.compare.slice(0, MAX_SEL).map((x) => ({ kind: "nta", id: x.id })) : boros.slice(0, 4).map((id) => ({ kind: "borough", id }));
  if (several) {
    const measures = named
      .flatMap((k): MeasureRef[] => (k === "rent" ? [{ dataset: "rent" }] : PLACE_TOPICS[k]!.measures.map(({ dataset, cat }) => (cat ? { dataset, cat } : { dataset }))))
      .filter((m) => boot.root.datasets[m.dataset])
      .concat(extra);
    if (measures.some((m) => m.dataset !== "rent")) return { op: "compare", entities, time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures };
  }
  // "Bronx vs Brooklyn evictions": the one housing measure named, side by side (QA-491).
  if (!named.length && extra.length === 1) return { op: "compare", entities, time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" }, measures: extra };
  const comparative = /\bthan\b/i.test(q) && !/\b(vs\.?|versus|compared?)\b/i.test(q);
  // "Is Greenpoint cheaper than Williamsburg": a comparative on price is the side by side, which leads with rent.
  const price = comparative && /\b(cheaper|pricier|costlier|more (?:expensive|affordable)|less (?:expensive|affordable))\b/i.test(q);
  const t = (p.patch.layers?.length || comparative) && !price ? compareTopic(q, p) : undefined;
  // "Is Harlem bigger than Astoria": a comparative with no judgment it can read is the models'.
  if (comparative && !t && !price) return undefined;
  if (p.patch.layers?.length && !t) return undefined;
  const measures = t ? t.measures.filter((m) => boot.root.datasets[m.dataset]).map(({ dataset, cat }) => (cat ? { dataset, cat } : { dataset })) : [];
  if (t && !measures.length) return undefined;
  return { op: "compare", entities, time: { kind: "latest" }, norm: { kind: "per", denominator: t ? "residents" : "homes" }, measures: t ? measures : [{ preset: "all" }] };
}
/** The neighborhood judgment a compare asks: by its words, or by the one dataset it names ("crime in A vs B"). */
function compareTopic(q: string, p: Parsed) {
  // A comparative is the judgment's own word ("safer than" asks "safe").
  const plain = q
    .replace(/\b(?:safer|less dangerous)\b/gi, "safe")
    .replace(/\b(?:more dangerous|less safe)\b/gi, "dangerous")
    .replace(/\b(?:noisier|louder|less quiet)\b/gi, "noisy")
    .replace(/\bquieter\b/gi, "quiet")
    .replace(/\bmore rats\b/gi, "rats");
  const t = placeVerdictQuestion(plain);
  if (t) return t.key === "rent" ? undefined : t;
  const layers = (p.patch.layers ?? []).filter((l) => l !== "boro");
  if (trendQuestion(q) || layers.length !== 1) return undefined;
  const layer = layers[0];
  return Object.values(PLACE_TOPICS).find((x) => x.key !== "rent" && x.measures[0]!.dataset === layer && (!p.patch.cat || x.measures[0]!.cat === p.patch.cat));
}
/**
 * "How has Bushwick changed since 2010?": one neighborhood named, a change word and no dataset, so
 * every yearly dataset over the span (features/place/ChangeSince). "Since 2010" sets the start;
 * otherwise fifteen years back.
 */
export async function changeSinceQuery(q: string, boot: Boot): Promise<Query | undefined> {
  if (!/\b(chang\w*|evolv\w*|transform\w*|different)\b/i.test(q) || !/\b(how|what)\b|\bsince\b/i.test(q) || /\b(this|my|our) (month|week|year)\b|\b(vs\.?|versus|compare)\b/i.test(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  if (p.place?.kind !== "nta" || p.patch.layers?.length) return undefined;
  const y = /\bsince (19|20)(\d\d)\b/.exec(q);
  return { op: "trend", entities: p.place.id.split("+").slice(0, 4).map((id) => ({ kind: "nta", id })), time: { kind: "span", from: y ? Number(y[1]! + y[2]!) : new Date().getFullYear() - 15 }, norm: { kind: "raw" }, measures: [{ preset: "all" }] };
}
/**
 * "Shootings in the Bronx this year vs last": a dataset the parser knows, the city or one borough, and
 * this year set against last, read from the monthly set as a year to date (features/place/YearToDate).
 */
export async function ytdQuery(q: string, boot: Boot): Promise<Query | undefined> {
  if (!/\bthis year\b/i.test(q) || !/\b(last year|previous year|a year ago|year to date|ytd|so far)\b/i.test(q) && !/\b(vs\.?|versus|compared?|than)\b/i.test(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  const ds = p.patch.layers?.find((l) => l !== "boro");
  if (!ds || (p.place && p.place.kind !== "borough")) return undefined;
  const y = new Date().getFullYear();
  return { op: "trend", entities: [p.place ? { kind: "borough", id: p.place.id } : { kind: "city", id: "nyc" }], time: { kind: "span", from: y - 1, to: y }, norm: { kind: "raw" }, measures: [p.patch.cat ? { dataset: ds, cat: p.patch.cat } : { dataset: ds }] };
}
/** "What's the weirdest pattern in the data?": the city's strongest standouts (ADR 0018). Not "my" or "here": that is the profile. */
export function strangeQuery(q: string): Query | undefined {
  const s = q.toLowerCase();
  if (!/\b(weird\w*|strange\w*|odd(est)?|surpris\w*|unusual|anomal\w*|bizarre|outliers?)\b/.test(s) || /\b(this|my|our|here)\b/.test(s)) return undefined;
  return { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" }, measures: [{ dataset: "standouts" }] };
}
/** "What changed in NYC this month?": every dataset's latest month against the one before. */
export const changedQuestion = (q: string) => /\bwhat(?:'s| has| have)? (?:changed|new|shifted)\b|\b(changes?|shifts?) (?:this|last) (?:month|week|year)\b/i.test(q) && !/\b(this|my|our) (?:building|block|tract|neighbou?rhood)\b/i.test(q);

export const landlordQuery = (cat: string, borough?: string): Query => ({ op: "rank", entities: borough ? [{ kind: "borough", id: borough }] : [], measures: [{ dataset: "landlords", cat }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } });

/** "This building", "my apartment", "next door", "the nearest subway": about one building, which must be on screen or named. */
const LOT_HERE_RE = /\b(this|that|my|our) (building|address|apartment|apt|block|street|landlord|owner)\b|\bnext door\b|\bnearest (subway|train|station|school)\b|\bwho owns (it|this)\b|\b(is|was) (this|it) (a|an) (good|bad|decent|okay|ok|safe|nice|well-run)?\s*(building|apartment|apt|place|landlord)\b|\bshould i (rent|live|move|sign|take) (here|this|it)\b/i;
/** "My neighborhood", "this tract", "near me": about the place on screen. */
const PLACE_HERE_RE = /\b(?:my|our|this|the selected) (?:neighbou?rhood|area|tract|census tract|community district|district|zip(?: code)?)\b|\b(?:near|around) (?:me|here)\b|\bnearby\b/i;
export const asksLotHere = (q: string) => LOT_HERE_RE.test(q);
export const asksPlaceHere = (q: string) => PLACE_HERE_RE.test(q);

/**
 * The question asked again about a place picked by name: "is crime going up in my neighborhood" ->
 * "is crime going up in Bushwick", "restaurants that failed inspection near me" -> "... near Bushwick".
 */
export function withPlace(q: string, name: string): string {
  const out = q.replace(/\b(?:near|around) (?:me|here)\b|\bnearby\b/i, `near ${name}`)
    .replace(/\b(?:my|our|this|the selected) (?:neighbou?rhood|area|tract|census tract|community district|district|zip(?: code)?|street|block)\b/i, name);
  return out === q ? `${q.replace(/[?.!\s]+$/, "")} in ${name}` : out;
}

/**
 * "My heat doesn't work at Stuyvesant Town", "our landlord at Parkchester ignores repairs": a problem in
 * the asker's own home, so a building question even without an address (QA-232). The home is the one
 * named after "at" or "in" when the names index or the city's geocoder knows it as one lot; else Ask
 * asks for the address, rather than a neighborhood's complaint map.
 */
export const ownHomeProblem = (q: string) =>
  /\b(my|our)\s+(heat|heating|hot water|radiators?|boiler|apartment|apt|building|landlord|super|ceiling|unit)\b|\b(i|we)\s+(have|got|get)\s+no\s+(heat|hot water)\b/i.test(q);
/** The name a home is asked at: "at Stuyvesant Town and the landlord…" → "Stuyvesant Town". */
export function homeNameIn(q: string): string | undefined {
  const m = /\b(?:at|in)\s+((?:the\s+)?[a-z0-9][a-z0-9' .&-]*?)(?=\s+(?:and|but|so|is|are|was|because|since|where|which|who|for|with)\b|\s*[,?.!;]|\s*$)/i.exec(q);
  const name = m?.[1]?.trim();
  return name && !/^(?:the\s+)?(my|our|this|that|a|an|winter|summer|night|the morning|the building|the apartment|nyc|new york)\b/i.test(name) && /[a-z]{3}/i.test(name) ? name : undefined;
}

/**
 * A building the question names by its own name ("in Stuy Town", "at the Empire State Building"),
 * read from the names index the way a bare name is: the longest name that leads the words after
 * "in" or "at", with the rest of the question after it.
 */
export async function namedLotIn(q: string, boot: Boot): Promise<{ bbl: string; name: string } | undefined> {
  const index = await loadNames(boot);
  return index ? namedLotOf(q, index) : undefined;
}

/** "Is my car OK here", "alternate side tomorrow": the street cleaning map (lib/parkAsk). */
export { parkingQuestion };

/**
 * Questions a local route answers once the data it reads is published: the datasets, and the
 * route's own word test. The bar sends them to Ask whether or not the data is there, so a missing
 * set says so instead of opening a loosely related map.
 */
/** "Is Bushwick safer than Greenpoint", "crime in A vs B": a neighborhood judgment asked of places side by side. */
export const judgedCompare = (q: string) =>
  /\b(vs\.?|versus|compared?)\b|\b(?:[a-z]+er|more [a-z]+|less [a-z]+) than\b/i.test(q) &&
  /\b(safe\w*|dangerous|crime|crimes|shootings?|rats?|rodents?|nois\w*|loud\w*|quiet\w*)\b/i.test(q) &&
  !/\b(rents?)\b/i.test(q) &&
  !trendQuestion(q);
const GATED: readonly (readonly [datasets: readonly string[], test: (q: string) => unknown])[] = [
  [["around", "acs"], judgedCompare],
  [["standouts"], strangeQuery],
  [["landlords"], landlordMeasure],
  [["rentstab"], stabQuery],
  [["rentstab"], stabCountAsked],
  [["housing-database-project-level"], newHomesQuery],
  [["buildings"], topLotsQuery],
  [["buildings"], ownHomeProblem],
  [["asp"], parkingQuestion],
  [["restrooms"], restroomQuestion],
  [["subwayfacts"], tripOf],
  [["acs"], commonAsked],
  [["buildings"], (q) => (blockWorkQuestion(q) || plannedQuestion(q)) && !!trailingPlace(q)],
  [["bikelanes", "collisions"], bikeLaneQuery],
  [["rent", "pluto"], relateRentQuery],
  [["intersections"], intersectionQuery],
  [["alpr"], (q) => cameraQuery(q, { sel: [], focus: undefined })],
  [["environment"], environmentQuery],
  [["trees"], shareQuery],
  [["birthplace"], birthAsked],
  [["precincts", "acs"], hateAsked],
  [["precincts", "acs"], precinctQuery],
  [["crimetypes"], crimeKindsAsked],
  [["violence"], (q) => !!violenceAsked(q) && !trendQuestion(q)],
  [["rent", "dobbisjobs", "sales"], gentrifyQuery],
  [["rent", "nypd"], affordableQuery],
  [["acs", "nypd"], safetyQuery],
  // "Is it safe to walk from A to B": judged for the neighborhoods at either end (QA-303), with no model.
  [["acs"], (q) => judgesTrip(q) && !!tripEnds(q)],
  [["acs", "nypd"], (q) => placeVerdictQuestion(q)?.key === "safety"],
  [["acs", "311x"], (q) => placeVerdictQuestion(q)?.key === "noise"],
  [["acs", "rodents"], (q) => placeVerdictQuestion(q)?.key === "rats"],
  [["rent"], (q) => placeVerdictQuestion(q)?.key === "rent"],
  [[], seasonQuestion],
  [["area"], walkQuery],
  [["subwaycrime"], subwayCrimeQuery],
  [["restaurantlists"], cuisineAsk],
  // lib/questions imports this module and this one imports it back: called late, not read at load.
  [["ehdp"], (q) => canopyQuestion(q)],
];

/** Ask answers this question itself, or says plainly what it lacks: the bar must not open a map for it. */
export const claimsLocal = (q: string) => asksWhy(q) || asksLotHere(q) || asksPlaceHere(q) || GATED.some(([, test]) => !!test(q));

/** "Why is Sunnyside Yards so expensive?": Ask explains from the place's own facts on the server (ask/explain; the same words as its WHY_Q). */
export const asksWhy = (q: string) => /^\s*(why|how come)\b|\bwhat (makes|explains)\b|\bwhy (is|are|does|do|did|has|have)\b/i.test(q);

/** What a question lacks: a building or a place on screen, or a dataset (`missing-<id>`). */
export type Need = "building" | "unfound" | "which" | "place" | `missing-${string}`;
/** The measure dataset that marks a Need query; features/place/QueryPanel routes it to NeedPanel. */
export const NEED = "ask";
export const needQuery = (need: Need): Query => ({ op: "records", entities: [{ kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: NEED, cat: need }] });

/** Before any route: a question about "this building" or "my neighborhood" with nothing on screen to read. */
export function contextNeed(q: string, c: { search: Pick<ViewSearch, "sel" | "focus" | "query">; building?: string }): Need | undefined {
  if (c.building || addressesIn(q).length || namedBuilding(q)) return undefined;
  if (asksLotHere(q) && !asksStreetNoise(q)) return "building";
  // "Is 1 City Point a good building to rent in?": a building by name, which the address points don't
  // have. Ask for its address rather than open the citywide map (QA-84).
  if (verdictQuestion(q) && /\b(building|apartment|apt|landlord)\b/i.test(q)) return "building";
  // Night noise reads the places the answer on screen is about too ("my street" after Bushwick, QA-127).
  if (hourNoiseQuestion(q) && (asksPlaceHere(q) || asksStreetNoise(q))) return placesHere(c.search).length ? undefined : "place";
  if (asksPlaceHere(q) && !profileEntity(c.search)) return "place";
  return undefined;
}

/** After every route: the first dataset a matching route needs that is not published. */
export function missingNeed(q: string, datasets: Record<string, unknown>): Need | undefined {
  for (const [ds, test] of GATED) {
    const gone = ds.find((d) => !datasets[d]);
    if (gone && test(q)) return `missing-${gone}`;
  }
  if (asksLotHere(q) && !asksStreetNoise(q) && !datasets.buildings) return "missing-buildings";
  return undefined;
}

/**
 * The answer to a question Ask can give from the screen alone: a profile of the place on screen,
 * or the home view for the buildings asked about. A question about "this building" or "my
 * neighborhood" with nothing on screen, or a route whose data isn't published, opens a panel that says so (features/place/NeedPanel). Undefined sends the
 * question to the models. Loaded only when a question is asked.
 */
/** A dataset's categories (key, label, total), from its manifest's headline. */
async function categoriesOf(boot: Boot, ds: string): Promise<Category[]> {
  const man = await loadManifest(boot.root, boot.datasets, ds);
  return (man?.headline as { categories?: Category[] } | undefined)?.categories ?? [];
}
/**
 * "Illegal parking hotspots", "which areas have the most ambulance calls": one dataset (or one of its
 * categories, matched on the category's own words) ranked by place per resident. Only datasets
 * with categories, so a plain "most X" without one stays with the map's rank.
 */
export async function categoryRankQuery(q: string, boot: Boot): Promise<Query | undefined> {
  if (!hotspotAsked(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo) return undefined;
  const p = parseQuestion(q, await loadPlaces(geo));
  const ds = p.place || p.compare ? undefined : p.patch.layers?.find((l) => l !== "boro" && l !== "rent");
  if (!ds || !boot.root.datasets[ds]) return undefined;
  const cats = await categoriesOf(boot, ds);
  if (!cats.length) return undefined;
  return { op: "rank", entities: [{ kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: ds, cat: catOf(q, cats) }] };
}
/** A question comparing two or more neighborhoods, and an answer that leaves one of them out. */
async function dropsCompared(q: string, query: Query, boot: Boot): Promise<boolean> {
  if (!/\b(vs\.?|versus|compared?|or|and)\b/i.test(q)) return false;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return false;
  const cmp = parseQuestion(q, await loadPlaces(geo)).compare;
  if (!cmp || cmp.length < 2) return false;
  const ids = new Set(query.entities.flatMap((e) => e.id.split("+")));
  return cmp.some((x) => !x.id.split("+").some((id) => ids.has(id)));
}
/**
 * "Is Bushwick safe, where exactly", "rats in Astoria, which blocks": a "where" turn after a judgment
 * on a place is its first measure mapped by census tract inside that place, so the follow-up shows
 * where the counts are, not the same verdict again (QA-283).
 */
async function whereInPlace(q: string, c: LocalCtx): Promise<string | undefined> {
  const i = q.lastIndexOf(", ");
  if (i < 0 || turnOf(q.slice(i + 2))?.kind !== "where") return undefined;
  const r = await localRoute(q.slice(0, i), c).catch(() => undefined);
  // A judgment on one place (its neighborhoods and the city), or on several side by side.
  const ids = r?.kind === "query" && r.query.op === "compare" ? (placeVerdictOf(r.query)?.ids ?? (r.query.entities.every((e) => e.kind === "nta") ? r.query.entities.map((e) => e.id) : [])) : [];
  const m = r?.kind === "query" ? r.query.measures[0] : undefined;
  if (!ids.length || !m || !("dataset" in m) || m.dataset === "rent" || !c.boot.root.datasets[m.dataset]) return undefined;
  const view = new URLSearchParams({ q, focus: `nta:${ids.join("+")}`, level: "tract", layers: `${m.dataset},boro`, lens: "amount", ...(m.cat ? { cat: m.cat } : {}) });
  return `/?${view}`;
}
export async function localRoute(q: string, c: LocalCtx): Promise<{ kind: "query"; query: Query } | { kind: "href"; href: string } | undefined> {
  const where = await whereInPlace(q, c);
  if (where) return { kind: "href", href: where };
  const r0 = await routeLocal(q, c);
  // "Is crime going up in Bed-Stuy vs Bushwick": an answer about fewer places than the question
  // compares would drop one without saying so; the models' compare answers it instead.
  // A judgment asked of both ("is Bushwick vs Greenpoint safe") is the side by side on its measures.
  const dropped = r0?.kind === "query" && (await dropsCompared(q, r0.query, c.boot).catch(() => false));
  const side = dropped && c.boot.root.datasets.around ? await compareQuery(q, c.boot).catch(() => undefined) : undefined;
  const r = side ? { kind: "query" as const, query: side } : dropped ? undefined : r0;
  // "What schools are near 350 5th Ave": the schools that address is zoned for (the home view led by
  // them), as for a building named by its name, not every school of one kind in its neighborhood.
  if (homeViewAt(q) === "schools" && addressesIn(q).length === 1) {
    const home = await lotRoute(q, c).catch(() => undefined);
    if (home?.kind === "href") return home;
  }
  const tractOf = (a: string) => addressTract(a, q, c);
  if (r?.kind === "query" && r.query.op === "records") return { kind: "query", query: await atTheAddress(q, r.query, tractOf) };
  // "Is it safe near 350 5th Ave": a question around an address is the same question in the
  // address's neighborhood (QA-198), even where a question at the address would read the building
  // (QA-221), in the borough the question names. The words shown stay as typed.
  const unplaced = !r || (r.kind === "query" && r.query.entities.every((e) => e.kind === "city"));
  const around = nearAddress(q);
  if (around) {
    const tract = await tractOf(around.address).catch(() => undefined);
    if (typeof tract === "object") return { kind: "query", query: needQuery("which") };
    const hood = tract ? await neighborhoodOfTract(tract, c).catch(() => undefined) : undefined;
    const again = hood ? await routeLocal(`${around.rest.replace(/[?.!\s]+$/, "")} in ${hood}`, c).catch(() => undefined) : undefined;
    if (again) return again;
  }
  // "Is it safe near Grand Central": a place known by its name, read the same way, for the
  // neighborhood it is in (QA-132). A name no list knows is left as it was.
  // "Near" a name always means the area around it, as near an address does (QA-221), even when the
  // name is also a building a route reads on its own ("is it safe near the Empire State Building",
  // QA-220/222: the safety answer for its neighborhood, not the building's tract profile).
  const tail = !around ? trailingPlace(q) : undefined;
  // "What's being built near the Empire State Building, will there be construction noise": a building
  // known by its name, and a question about what goes on around it, is that building's block (QA-251).
  if (tail && c.boot.root.datasets.buildings && (blockWorkQuestion(q) || plannedQuestion(q))) {
    const bbl = await bblOfName(tail.name, c.boot).catch(() => undefined);
    if (bbl && blockWorkQuestion(q)) return { kind: "query", query: blockWorkQuery(bbl) };
    if (bbl && "/b/$bbl" in c.routes) return { kind: "href", href: sunHref(bbl, namesParam([tail.name])) };
  }
  const nearName = !!tail && tail.by !== "in";
  const named = unplaced || nearName ? tail : undefined;
  if (named) {
    // The words after the name stay part of the question: "safe at night" (QA-229).
    const at = await neighborhoodOfName(named.name, c).catch(() => undefined);
    const ask = at && `${named.rest} ${at.extra}`.replace(/[?.!\s]+$/, "").trim();
    const again = at && ask && /[a-z]{3}/i.test(ask) ? await routeLocal(`${ask} in ${at.hood}`, c).catch(() => undefined) : undefined;
    if (again) return again;
  }
  return r;
}

/**
 * Where a trip question goes (QA-263): the building it starts from, on its Subway panel (nearest
 * station, lines, next trains); a place that isn't one building, on the subway map there; else the
 * subway map. The question's words stay with the building page.
 */
async function tripHref(trip: Trip, c: { boot: Boot; building?: string; buildingName?: string; routes: Record<string, unknown>; signal: AbortSignal }): Promise<string> {
  const here = fromHere(trip.from) ? c.building : undefined;
  const bbl =
    here ??
    (addressAt(trip.from) ? await bblOfAddress(c.boot, trip.from, c.signal).catch(() => undefined) : await bblOfName(trip.from, c.boot).catch(() => undefined));
  // From the building, the trip box on its Subway panel plans the trip to the place asked about.
  if (bbl && "/b/$bbl" in c.routes) return subwayHref(bbl, here ? (c.buildingName ? namesParam([c.buildingName]) : undefined) : namesParam([trip.from]), trip.to);
  const at = await tripStart(trip.from, c.boot);
  if (!at) return SUBWAY_MAP_HREF;
  // The nearest station opens with its next trains and the walk to it drawn, and its card plans the
  // trip to the place asked about.
  const st = await nearestFrom(c.boot, at).catch(() => null);
  const to = trip.to && !fromHere(trip.to) ? `&to=${encodeURIComponent(trip.to)}` : "";
  return `${subwayMapHref(at[0], at[1])}${st ? `#st=${encodeURIComponent(st.id)}&from=${at[0].toFixed(5)},${at[1].toFixed(5)}&walk=${st.walk}${to}` : ""}`;
}
/** Where a trip asked about starts: a place known by its name, a neighborhood ("Park Slope", whose
 * name the address search would match to some street elsewhere), or an address. */
async function tripStart(from: string, boot: Boot): Promise<[number, number] | undefined> {
  const geo = await loadManifest(boot.root, boot.datasets, "geo").catch(() => undefined);
  const pl = geo?.files?.places && !addressAt(from) ? await loadPlaces(geo) : undefined;
  const p = pl ? parseQuestion(from, pl).place : undefined;
  const hood = p && p.kind !== "address" && !p.loose && p.center ? { ...p, center: middleOf(p, pl!.nta) } : undefined;
  // A neighborhood by its own whole name first: the name index also holds businesses named after one
  // ("Park Slope" something, in Maspeth). A landmark in a neighborhood's name ("Union Square") is
  // where the name index puts it, not the neighborhood's middle.
  if (hood && sameName(hood.name, from)) return [hood.center[0], hood.center[1]];
  const index = await loadNames(boot).catch(() => undefined);
  const lead = index && !addressAt(from) ? findLeading(from, index) : undefined;
  if (lead && !lead.extra.replace(/[^a-z0-9]+/gi, "")) return [lead.place.x, lead.place.y];
  if (hood) return [hood.center[0], hood.center[1]];
  const { findSpot } = await import("../features/park/load");
  const f = await findSpot(boot, from).catch(() => undefined);
  return f && "spot" in f ? [f.spot.lon, f.spot.lat] : undefined;
}
async function nearestFrom(boot: Boot, at: [number, number]) {
  const m = await loadManifest(boot.root, boot.datasets, "subwayfacts");
  if (!m?.files?.map) return null;
  const [{ nearestStation }, file] = await Promise.all([import("./subwayMap"), pubJson<import("./subwayMap").SubwayMapFile>(m.files.map)]);
  return nearestStation(at, file.stations);
}

/**
 * A judgment of the way between two places ("is it safe to walk from A to B"): the same judgment
 * asked of the neighborhoods at either end, one when they share it, side by side when not.
 */
async function judgedWay(q: string, way: Trip, c: LocalCtx): Promise<{ kind: "query"; query: Query } | undefined> {
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const places = await loadPlaces(geo);
  const ends = [way.from, way.to].filter((x) => !fromHere(x));
  const ntas: string[] = [];
  for (const end of ends) {
    const at = await tripStart(end, c.boot);
    const tract = at ? nearestTract(at, places) : undefined;
    const nta = tract ? places.tract[tract]?.[1] : undefined;
    if (nta && !ntas.includes(nta)) ntas.push(nta);
  }
  if (!ntas.length) return undefined;
  // The judgment itself, built straight from the neighborhoods: rewording it as "is A vs B safe" and
  // reading that back lost the places for long official names (QA-303).
  const t = placeVerdictQuestion(q) ?? placeVerdictQuestion("is it safe");
  if (!t || (t.key !== "rent" && !c.boot.root.datasets.acs) || !t.measures.some((m) => c.boot.root.datasets[m.dataset])) return undefined;
  return {
    kind: "query",
    query: {
      op: "compare", entities: [...ntas.slice(0, 4).map((id): EntityRef => ({ kind: "nta", id })), { kind: "city", id: "nyc" }],
      time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: t.measures.map(({ dataset, cat }) => (cat ? { dataset, cat } : { dataset })),
    },
  };
}

/** The neighborhood a place known by its name is in ("Grand Central" is in Midtown). */
async function neighborhoodOfName(name: string, c: LocalCtx): Promise<{ hood: string; extra: string } | undefined> {
  const index = await loadNames(c.boot);
  const lead = index ? findLeading(name, index) : undefined;
  const p = lead?.place;
  const geo = p ? await loadManifest(c.boot.root, c.boot.datasets, "geo") : undefined;
  if (!p || !geo) return undefined;
  const places = await loadPlaces(geo);
  const tract = await tractOfName(p, c.boot, places);
  const nta = tract ? places.tract[tract]?.[1] : undefined;
  const hood = nta ? places.nta[nta]?.[0] : undefined;
  return hood ? { hood, extra: lead.extra } : undefined;
}

/** An address with the borough the question names right after it ("350 5th Ave, Manhattan"), when the address doesn't carry one. */
export function inBoroughNamed(address: string, q: string): string {
  if (BORO_IN.test(address) || /\b1\d{4}\b/.test(address)) return address;
  const i = q.toLowerCase().indexOf(address.toLowerCase());
  const boro = i >= 0 ? /^[\s,]*(?:in\s+)?(manhattan|brooklyn|queens|the bronx|bronx|staten island)\b/i.exec(q.slice(i + address.length))?.[1] : undefined;
  return boro ? `${address}, ${boro}` : address;
}

/** An address in more than one borough, with none named: the question asks which. */
export type Which = { which: true };
/** A borough named anywhere in the question ("near 100 Broadway, Manhattan"). */
const BORO_IN = /\b(manhattan|brooklyn|queens|the bronx|bronx|staten island)\b/i;
/**
 * The census tract of an address a question is asked around, in the borough the question names.
 * With no borough named and that address in two boroughs ("100 Broadway" is in Manhattan and
 * Brooklyn), "which": the question asks which, never a silent pick of one (QA-200).
 */
export async function addressTract(address: string, q: string, c: LocalCtx): Promise<string | Which | undefined> {
  const boro = BORO_IN.exec(q)?.[1];
  if (boro || PLACE_HINT.test(q)) return tractOfAddress(boro ? `${address}, ${boro}` : address, c.signal);
  const boros = await boroughsOfAddress(address, c.signal).catch(() => []);
  if (boros.length < 2) return tractOfAddress(address, c.signal);
  // One copy that towers over the rest (100 Broadway's office tower, not the Brooklyn building) is
  // the one meant, the same as a building question reads it (landmarkOf); two ordinary ones ask which.
  const one = await landmarkOf(c.boot, boros, c.signal).catch(() => undefined);
  const m = one ? await loadManifest(c.boot.root, c.boot.datasets, "buildings").catch(() => undefined) : undefined;
  const block = one && m?.files?.lots ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(one)}.json`).catch(() => null) : null;
  return (one && block?.lots[one]?.t) || { which: true };
}

/** The neighborhood name a census tract is in (the places file). */
async function neighborhoodOfTract(tract: string, c: LocalCtx): Promise<string | undefined> {
  const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo");
  if (!geo) return undefined;
  const places = await loadPlaces(geo);
  const nta = places.tract[tract]?.[1];
  return nta ? places.nta[nta]?.[0] : undefined;
}

/**
 * "Any restaurants near 100 Broadway that failed inspection?": a list that would default to the
 * whole city stays at the one address the question names, as its census tract, the same place a
 * picked address selects (QA-192). Any other query, or an address not found, is left as it was.
 */
export async function atTheAddress(q: string, query: Query, tractOf: (address: string) => Promise<string | Which | undefined>): Promise<Query> {
  if (query.op !== "records" || query.entities.length !== 1 || query.entities[0]!.kind !== "city") return query;
  // A question back to the asker ("which borough?") is about no place.
  if (query.measures.some((m) => "dataset" in m && m.dataset === NEED)) return query;
  const a = addressAt(q);
  if (!a) return query;
  const tract = await tractOf(a).catch(() => undefined);
  if (typeof tract === "object") return needQuery("which");
  return tract ? { ...query, entities: [{ kind: "tract", id: tract }] } : query;
}


async function routeLocal(q: string, c: { search: Pick<ViewSearch, "sel" | "focus" | "query">; boot: Boot; building?: string; /** The on-screen building's name as its page shows it ("350 5th Avenue"). */ buildingName?: string; /** Asked about that building in so many words ("will it flood here"), from its own page. */ about?: boolean; routes: Record<string, unknown>; signal: AbortSignal; onStep: (s: string) => void }):
  Promise<{ kind: "query"; query: Query } | { kind: "href"; href: string } | undefined> {
  // "Is my car OK on 1st Ave & E 17th St?", "alternate side parking tomorrow": the street cleaning
  // map (ADR 0033), at the place asked about (or the building on screen) when there is one.
  if (c.boot.root.datasets.asp && parkingQuestion(q))
    return { kind: "href", href: await parkHref(c.boot, q, c.buildingName) };
  // "Is there a public bathroom near Grand Central": the restrooms layer there, from the follow-up box
  // and Ask as from the search box (QA-275).
  if (c.boot.root.datasets.restrooms && restroomQuestion(q))
    return { kind: "href", href: await restroomHref(c.boot, q, c.buildingName) };
  // "Is it safe to walk from Grand Central to the Empire State Building at night": the judgment for
  // the neighborhoods the way runs through, never a trip plan (QA-303).
  const way = judgesTrip(q) ? tripEnds(q) : undefined;
  if (way) {
    const along = await judgedWay(q, way, c).catch(() => undefined);
    if (along) return along;
  }
  const toOnly = c.building && !judgesTrip(q) ? tripToOf(q) : undefined;
  const trip = c.boot.root.datasets.subwayfacts ? (tripOf(q) ?? (toOnly ? { from: "here", to: toOnly } : undefined)) : undefined;
  if (trip) return { kind: "href", href: await tripHref(trip, c) };
  // Two addresses are two homes to compare, before any reading of the words around them as a map
  // ("compare 350 5th Ave with 1 Stuyvesant Oval" names no measure, and isn't a rent map).
  if (addressesIn(q).length >= 2) return lotRoute(q, c);
  // A building named inside the question ("what did the Empire State Building look like in 1924"):
  // that building, answered as the question with its address would be.
  if (!c.about && !addressesIn(q).length && c.boot.root.datasets.buildings && c.boot.root.datasets.placenames) {
    const inside = await namedInside(q, c.boot).catch(() => undefined);
    if (inside) return lotRoute(q, { ...c, building: inside.bbl, buildingName: inside.name, about: true });
  }
  const prof = profileQuestion(q, c.search);
  if (prof) return { kind: "query", query: prof };
  let ctx = contextNeed(q, c);
  // "Meeting a friend at Grand Central, is there a bathroom nearby": a place named by its own name is
  // the place asked about (QA-275), read below and by the models, not "which neighborhood?".
  if (ctx === "place") {
    const index = await loadNames(c.boot).catch(() => undefined);
    if (index && namedPlaceOf(q, index)) ctx = undefined;
  }
  // "Is my apartment in Stuy Town rent stabilized": a building known by its name is the building
  // asked about, the way the name alone opens it (QA-266), not "which building?".
  if (ctx === "building" && c.boot.root.datasets.buildings) {
    const named = await namedLotIn(q, c.boot).catch(() => undefined);
    if (named) return lotRoute(q, { ...c, building: named.bbl, buildingName: named.name, about: true });
  }
  if (ctx) return { kind: "query", query: needQuery(ctx) };
  // A why-question is for the explanation, not a panel of the numbers.
  if (asksWhy(q)) return undefined;
  // "My heat doesn't work at Stuyvesant Town": the asker's own building, before any neighborhood reading (QA-232).
  // "…is that normal in Bushwick" with no building named: the neighborhood's judgment below, not "which building?".
  if (ownHomeProblem(q) && c.boot.root.datasets.buildings) {
    const own = await lotRoute(q, c);
    const asksBuilding = own?.kind === "query" && own.query.measures.some((m) => "dataset" in m && m.dataset === NEED && m.cat === "building");
    if (own && !(asksBuilding && commonAsked(q))) return own;
  }
  const season = await seasonQuery(q, c).catch(() => undefined);
  if (season) return { kind: "query", query: season };
  const named = asksProfile(q) ? await namedProfileQuery(q, c.boot).catch(() => undefined) : undefined;
  if (named) return { kind: "query", query: named };
  // The city's standouts only for a question about no place: "unusual about Bed-Stuy" is Bed-Stuy's (QA-158).
  const odd = c.boot.root.datasets.standouts && !(await placeNamed(q, c.boot)) ? strangeQuery(q) : undefined;
  if (odd) return { kind: "query", query: odd };
  // "What changed this month": every dataset's latest month against the same month before (monthly set).
  if (c.boot.root.datasets.monthly && changedQuestion(q)) return { kind: "query", query: { op: "trend", entities: [{ kind: "city", id: "nyc" }], time: { kind: "series" }, norm: { kind: "raw" }, measures: [{ preset: "all" }] } };
  const ytd = c.boot.root.datasets.monthly ? await ytdQuery(q, c.boot).catch(() => undefined) : undefined;
  if (ytd) return { kind: "query", query: ytd };
  // "How many noise complaints from 2016 to 2025": that count year by year over the years named.
  const yr = await yearRangeOf(q, c.boot).catch(() => undefined);
  if (yr) return { kind: "query", query: yr };
  const scq = c.boot.root.datasets.subwaycrime ? subwayCrimeQuery(q) : undefined;
  if (scq) return { kind: "query", query: scq };
  const lm = c.boot.root.datasets.landlords ? landlordMeasure(q) : undefined;
  if (lm) return { kind: "query", query: landlordQuery(lm, landlordBorough(q)) };
  // "Who is the landlord of Stuyvesant Town": the building the city's geocoder knows by that name,
  // answered as "who owns 1 Stuyvesant Oval" is, not a map of the neighborhood's business licenses (QA-210).
  const ownerName = c.boot.root.datasets.buildings && !c.building ? ownerOfName(q) : undefined;
  if (ownerName) {
    c.onStep(msg.tpl_step_building_name());
    const bbl = await bblOfName(ownerName, c.boot).catch(() => undefined);
    // A name it doesn't know as one building ("Parkchester" is a neighborhood of many): ask for the address.
    return { kind: "query", query: bbl ? lotFactQuery(bbl, "owner") : needQuery("building") };
  }
  const stq = c.boot.root.datasets.rentstab ? stabQuery(q) : undefined;
  if (stq) return { kind: "query", query: stq };
  const stc = c.boot.root.datasets.rentstab ? await stabCountQuery(q, c.boot).catch(() => undefined) : undefined;
  if (stc) return { kind: "query", query: stc };
  const nh = c.boot.root.datasets["housing-database-project-level"] ? newHomesQuery(q) : undefined;
  if (nh) return { kind: "query", query: nh };
  const tl = c.boot.root.datasets.buildings ? topLotsQuery(q) : undefined;
  if (tl) return { kind: "query", query: tl };
  const cuisine = c.boot.root.datasets.restaurantlists ? cuisineQuery(q) : undefined;
  if (cuisine) return { kind: "query", query: cuisine };
  const food = c.boot.root.datasets.restaurants ? restaurantQuery(q, c.search) : undefined;
  if (food) return { kind: "query", query: food };
  const kinds = await kindPlacesQuery(q, c).catch(() => undefined);
  if (kinds) return { kind: "query", query: kinds };
  const rq = c.boot.root.datasets["311x"] && responseAsked(q) ? responseQuery(q, await categoriesOf(c.boot, "311x").catch(() => [])) : undefined;
  if (rq) return { kind: "query", query: rq };
  const rel = c.boot.root.datasets.rent && c.boot.root.datasets.pluto ? relateRentQuery(q) : undefined;
  if (rel && "dataset" in rel.measures[0]! && c.boot.root.datasets[rel.measures[0].dataset]) return { kind: "query", query: rel };
  const bq = c.boot.root.datasets.bikelanes && c.boot.root.datasets.collisions ? bikeLaneQuery(q) : undefined;
  if (bq) return { kind: "query", query: bq };
  const camQ = c.boot.root.datasets.alpr ? cameraQuery(q, c.search) : undefined;
  if (camQ) {
    // A named neighborhood, tract or borough becomes the query's place, so the map frames it.
    const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo").catch(() => undefined);
    const p = geo && camQ.entities[0]?.kind === "city" && !addressesIn(q).length ? parseQuestion(q, await loadPlaces(geo)).place : undefined;
    // A name over several neighborhoods ("Bushwick" is two) has no single id; the panel reads it from the question.
    const e: EntityRef | undefined = (p?.kind === "nta" || p?.kind === "tract" || p?.kind === "borough") && !p.id.includes("+") ? { kind: p.kind, id: p.id } : undefined;
    return { kind: "query", query: e ? { ...camQ, entities: [e] } : camQ };
  }
  const xq = c.boot.root.datasets.intersections ? intersectionQuery(q) : undefined;
  if (xq) {
    // A named neighborhood ("in Bushwick") becomes the answer's place, as with crime records.
    const geo = xq.entities.length ? undefined : await loadManifest(c.boot.root, c.boot.datasets, "geo").catch(() => undefined);
    const p = geo?.files?.places ? parseQuestion(q, await loadPlaces(geo)).place : undefined;
    const hood: EntityRef[] = p?.kind === "nta" ? p.id.split("+").slice(0, 4).map((id) => ({ kind: "nta" as const, id })) : [];
    return { kind: "query", query: hood.length ? { ...xq, entities: hood } : xq };
  }
  // "Hottest neighborhoods" is a temperature question; the environment set has only heat vulnerability.
  const hot = c.boot.root.datasets.ehdp && /\b(hottest|hotter|coolest|cooler|surface temp\w*)\b/i.test(q) ? await healthQuery(q, c.boot).catch(() => undefined) : undefined;
  if (hot) return { kind: "query", query: hot };
  // "Where are the fewest trees?" asks about cover, which the Health Department measures as canopy;
  // street-tree counts by condition or species stay with the trees set.
  const canopy = c.boot.root.datasets.ehdp && canopyQuestion(q)
    ? await healthQuery(q.replace(/\bgreenest\b/gi, "most tree canopy cover").replace(/\b(trees?|shade|leafy)\b/gi, "tree canopy cover"), c.boot).catch(() => undefined) : undefined;
  if (canopy) return { kind: "query", query: canopy };
  const env = c.boot.root.datasets.environment ? environmentQuery(q) : undefined;
  if (env) {
    // A place named is the answer's place; the panel reads a name over several neighborhoods from the question.
    const geo = await loadManifest(c.boot.root, c.boot.datasets, "geo").catch(() => undefined);
    const at = geo?.files?.places ? airPlace(q, await loadPlaces(geo)).slice(0, 1) : [];
    return { kind: "query", query: { ...env, entities: at } };
  }
  const shq = c.boot.root.datasets.trees ? shareQuery(q) : undefined;
  if (shq) return { kind: "query", query: shq };
  const bpq = c.boot.root.datasets.birthplace ? await birthLocal(q, c.boot).catch(() => undefined) : undefined;
  if (bpq) return { kind: "query", query: bpq };
  const hq2 = c.boot.root.datasets.precincts && c.boot.root.datasets.acs ? await hateLocal(q, c.boot).catch(() => undefined) : undefined;
  if (hq2) return { kind: "query", query: hq2 };
  const pq = c.boot.root.datasets.precincts && c.boot.root.datasets.acs ? precinctQuery(q) : undefined;
  if (pq) return { kind: "query", query: pq };
  const crq = await crimeQuery(q, c).catch(() => undefined);
  if (crq) return { kind: "query", query: crq };
  const gq = c.boot.root.datasets.rent ? gentrifyQuery(q) : undefined;
  if (gq) return { kind: "query", query: gq };
  const aq = c.boot.root.datasets.rent ? affordableQuery(q) : undefined;
  if (aq) return { kind: "query", query: aq };
  const pv = await placeVerdictQuery(q, c).catch(() => undefined);
  if (pv) return { kind: "query", query: pv };
  const sq0 = c.boot.root.datasets.acs && c.boot.root.datasets.nypd ? safetyQuery(q) : undefined;
  if (sq0) return { kind: "query", query: sq0 };
  const wq = c.boot.root.datasets.area ? walkQuery(q) : undefined;
  if (wq) return { kind: "query", query: wq };
  const hq = c.boot.root.datasets.ehdp ? await healthQuery(q, c.boot).catch(() => undefined) : undefined;
  if (hq) return { kind: "query", query: hq };
  const nq = c.boot.root.datasets.noise311 ? await nightNoisePlace(q, c.boot, c.search).catch(() => undefined) : undefined;
  if (nq) return { kind: "query", query: nq };
  const tq = await placeTrendQuery(q, c).catch(() => undefined);
  if (tq) return { kind: "query", query: tq };
  const kq = c.boot.root.datasets.acs ? await categoryRankQuery(q, c.boot).catch(() => undefined) : undefined;
  if (kq) return { kind: "query", query: kq };
  const csq = c.boot.root.datasets.around ? await changeSinceQuery(q, c.boot).catch(() => undefined) : undefined;
  if (csq) return { kind: "query", query: csq };
  const cq = c.boot.root.datasets.around ? await compareQuery(q, c.boot).catch(() => undefined) : undefined;
  if (cq) return { kind: "query", query: cq };
  const tm = c.building && c.boot.root.datasets.landlords && c.boot.root.datasets.owners ? thisLandlordMeasure(q) : undefined;
  if (tm) {
    c.onStep(msg.tpl_step_landlords());
    const net = await networkOfLot(c.boot, c.building!).catch(() => undefined);
    if (net) return { kind: "query", query: networkQuery(net.id, tm) };
  }
  return lotRoute(q, c);
}

/** The census tract (2020 GEOID) at an address, through the address index (/api/v1/search). */
async function tractOfAddress(address: string, signal?: AbortSignal): Promise<string | undefined> {
  const r = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(address)}`, { signal });
  if (!r.ok) return undefined;
  return ((await r.json()) as { data?: { tract?: string | null }[] }).data?.[0]?.tract ?? undefined;
}

export type LocalCtx = Parameters<typeof routeLocal>[1];
/** A borough or a ZIP in the question: the address is pinned to one borough. */
const PLACE_HINT = /\b(manhattan|brooklyn|bklyn|bk|queens|qns|bronx|bx|staten island|si|new york,? ny|ny 1\d{4}|1[01]\d{3})\b/i;
/** A building question: its addresses resolved to lots, then its page, its view, or the homes side by side. */
async function lotRoute(q: string, c: LocalCtx): Promise<{ kind: "query"; query: Query } | { kind: "href"; href: string } | undefined> {
  // Homes side by side without the building files (a server that hasn't built them): each address's
  // census tract, which /compare reads from the area sets, the same as adding a home there would.
  const many = addressesIn(q, 4);
  if (many.length >= 2 && "/compare" in c.routes && !c.boot.root.datasets.buildings) {
    c.onStep(msg.tpl_step_addresses());
    const tracts = await Promise.all(many.map((a) => tractOfAddress(a, c.signal).catch(() => undefined)));
    if (tracts.some((t) => !t)) return undefined;
    const sq = serializeQuery({ ...lotQuery([]), op: "compare", entities: tracts.map((id): EntityRef => ({ kind: "tract", id: id! })) });
    return { kind: "href", href: `/compare?${new URLSearchParams({ e: sq.e!, n: namesParam(many)! })}` };
  }
  let plan = "/compare" in c.routes && c.boot.root.datasets.buildings ? lotPlan(q, c.building, c.about) : undefined;
  const gone = missingNeed(q, c.boot.root.datasets);
  // A problem in the asker's own home with no address: the home by its name, else ask for the address (QA-232).
  if (!plan && !gone && "/compare" in c.routes && c.boot.root.datasets.buildings && ownHomeProblem(q)) {
    const name = homeNameIn(q);
    if (name) c.onStep(msg.tpl_step_building_name());
    // No name: the building on screen is the asker's, as "this building" would be.
    const bbl = name ? ((await bblOfName(name, c.boot).catch(() => undefined)) ?? (await namedLotIn(q, c.boot).catch(() => undefined))?.bbl) : c.building;
    if (!bbl) return { kind: "query", query: needQuery("building") };
    plan = { bbls: [bbl] };
  }
  if (!plan) return gone ? { kind: "query", query: needQuery(gone) } : undefined;
  c.onStep("addresses" in plan ? msg.tpl_step_address() : msg.tpl_step_building_screen());
  let picked: string | undefined;
  // One address, no borough or ZIP, and that number on that street in two boroughs: ask which (QA-85).
  if ("addresses" in plan && plan.addresses.length === 1 && !PLACE_HINT.test(q)) {
    const boros = await boroughsOfAddress(plan.addresses[0]!, c.signal).catch(() => []);
    // One of them a landmark ("350 5th Ave" is the Empire State Building, not the Brooklyn one): that
    // one, by its size, rather than asking (QA, Nov 30). Two ordinary buildings still ask.
    if (boros.length > 1) {
      const one = await landmarkOf(c.boot, boros, c.signal).catch(() => undefined);
      if (!one) return { kind: "query", query: needQuery("which") };
      picked = one;
    }
  }
  // A borough typed after the address ("350 5th Ave, Manhattan") is the one meant, always (QA-221).
  const bbls = picked ? [picked] : "bbls" in plan ? plan.bbls : await Promise.all(plan.addresses.map((a) => bblOfAddress(c.boot, inBoroughNamed(a, q), c.signal).catch(() => undefined)));
  // An address the city's address points don't have: say so and ask again, never a model's guess.
  if (bbls.some((b) => !b)) return "addresses" in plan && plan.addresses.length === 1 ? { kind: "query", query: needQuery("unfound") } : undefined;
  if (bbls.length === 1 && c.boot.root.datasets.noise311 && hourNoiseQuestion(q)) return { kind: "query", query: nightNoiseQuery([{ kind: "lot", id: bbls[0]! }], noiseHourAsked(q)) };
  if (bbls.length === 1 && heatQuestion(q)) return { kind: "query", query: heatQuery(bbls[0]!) };
  if (bbls.length === 1 && verdictQuestion(q) && !laneAsked(q)) return { kind: "query", query: verdictQuery(bbls[0]!) };
  const lane = bbls.length === 1 && laneAsked(q) ? laneOf(q) : undefined;
  if (lane && lane !== "rodent") return { kind: "query", query: laneQuery(bbls[0]!, lane) };
  if (bbls.length === 1 && ratQuestion(q)) return { kind: "query", query: ratQuery(bbls[0]!) };
  // The building on screen goes by the name its page showed, not the tax lot's address (QA-88 note:
  // "350 5th Avenue", not "338 5th Avenue").
  const asked = "addresses" in plan ? namesParam(plan.addresses) : c.buildingName ? namesParam([c.buildingName]) : undefined;
  if (bbls.length === 1 && "/b/$bbl" in c.routes && THEN.test(q)) return { kind: "href", href: thenHref(bbls[0]!, asked) };
  if (bbls.length === 1 && "/b/$bbl" in c.routes && (sunQuestion(q) || (c.boot.root.datasets.planned && plannedQuestion(q))))
    return { kind: "href", href: sunHref(bbls[0]!, asked) };
  if (bbls.length === 1 && blockWorkQuestion(q)) return { kind: "query", query: blockWorkQuery(bbls[0]!) };
  if (bbls.length === 1 && "/b/$bbl" in c.routes && c.boot.root.datasets.subwayfacts && subwayDetailQuestion(q))
    return { kind: "href", href: subwayHref(bbls[0]!, asked) };
  if (bbls.length === 1 && subwayQuestion(q) && c.boot.root.datasets.lotfacts) return { kind: "query", query: subwayQuery(bbls[0]!) };
  // "Who owns it", "what did it last sell for": the answer as a sentence, not the page to search (features/place/LotFact).
  const fact = bbls.length === 1 ? lotFactAsked(q) : undefined;
  if (fact) return { kind: "query", query: lotFactQuery(bbls[0]!, fact) };
  const sq = serializeQuery(lotQuery(bbls as string[]));
  // The addresses as asked go along, so each page names the home by them, not only by the lot's address.
  const n = asked;
  const home = `/compare?${new URLSearchParams({ e: sq.e!, ...(n ? { n } : {}) })}`;
  return { kind: "href", href: bbls.length === 1 && "/b/$bbl" in c.routes ? lotHref(q, bbls[0]!, home, n) : home };
}
