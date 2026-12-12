// Questions Ask answers from the screen and address index, with no model call (ADR 0015).
import { MAX_SEL, serializeQuery, type EntityRef, type MeasureRef, type Query, type ViewSearch } from "@bludhaven/schema";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import { m as msg } from "../paraglide/messages.js";
import { addressAt, addressesIn, namedBuilding, nearAddress, ownerOfName } from "./addresses";
import { namesParam } from "./asked";
import { birthAsked, birthQuery, withoutCountry } from "./birthplace";
import type { Boot } from "./boot";
import { bblOfAddress, boroughsOfAddress, networkOfLot } from "./building";
import { catOf } from "./categoryRank";
import { crimeKindsAsked, violenceAsked } from "./crime";
import { cuisineAsk, cuisineCat } from "./cuisines";
import { loadManifest, loadPlaces, type Places } from "./data";
import type { Category } from "./eventFrame";
import { turnOf } from "./followup";
import { BORO_FIPS_LOWER, matchBoroughFips } from "./geo";
import { hateAsked, hateQuery } from "./hate";
import { pickAsked, pickMeasure, type EhdpIndex } from "./health";
import { laneAsked, laneOf } from "./lotLane";
import { THEN, homeViewAt, lotSection } from "./lotSection";
import { findLeading, findName, loadNames, lotOfName, namedLotOf, namedPlaceOf, nearestTract, tractOfName } from "./namedPlaces";
import { parkHref, parkingQuestion } from "./parkAsk";
import { DATASET_WORDS, geocodeAll, parseQuestion, trailingPlace, type Parsed } from "./parse";
import { commonAsked, MEASURE_TOPIC, measureTopic, PLACE_TOPICS, placeTopicOf, placeVerdictOf, topicsNamed } from "./placeVerdict";
import { asksProfile, profileEntity, profileQuery, profileQuestion } from "./profile";
import { pubJson } from "./pub";
import { canopyQuestion, hotspotAsked, hourNoiseQuestion, noiseHourAsked, responseAsked, restaurantAsk, trendQuestion } from "./questions";
import { seasonQuestion } from "./rentSeasons";
import { restroomHref, restroomQuestion } from "./restroomAsk";
import { lineAsked } from "./subwayLine";
import { perHomeAsked, topLotsAsked } from "./topLots";
import { fromHere, judgesTrip, SUBWAY_MAP_HREF, subwayMapHref, tripEnds, tripOf, tripToOf, type Trip } from "./tripAsk";
import { middleOf, sameName } from "./tripWhere";
import { yearRangeOf } from "./yearRange";

export { addressesIn, parkingQuestion };

type RouteHit = { kind: "query"; query: Query } | { kind: "href"; href: string };
type SearchPick = Pick<ViewSearch, "sel" | "focus">;

const CITY: EntityRef[] = [{ kind: "city", id: "nyc" }];
const SERIES = { kind: "series" } as const;
const PER_RES = { kind: "per", denominator: "residents" } as const;
const PER_HOMES = { kind: "per", denominator: "homes" } as const;
const SELF_RE = /\b(this|my|our)\b/i;
const HERE_RE = /\b(my|our|this|here|the selected)\b/i;
const NEAR_HERE_RE = /\b(near me|nearby|around me|here|this (place|area|neighbou?rhood|tract)|my (area|neighbou?rhood|block))\b/i;

const qOf = (op: Query["op"], measures: Query["measures"], opts?: { entities?: EntityRef[]; time?: Query["time"]; norm?: Query["norm"] }): Query =>
  ({ op, entities: opts?.entities ?? [], time: opts?.time ?? { kind: "latest" }, norm: opts?.norm ?? { kind: "raw" }, measures });
const lotRec = (bbl: string, dataset: string, cat: string, opts?: { time?: Query["time"]; norm?: Query["norm"] }): Query =>
  qOf("records", [{ dataset, cat }], { entities: [{ kind: "lot", id: bbl }], ...opts });
const boroEnt = (id?: string): EntityRef[] => (id ? [{ kind: "borough", id }] : []);
const ntaEnts = (id: string): EntityRef[] => id.split("+").slice(0, 4).map((x) => ({ kind: "nta", id: x }));
const toRef = ({ dataset, cat }: { dataset: string; cat?: string }): MeasureRef => (cat ? { dataset, cat } : { dataset });

const bblHref = (bbl: string, hash: string, asked?: string, extra?: Record<string, string | undefined>): string => {
  const params = new URLSearchParams(Object.entries({ a: asked, ...extra }).filter((e): e is [string, string] => !!e[1])).toString();
  return `/b/${bbl}${params ? `?${params}` : ""}${hash ? `#${hash}` : ""}`;
};

async function loadGeoPlaces(boot: Boot): Promise<Places | undefined> {
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  return geo?.files?.places ? loadPlaces(geo) : undefined;
}
async function parseGeo(q: string, boot: Boot, text = q): Promise<Parsed | undefined> {
  const places = await loadGeoPlaces(boot);
  return places ? parseQuestion(text, places) : undefined;
}

const ntaOrTractEntities = (p: Parsed["place"]): EntityRef[] =>
  p && (p.kind === "nta" || p.kind === "tract") ? p.id.split("+").slice(0, 4).map((id) => ({ kind: p.kind as "nta" | "tract", id })) : [];
const placeEntities = (p: Parsed["place"], here?: EntityRef): EntityRef[] =>
  p?.kind === "nta" ? ntaEnts(p.id) : p?.kind === "borough" ? [{ kind: "borough", id: p.id }] : here?.kind === "nta" ? [here] : CITY;

// ---- building & address helpers -------------------------------------------------------------

export function withAddress(q: string, address: string): string {
  const old = addressesIn(q, 1)[0] ?? addressAt(q);
  const i = old ? q.toLowerCase().indexOf(old.toLowerCase()) : -1;
  return i < 0 ? `${q.replace(/[?.!\s]+$/, "")} at ${address}` : q.slice(0, i) + address + q.slice(i + old!.length);
}

const THIS_LOT_RE = /\b(this|my|our|the|that) (building|address|apartment|apt|place|block|street|landlord|owner)\b|\b(is|was) (this|it) (an? |the )?(\w+ ){0,2}(building|apartment|apt|place|landlord)\b|\b(rent|live|living|move|lease) (here|there)\b|\bnext door\b|\bnearest (subway|train|station|school)\b|\bwho owns (it|this)\b|\b(is|was) (this|it) (a|an) (good|bad|decent|okay|ok|safe|nice|well-run)?\s*(building|apartment|apt|place|landlord)\b|\bshould i (rent|live|move|sign|take) (here|this|it)\b/i;

export const lotQuery = (bbls: string[]): Query =>
  qOf(bbls.length > 1 ? "compare" : "profile", [{ preset: "home" }], { entities: bbls.map((id): EntityRef => ({ kind: "lot", id })) });

export function lotPlan(q: string, onScreen: string | undefined, about = false): { addresses: string[] } | { bbls: string[] } | undefined {
  const named = namedBuilding(q);
  const a = addressesIn(q).length ? addressesIn(q) : named ? [named] : [];
  if (a.length) return { addresses: a.slice(0, 4) };
  return onScreen && (about || THIS_LOT_RE.test(q)) ? { bbls: [onScreen] } : undefined;
}

export function lotHref(q: string, bbl: string, homeView: string, asked?: string): string {
  const lead = homeViewAt(q);
  if (lead !== null) return lead ? `${homeView}${homeView.includes("?") ? "&" : "?"}at=${lead}` : homeView;
  return bblHref(bbl, lotSection(q) ?? "", asked);
}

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
  return top && top.floors >= 10 && (!next || top.floors >= 3 * Math.max(1, next.floors)) && known.length === labels.length ? top.bbl : undefined;
}

export async function bblOfName(name: string, boot?: Boot): Promise<string | undefined> {
  const index = boot ? await loadNames(boot) : undefined;
  const lot = index ? (() => { const n = findName(name, index); return n ? lotOfName(n) : undefined; })() : undefined;
  if (lot) return lot;
  const clean = (x: string) => x.toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const want = clean(name);
  return (await geocodeAll(name)).find((h) => !!h.place.bbl && clean(h.place.name.split(",")[0]!) === want)?.place.bbl;
}

export function lotFactAsked(q: string): "owner" | "sale" | undefined {
  const s = q.toLowerCase();
  if (/\b(violations?|complaints?|evict\w*|network|other buildings|what else)\b/.test(s)) return undefined;
  if (/\bwho (?:owns|is the owner|is the landlord|is my landlord|runs|manages)\b|\b(?:owner|landlord) of\b|\bowned by\b/.test(s)) return "owner";
  return /\b(?:last )?(?:sold|sell|sale price)\b|\bsell for\b|\bwhat did (?:it|this|the) .{0,30}(?:sell|go) for\b/.test(s) ? "sale" : undefined;
}

export const sunQuestion = (q: string) =>
  (/\b(sun|sunny|sunnier|sunniest|sunlit|sunlight|sunshine|daylight|natural light|south[- ]facing|bright|dark)\b/i.test(q) ||
    /\b(?:how much|enough|good|much|any|direct|more|less) light\b|\bget(?:s|ting)? (?:\w+ )?light\b/i.test(q)) &&
  !/\b(sunset park|sunnyside|dark ?sky|light (?:pollution|rail)|street ?lights?|traffic lights?)\b/i.test(q);
export const plannedQuestion = (q: string) =>
  /\b(being built|getting built|will be built|(?:building|tower|anything|something)s? (?:is |are )?going up|new (?:buildings?|towers?|developments?|construction)|towers?|high[- ]rises?)\b/i.test(q) &&
  /\b(next door|next to|nearby|near|beside|around|across|behind|adjacent|block|street|me|us|here|this)\b/i.test(q);
export const thenHref = (bbl: string, asked?: string) => bblHref(bbl, "then", asked);
export const sunHref = (bbl: string, asked?: string) => bblHref(bbl, "sunlight", asked);
export const subwayHref = (bbl: string, asked?: string, to?: string) => bblHref(bbl, "subway", asked, { to });

const blockWorkQuestion = (q: string) =>
  /\b(construction|permits?|renovat\w*|demoli\w*|scaffold\w*|jackhammer\w*|being built|going up|job filings?)\b/i.test(q) &&
  /\b(next door|nearby|near|block|street|neighbou?rs?|neighbou?ring|around|adjacent|beside)\b/i.test(q);
export const subwayQuestion = (q: string) => /\b(subway|train|station|metro)s?\b/i.test(q) && /\b(nearest|closest|how far|far from|near(by)?|walk\w*|distance)\b/i.test(q);
export const subwayDetailQuestion = (q: string) =>
  /\b(subway|trains?|stations?|metro|mta)\b/i.test(q) &&
  /\b(elevators?|escalators?|lifts?|broken|out of service|step[- ]free|accessible|wheelchair|strollers?|stairs|delays?|late|reliab\w*|on time|crowd\w*|busy|packed|rush hour|how bad|next trains?|arrivals?|elevated|el train|overhead|noisy|loud|1 am|2 am|3 am|4 am|overnight|late night)\b/i.test(q);
export const subwayQuery = (bbl: string): Query => lotRec(bbl, "transit", "near");
const heatQuestion = (q: string) => /\b(heat(?:ing)?|hot water|radiators?|boiler|cold)\b/i.test(q) && !/\b(heat (?:wave|index|island)|hottest|summer|temperature)\b/i.test(q);
export const ratQuestion = (q: string) => /\b(rats?|mice|mouse|rodents?|vermin)\b/i.test(q) && !/\b(restaurants?|eater(y|ies)|bed ?bugs?)\b/i.test(q);
export const ratQuery = (bbl: string): Query => lotRec(bbl, "buildings", "rats");
export const verdictQuestion = (q: string) =>
  !/\b(neighbou?rhood|area|block|street|school|subway|train|crime|safe|safety|flood|noise|noisy)\b/i.test(q) &&
  (/\b(red flags?|should i (?:rent|live|move|sign|take)|worth renting)\b/i.test(q) ||
    (/\b(good|bad|decent|okay|ok|worth|recommend\w*|avoid)\b/i.test(q) && /\b(building|apartment|apt|place|rent|renting|live|living|move|lease|landlord|here)\b/i.test(q)));

// ---- place & topic query builders -----------------------------------------------------------

export const nightNoiseQuery = (es: EntityRef[], hour: "night" | "day" = "night"): Query =>
  qOf("trend", [{ dataset: "noise311", cat: hour }], { entities: es.slice(0, 4), time: SERIES, norm: PER_RES });

export function placesHere(s: Pick<ViewSearch, "sel" | "focus" | "query">): EntityRef[] {
  const one = profileEntity(s);
  if (one) return [one];
  const parts = (v?: string) => {
    const m = v && /^(tract|nta):([A-Za-z0-9]{1,16}(?:\+[A-Za-z0-9]{1,16}){1,3})$/.exec(v);
    return m ? m[2]!.split("+").map((id): EntityRef => ({ kind: m[1] as "tract" | "nta", id })) : [];
  };
  const each = s.sel.map((v) => /^(tract|nta):([A-Za-z0-9]{1,16})$/.exec(v));
  if (s.sel.length > 1 && s.sel.length <= 4 && each.every((m) => m && m[1] === each[0]![1]))
    return each.map((m): EntityRef => ({ kind: m![1] as "tract" | "nta", id: m![2]! }));
  if (s.sel.length || s.focus) return s.sel.length === 1 ? parts(s.sel[0]) : !s.sel.length ? parts(s.focus) : [];
  const es = s.query?.entities ?? [], kind = es[0]?.kind;
  return es.length && es.length <= 4 && (kind === "nta" || kind === "tract") && es.every((e) => e.kind === kind) ? es : [];
}

export const asksStreetNoise = (q: string) => hourNoiseQuestion(q) && /\b(?:my|our) (?:street|block)\b/i.test(q);

export async function nightNoisePlace(q: string, boot: Boot, search?: Pick<ViewSearch, "sel" | "focus" | "query">): Promise<Query | undefined> {
  if (!hourNoiseQuestion(q)) return undefined;
  const p = await parseGeo(q, boot);
  if (!p) return undefined;
  const named = ntaOrTractEntities(p.place);
  if (named.length) return nightNoiseQuery(named, noiseHourAsked(q));
  const here = search && (asksStreetNoise(q) || asksPlaceHere(q)) ? placesHere(search).filter((e) => e.kind === "nta" || e.kind === "tract") : [];
  return here.length ? nightNoiseQuery(here, noiseHourAsked(q)) : undefined;
}

export const placeVerdictQuestion = (q: string) => (trendQuestion(q) ? undefined : placeTopicOf(q));
function commonMeasure(q: string, p: Parsed): { dataset: string; cat?: string } | undefined {
  if (!commonAsked(q) || trendQuestion(q)) return undefined;
  const layer = p.patch.layers?.find((l) => l !== "boro" && l !== "rent");
  return layer ? (p.patch.cat ? { dataset: layer, cat: p.patch.cat } : { dataset: layer }) : undefined;
}

async function placeVerdictQuery(q: string, c: { search: SearchPick; boot: Boot }): Promise<Query | undefined> {
  const t0 = placeVerdictQuestion(q);
  if (!t0 && !commonAsked(q)) return undefined;
  const p = await parseGeo(q, c.boot);
  if (!p || p.compare) return undefined;
  const cm = t0 ? undefined : commonMeasure(q, p);
  const t = t0 ?? (cm ? measureTopic(`${MEASURE_TOPIC}${cm.dataset}${cm.cat ? `.${cm.cat}` : ""}`) : undefined);
  if (!t || (t.key !== "rent" && !c.boot.root.datasets.acs) || !t.measures.some((m) => c.boot.root.datasets[m.dataset])) return undefined;
  const here = !p.place && HERE_RE.test(q) ? profileEntity(c.search) : undefined;
  const measures = t.measures.map(toRef);
  if (p.place?.kind === "borough" && t.key !== "rent")
    return qOf("compare", measures, { entities: [{ kind: "borough", id: p.place.id }, ...CITY], norm: PER_RES });
  const ids = p.place?.kind === "nta" ? p.place.id.split("+").slice(0, 4) : here?.kind === "nta" ? [here.id] : [];
  return ids.length ? qOf("compare", measures, { entities: [...ids.map((id): EntityRef => ({ kind: "nta", id })), ...CITY], norm: PER_RES }) : undefined;
}

const walkQuery = (q: string): Query | undefined =>
  /\b(walkab\w*|walk to everything|pedestrian[- ]friendly|most to walk to)\b/i.test(q) && !SELF_RE.test(q)
    ? qOf("rank", [{ dataset: "area", cat: "walk" }], { norm: { kind: "per", denominator: "km2" } }) : undefined;

const SUBWAY_GRAIN_Q = /\b(subway|train|metro|mta)\s+(stations?|stops?|lines?)\b|\b(stations?|lines?)\b.{0,30}\b(subway|metro)\b|\bestaci(?:ó|o)n(?:es)? de(?:l)? metro\b|\bl[ií]neas? de(?:l)? metro\b/i;
const SUBWAY_CRIME_WORDS = /\b(crimes?|criminal|dangerous|safe|safer|safest|unsafe|felon\w*|assaults?|robber\w*|violent|violence|attacks?|crimen\w*|delitos?|peligros\w*|segur[ao]s?|m[aá]s segur[ao]s?|violen\w*|asaltos?|robos?)\b/i;
export function subwayCrimeQuery(q: string): Query | undefined {
  if (!SUBWAY_GRAIN_Q.test(q) || !SUBWAY_CRIME_WORDS.test(q)) return undefined;
  const grain = /\blines?\b|\bl[ií]neas?\b/i.test(q) ? "line" : "station";
  const low = /\b(safe|safer|safest|least|fewest|lowest|segur\w*|menos)\b/i.test(q);
  const rate = /\b(dangerous|risk\w*|per (rider|ride|passenger)|chance|peligros\w*)\b/i.test(q) || (grain === "line" && !/\b(most|more|m[aá]s) (crimes?|crimen\w*|delitos?)\b/i.test(q));
  const kind = /\b(violent|violence|assaults?|robber\w*|attacks?|violen\w*|asaltos?|robos?)\b/i.test(q) ? "violent" : "major";
  return qOf("rank", [{ dataset: "subwaycrime", cat: `${grain}-${low ? "low" : rate ? "rate" : "count"}-${kind}` }]);
}

export const landlordBorough = matchBoroughFips;

export function cuisineQuery(q: string): Query | undefined {
  const x = cuisineAsk(q);
  return x ? qOf("rank", [{ dataset: "cuisines", cat: cuisineCat(x) }], { entities: x.grain === "borough" ? [] : boroEnt(landlordBorough(q)) }) : undefined;
}

const LANDLORD_Q = /\b(worst|bad|most|top|biggest|which)\b.*\b(landlords?|owners?|management compan(?:y|ies)|property managers?)\b/i;
const LANDLORD_Q_ES = /(?:^|[\s¿])(?:peor\w*|m[aá]s|qu[eé]|cu[aá]les)\s.*\b(?:caseros?|dueños?|propietarios?|arrendadores?)\b|\b(?:caseros?|dueños?|propietarios?)\b.*(?:\bpeor\w*|\bm[aá]s(?:\s|$))/i;
export function landlordMeasure(q: string): string | undefined {
  if (!(LANDLORD_Q.test(q) || LANDLORD_Q_ES.test(q)) || /\b(this|my|our|mi|mis|este|nuestro)\b/i.test(q)) return undefined;
  const s = q.toLowerCase();
  if (/\b(heat|heating|hot water|calefacci[oó]n|agua caliente)\b/.test(s)) return "heat";
  return /evict|desaloj/.test(s) ? "evict" : /court|litigat|harass|su(e|ed|ing)\b|corte|demand|acoso/.test(s) ? "litig" : /complain|queja/.test(s) ? "hpdcomp" : /\bdob\b/.test(s) ? "dobviol" : /\becb\b/.test(s) ? "ecb" : "hpdviol";
}

const THIS_LANDLORD_Q = /\b(landlord|owner|management|llc)s?\b.*\b(violation|complain|evict|court|su(e|ed|ing)|harass|bad|good|record|problem)|\b(violation|complain|evict|court|record)s?\b.*\b(landlord|owner)\b/i;
export function thisLandlordMeasure(q: string): string | undefined {
  if (!THIS_LANDLORD_Q.test(q) || !/\b(this|my|our|the|that)\b/i.test(q)) return undefined;
  const s = q.toLowerCase();
  return /evict/.test(s) ? "evict" : /court|harass|su(e|ed|ing)\b/.test(s) ? "litig" : /complain/.test(s) ? "hpdcomp" : "hpdviol";
}

const SAFETY_Q = /\b(safest|safe|most dangerous|dangerous|least safe|unsafe)\b.*\b(neighbou?rhoods?|areas?|places?|parts? of|tracts?|zip codes?|zips?)\b/i;
export const safetyQuery = (q: string): Query | undefined =>
  !SAFETY_Q.test(q) || SELF_RE.test(q) ? undefined : qOf("rank", [
    { dataset: "nypd", cat: "felony" }, { dataset: "shootings" }, { dataset: "collisions", cat: "pedestrians_injured" },
    ...(/\b(famil\w*|kids?|child(ren)?|raise|raising)\b/i.test(q) ? [{ dataset: "area", cat: "park" }, { dataset: "schools" }] : []),
  ], { entities: boroEnt(matchBoroughFips(q)), norm: PER_RES });

export function precinctQuery(q: string): Query | undefined {
  if (!/\bprecincts?\b/i.test(q) || !/\b(most|which|worst|highest|top|fewest|least|lowest|safest|rank)/i.test(q) || SELF_RE.test(q)) return undefined;
  const s = q.toLowerCase();
  const cat = /shoot/.test(s) ? "shootings" : /arrest/.test(s) ? "arrests" : /felon|violent|serious/.test(s) ? "complaints-f" : "complaints";
  return qOf("rank", [{ dataset: "precincts", cat }], { norm: PER_RES });
}

const heatComplaint = (q: string) => /\bheat (and hot water )?(complaints?|calls?|reports?|violations?|problems?|outages?|issues?)\b|\bno heat\b|\bwithout heat\b/i.test(q);
export function environmentQuery(q: string): Query | undefined {
  if (SELF_RE.test(q) || heatComplaint(q)) return undefined;
  const s = q.toLowerCase();
  const cat = /\b(hottest|heat|heat ?waves?|coolest|summer heat)\b/.test(s) ? "hvi"
    : /\b(no2|nitrogen)\b/.test(s) ? "no2" : /\bozone|\bo3\b/.test(s) ? "o3"
    : /\b(air quality|air pollution|polluted|pollution|pm ?2\.?5|fine particles|smog|dirtiest air|cleanest air)\b/.test(s) ? "pm25" : undefined;
  return cat && /\b(where|which|worst|best|most|least|hottest|coolest|neighbou?rhoods?|areas?|zip|places?)\b/.test(s)
    ? qOf("rank", [{ dataset: "environment", cat }]) : undefined;
}

export const cameraWords = (q: string) => /\b(flock( safety)?|deflock|a?lprs?|licen[cs]e[ -]?plate (readers?|cameras?|scanners?)|plate (readers?|scanners?)|surveillance cameras?)\b/i.test(q);
export const cameraQuery = (q: string, s: SearchPick): Query | undefined =>
  cameraWords(q) ? qOf("records", [{ dataset: "alpr" }], { entities: [(NEAR_HERE_RE.test(q) ? profileEntity(s) : undefined) ?? CITY[0]!] }) : undefined;

export function intersectionQuery(q: string): Query | undefined {
  const s = q.toLowerCase();
  const cyc = /\b(cyclists?|bikers?|bicycl|bikes?)\b/.test(s) && /\b(hit|struck|injur|hurt|crash|killed|dangerous)/.test(s);
  const ped = /\b(pedestrians?|walkers?)\b/.test(s) && /\b(hit|struck|injur|hurt|crash|killed|dangerous)/.test(s);
  if ((!/\b(intersections?|corners?|crossings?)\b/.test(s) && !cyc && !ped) || SELF_RE.test(s) || !/\b(most|worst|dangerous|deadl|where|which|top)/.test(s)) return undefined;
  return qOf("rank", [{ dataset: "intersections", cat: cyc ? "cyc" : ped ? "ped" : "severity" }], { entities: boroEnt(matchBoroughFips(s)) });
}

export function responseQuery(q: string, cats: readonly Category[] = []): Query | undefined {
  const s = q.toLowerCase();
  if (!responseAsked(s)) return undefined;
  const cat = catOf(s.replace(/\bloud\b/g, "noise").replace(/\b(311|longest|slowest|fastest|close|closed|unanswered|ignored|response|time|wait)\b/g, " "), cats);
  return qOf("rank", [{ dataset: "311x", cat: cat ? `days_open-${cat}` : "days_open" }]);
}

export function shareQuery(q: string): Query | undefined {
  const s = q.toLowerCase();
  if (!/\btrees?\b/.test(s) || SELF_RE.test(s)) return undefined;
  const cats = /\b(dying|dead|die|unhealthy|sick|poor (health|condition|shape)|worst health|in bad shape)\b/.test(s) ? ["poor", "unknown"]
    : /\b(healthiest|healthy|best health|thriving|good (health|condition|shape))\b/.test(s) ? ["good"] : undefined;
  return cats ? qOf("rank", [{ dataset: "share", cat: "trees" }, ...cats.map((cat) => ({ dataset: "trees", cat }))]) : undefined;
}

export function restaurantQuery(q: string, s: SearchPick): Query | undefined {
  const cat = restaurantAsk(q);
  return cat ? qOf("records", [{ dataset: "restaurants", cat }], { entities: [(NEAR_HERE_RE.test(q) ? profileEntity(s) : undefined) ?? CITY[0]!] }) : undefined;
}

const topLotsQuery = (q: string): Query | undefined =>
  topLotsAsked(q) ? qOf("rank", [{ dataset: "buildings", cat: "open" }], { norm: perHomeAsked(q) ? PER_HOMES : { kind: "raw" } }) : undefined;

export function affordableQuery(q: string): Query | undefined {
  const s = q.toLowerCase(), line = lineAsked(q);
  if (!/\b(cheap\w*|affordable|inexpensive|low(est)? rents?|least expensive|budget)\b/.test(s) || !(line || /\b(neighbou?rhoods?|areas?|places?|parts? of|where|apartments?|apts?|studios?|bedrooms?|\d ?br|\d ?beds?|rentals?)\b/.test(s))) return undefined;
  if (!(line || /\b(crime|safe\w*|felon\w*|near|close to|within|commute|still|anymore|left)\b/.test(s)) || SELF_RE.test(s)) return undefined;
  return qOf("rank", [{ dataset: "rent" }, { dataset: "nypd", cat: "felony" }], { entities: boroEnt(matchBoroughFips(s)), norm: PER_RES });
}

const gentrifyQuery = (q: string): Query | undefined =>
  /\bgentrif\w*|\bgentrified\b/i.test(q) && !SELF_RE.test(q)
    ? qOf("rank", [{ dataset: "rent" }, { dataset: "dobbisjobs", cat: "new-building" }, { dataset: "sales", cat: "median_price" }]) : undefined;

export const asksWhere = (q: string) => /\b(where|which|rates?|hottest|coolest|by (neighbou?rhoods?|areas?|districts?|zip)|highest|most|worst|lowest|least|fewest)\b/i.test(q) && !SELF_RE.test(q);
const HEALTH_NAMED = /\b(asthma\w*|diabet\w*|obes\w*|smok\w*|overdos\w*|hypertension|high blood pressure|heart disease|cancer|air (quality|pollution)|pollut\w*|pm ?2\.?5|truck traffic|traffic density|lead poisoning|hospitali[sz]ations?|emergency (room|department) visits?|life expectancy|infant mortality|premature deaths?)\b/i;

async function healthQuery(q: string, boot: Boot): Promise<Query | undefined> {
  if ((!asksWhere(q) && !(HEALTH_NAMED.test(q) && !SELF_RE.test(q))) || heatComplaint(q)) return undefined;
  const m = await loadManifest(boot.root, boot.datasets, "ehdp");
  if (!m?.files?.index) return undefined;
  const idx = await pubJson<EhdpIndex>(m.files.index);
  const ind = pickAsked(q.replace(/\b(hottest|hotter|coolest|cooler)\b/gi, "summer surface temperature"), idx.indicators);
  const pm = ind && pickMeasure(ind);
  const boro = pm?.geo === "CD" ? landlordBorough(q) : undefined;
  return ind && pm
    ? qOf("rank", [{ dataset: "ehdp", cat: `${ind.id}-${pm.m.id}${/\b(lowest|least|fewest|lack\w*|without|farthest|coolest|cooler)\b/i.test(q) ? "-low" : ""}` }], { entities: boroEnt(boro) })
    : undefined;
}

const RELATE_Q = /\b(track|tracks|tracking|follow|follows|related|relate|linked|link|correlat\w*|tied to|go(?:es)? (?:up )?(?:along )?with|rise with|rises with)\b/i;
export const relateRentQuery = (q: string): Query | undefined => {
  if (!RELATE_Q.test(q) || !/\brents?\b/i.test(q)) return undefined;
  const t = ` ${q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  const ds = DATASET_WORDS.find(([re, id]) => id !== "rent" && re.test(t))?.[1];
  return ds ? qOf("relate", [{ dataset: ds }, { dataset: "rent" }], { time: SERIES, norm: PER_HOMES }) : undefined;
};

export const bikeLaneQuery = (q: string): Query | undefined => {
  if (!/\bbike ?lanes?\b|\bprotected (bike )?lanes?\b|\bbike routes?\b|\bcycle ?(lanes?|tracks?)\b/i.test(q)) return undefined;
  const t = ` ${q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  const other = / rents? /.test(t) || DATASET_WORDS.some(([re, id]) => id !== "collisions" && re.test(t));
  return /\b(crash\w*|collisions?|injur\w*|safer|safety|reduce|work|help|effect)\b/i.test(q) || !other
    ? qOf("relate", [{ dataset: "bikelanes" }, { dataset: "collisions", cat: "cyclists_injured" }], { time: SERIES }) : undefined;
};

export const stabQuery = (q: string): Query | undefined =>
  /\b(rent[- ]?stabili[sz]ed|stabili[sz]ed|rent[- ]?regulated|stabili[sz]ation)\b/i.test(q) && /\b(disappear\w*|lost|los(e|ing|s)|declin\w*|fewer|drop\w*|vanish\w*|shrink\w*|where|which)\b/i.test(q) && !SELF_RE.test(q)
    ? qOf("rank", [{ dataset: "rentstab", cat: "lost" }], { time: SERIES }) : undefined;

export const stabCountAsked = (q: string) =>
  /\b(rent[- ]?stabili[sz]ed|stabili[sz]ed|rent[- ]?regulated)\b/i.test(q) &&
  (/\b(how many|number of|count|total|cu[aá]nt[oa]s|apartments|units|homes|housing|buildings)\b/i.test(q) || /^\s*(rent[- ]?stabili[sz]ed|stabili[sz]ed|rent[- ]?regulated)\s*$/i.test(q)) &&
  !/\b(cheaper|cost\w*|pric\w*|afford\w*|rents? (?:is|are)|qualify|eligible|apply|find|get one|waitlist|vacan\w*)\b/i.test(q) &&
  !/\b(this|my|our|is|are (?:they|these|those))\b(?! there)/i.test(q.replace(/^how many [\w -]+? (are|is)\b/i, "")) && !/\d/.test(q) && !stabQuery(q);

export const newHomesQuery = (q: string): Query | undefined =>
  /\b(new|newly built|built|building|construction of|added)\b/i.test(q) && /\b(apartments?|homes?|housing|units?|condos?|rentals?)\b/i.test(q) && /\b(where|which|most)\b/i.test(q) && /\b(built|building|going up|construct\w*|new)\b/i.test(q) && !/\b(this|my|our|afford\w*|stabili[sz]ed|violations?|next door)\b/i.test(q)
    ? qOf("rank", [{ dataset: "housing-database-project-level", cat: "net_units" }], { time: { kind: "span", from: new Date().getFullYear() - 5 } }) : undefined;

const COMPARE_EXTRA: [RegExp, MeasureRef][] = [
  [/\bevict\w*|\bdesalojos?\b/i, { dataset: "evictions" }],
  [/\b(no heat|heat( and hot water)?( complaints?)?|hot water|calefacci[oó]n)\b(?! (index|waves?|vulnerability|stress))/i, { dataset: "311x", cat: "heat-hot-water" }],
  [/\b(hpd|housing (code )?violations?|code violations?|building violations?)\b/i, { dataset: "hpd" }],
];

function compareTopic(q: string, p: Parsed) {
  const plain = q.replace(/\b(?:safer|less dangerous)\b/gi, "safe").replace(/\b(?:more dangerous|less safe)\b/gi, "dangerous")
    .replace(/\b(?:noisier|louder|less quiet)\b/gi, "noisy").replace(/\bquieter\b/gi, "quiet").replace(/\bmore rats\b/gi, "rats");
  const t = placeVerdictQuestion(plain);
  if (t) return t.key === "rent" ? undefined : t;
  const layers = (p.patch.layers ?? []).filter((l) => l !== "boro");
  if (trendQuestion(q) || layers.length !== 1) return undefined;
  return Object.values(PLACE_TOPICS).find((x) => x.key !== "rent" && x.measures[0]!.dataset === layers[0] && (!p.patch.cat || x.measures[0]!.cat === p.patch.cat));
}

async function compareQuery(q: string, boot: Boot): Promise<Query | undefined> {
  const named = topicsNamed(q);
  const extra = COMPARE_EXTRA.filter(([re]) => re.test(q) && !/\bheat ?(index|waves?)\b/i.test(q)).map(([, m]) => m).filter((m) => boot.root.datasets[m.dataset]);
  const several = named.length + extra.length >= 2;
  if (!/\b(vs\.?|versus|compare|compared)\b|\b(?:[a-z]+er|more [a-z]+|less [a-z]+) than\b/i.test(q) || (!several && /\b(rent|rents)\b/i.test(q))) return undefined;
  const p = await parseGeo(q, boot);
  if (!p) return undefined;
  const boros = p.compare ? [] : Object.entries(BORO_FIPS_LOWER).map(([w, id]) => ({ id, at: q.search(new RegExp(`\\b${w}\\b`, "i")) })).filter((b) => b.at >= 0).sort((a, b) => a.at - b.at).map((b) => b.id);
  if ((!p.compare || p.compare.length < 2) && boros.length < 2) return undefined;
  const entities: EntityRef[] = p.compare ? p.compare.slice(0, MAX_SEL).map((x) => ({ kind: "nta", id: x.id })) : boros.slice(0, 4).map((id) => ({ kind: "borough", id }));
  if (several) {
    const measures = named.flatMap((k): MeasureRef[] => (k === "rent" ? [{ dataset: "rent" }] : PLACE_TOPICS[k]!.measures.map(toRef))).filter((m) => boot.root.datasets[m.dataset]).concat(extra);
    if (measures.some((m) => m.dataset !== "rent")) return qOf("compare", measures, { entities, norm: PER_RES });
  }
  if (!named.length && extra.length === 1) return qOf("compare", extra, { entities, norm: PER_HOMES });
  const comparative = /\bthan\b/i.test(q) && !/\b(vs\.?|versus|compared?)\b/i.test(q);
  const price = comparative && /\b(cheaper|pricier|costlier|more (?:expensive|affordable)|less (?:expensive|affordable))\b/i.test(q);
  const t = (p.patch.layers?.length || comparative) && !price ? compareTopic(q, p) : undefined;
  if ((comparative && !t && !price) || (p.patch.layers?.length && !t)) return undefined;
  const measures = t ? t.measures.filter((m) => boot.root.datasets[m.dataset]).map(toRef) : [];
  return t && !measures.length ? undefined : qOf("compare", t ? measures : [{ preset: "all" }], { entities, norm: t ? PER_RES : PER_HOMES });
}

export const strangeQuery = (q: string): Query | undefined =>
  /\b(weird\w*|strange\w*|odd(est)?|surpris\w*|unusual|anomal\w*|bizarre|outliers?)\b/i.test(q) && !/\b(this|my|our|here)\b/i.test(q)
    ? qOf("rank", [{ dataset: "standouts" }], { norm: PER_HOMES }) : undefined;
export const changedQuestion = (q: string) => /\bwhat(?:'s| has| have)? (?:changed|new|shifted)\b|\b(changes?|shifts?) (?:this|last) (?:month|week|year)\b/i.test(q) && !/\b(this|my|our) (?:building|block|tract|neighbou?rhood)\b/i.test(q);
export const landlordQuery = (cat: string, borough?: string): Query => qOf("rank", [{ dataset: "landlords", cat }], { entities: boroEnt(borough), norm: PER_HOMES });

// ---- context, gating, and need checks -------------------------------------------------------

const LOT_HERE_RE = /\b(this|that|my|our) (building|address|apartment|apt|block|street|landlord|owner)\b|\bnext door\b|\bnearest (subway|train|station|school)\b|\bwho owns (it|this)\b|\b(is|was) (this|it) (a|an) (good|bad|decent|okay|ok|safe|nice|well-run)?\s*(building|apartment|apt|place|landlord)\b|\bshould i (rent|live|move|sign|take) (here|this|it)\b/i;
const PLACE_HERE_RE = /\b(?:my|our|this|the selected) (?:neighbou?rhood|area|tract|census tract|community district|district|zip(?: code)?)\b|\b(?:near|around) (?:me|here)\b|\bnearby\b/i;
const asksLotHere = (q: string) => LOT_HERE_RE.test(q);
const asksPlaceHere = (q: string) => PLACE_HERE_RE.test(q);

export function withPlace(q: string, name: string): string {
  const out = q.replace(/\b(?:near|around) (?:me|here)\b|\bnearby\b/i, `near ${name}`)
    .replace(/\b(?:my|our|this|the selected) (?:neighbou?rhood|area|tract|census tract|community district|district|zip(?: code)?|street|block)\b/i, name);
  return out === q ? `${q.replace(/[?.!\s]+$/, "")} in ${name}` : out;
}

export const ownHomeProblem = (q: string) =>
  /\b(my|our)\s+(heat|heating|hot water|radiators?|boiler|apartment|apt|building|landlord|super|ceiling|unit)\b|\b(i|we)\s+(have|got|get)\s+no\s+(heat|hot water)\b/i.test(q);
export function homeNameIn(q: string): string | undefined {
  const name = /\b(?:at|in)\s+((?:the\s+)?[a-z0-9][a-z0-9' .&-]*?)(?=\s+(?:and|but|so|is|are|was|because|since|where|which|who|for|with)\b|\s*[,?.!;]|\s*$)/i.exec(q)?.[1]?.trim();
  return name && !/^(?:the\s+)?(my|our|this|that|a|an|winter|summer|night|the morning|the building|the apartment|nyc|new york)\b/i.test(name) && /[a-z]{3}/i.test(name) ? name : undefined;
}
const namedLotIn = async (q: string, boot: Boot) => { const idx = await loadNames(boot); return idx ? namedLotOf(q, idx) : undefined; };

export const judgedCompare = (q: string) =>
  /\b(vs\.?|versus|compared?)\b|\b(?:[a-z]+er|more [a-z]+|less [a-z]+) than\b/i.test(q) &&
  /\b(safe\w*|dangerous|crime|crimes|shootings?|rats?|rodents?|nois\w*|loud\w*|quiet\w*)\b/i.test(q) && !/\b(rents?)\b/i.test(q) && !trendQuestion(q);

const GATED: readonly (readonly [readonly string[], (q: string) => unknown])[] = [
  [["around", "acs"], judgedCompare], [["standouts"], strangeQuery], [["landlords"], landlordMeasure],
  [["rentstab"], stabQuery], [["rentstab"], stabCountAsked], [["housing-database-project-level"], newHomesQuery],
  [["buildings"], topLotsQuery], [["buildings"], ownHomeProblem], [["asp"], parkingQuestion],
  [["restrooms"], restroomQuestion], [["subwayfacts"], tripOf], [["acs"], commonAsked],
  [["buildings"], (q) => (blockWorkQuestion(q) || plannedQuestion(q)) && !!trailingPlace(q)],
  [["bikelanes", "collisions"], bikeLaneQuery], [["rent", "pluto"], relateRentQuery], [["intersections"], intersectionQuery],
  [["alpr"], (q) => cameraQuery(q, { sel: [], focus: undefined })], [["environment"], environmentQuery], [["trees"], shareQuery],
  [["birthplace"], birthAsked], [["precincts", "acs"], hateAsked], [["precincts", "acs"], precinctQuery],
  [["crimetypes"], crimeKindsAsked], [["violence"], (q) => !!violenceAsked(q) && !trendQuestion(q)],
  [["rent", "dobbisjobs", "sales"], gentrifyQuery], [["rent", "nypd"], affordableQuery], [["acs", "nypd"], safetyQuery],
  [["acs"], (q) => judgesTrip(q) && !!tripEnds(q)],
  [["acs", "nypd"], (q) => placeVerdictQuestion(q)?.key === "safety"], [["acs", "311x"], (q) => placeVerdictQuestion(q)?.key === "noise"],
  [["acs", "rodents"], (q) => placeVerdictQuestion(q)?.key === "rats"], [["rent"], (q) => placeVerdictQuestion(q)?.key === "rent"],
  [[], seasonQuestion], [["area"], walkQuery], [["subwaycrime"], subwayCrimeQuery], [["restaurantlists"], cuisineAsk], [["ehdp"], (q) => canopyQuestion(q)],
];

export const asksWhy = (q: string) => /^\s*(why|how come)\b|\bwhat (makes|explains)\b|\bwhy (is|are|does|do|did|has|have)\b/i.test(q);
export const claimsLocal = (q: string) => asksWhy(q) || asksLotHere(q) || asksPlaceHere(q) || GATED.some(([, test]) => !!test(q));

export type Need = "building" | "unfound" | "which" | "place" | `missing-${string}`;
export const NEED = "ask";
const needQuery = (need: Need): Query => qOf("records", [{ dataset: NEED, cat: need }], { entities: CITY });

export function contextNeed(q: string, c: { search: Pick<ViewSearch, "sel" | "focus" | "query">; building?: string }): Need | undefined {
  if (c.building || addressesIn(q).length || namedBuilding(q)) return undefined;
  if ((asksLotHere(q) && !asksStreetNoise(q)) || (verdictQuestion(q) && /\b(building|apartment|apt|landlord)\b/i.test(q))) return "building";
  if (hourNoiseQuestion(q) && (asksPlaceHere(q) || asksStreetNoise(q))) return placesHere(c.search).length ? undefined : "place";
  return asksPlaceHere(q) && !profileEntity(c.search) ? "place" : undefined;
}

export function missingNeed(q: string, datasets: Record<string, unknown>): Need | undefined {
  for (const [ds, test] of GATED) { const gone = ds.find((d) => !datasets[d]); if (gone && test(q)) return `missing-${gone}`; }
  return asksLotHere(q) && !asksStreetNoise(q) && !datasets.buildings ? "missing-buildings" : undefined;
}

const categoriesOf = async (boot: Boot, ds: string): Promise<Category[]> =>
  ((await loadManifest(boot.root, boot.datasets, ds))?.headline as { categories?: Category[] } | undefined)?.categories ?? [];

// ---- routing & address resolution -----------------------------------------------------------

export interface LocalCtx {
  search: Pick<ViewSearch, "sel" | "focus" | "query">;
  boot: Boot;
  building?: string;
  buildingName?: string;
  about?: boolean;
  routes: Record<string, unknown>;
  signal: AbortSignal;
  onStep: (s: string) => void;
}

async function dropsCompared(q: string, query: Query, boot: Boot): Promise<boolean> {
  if (!/\b(vs\.?|versus|compared?|or|and)\b/i.test(q)) return false;
  const cmp = (await parseGeo(q, boot))?.compare;
  if (!cmp || cmp.length < 2) return false;
  const ids = new Set(query.entities.flatMap((e) => e.id.split("+")));
  return cmp.some((x) => !x.id.split("+").some((id) => ids.has(id)));
}

async function whereInPlace(q: string, c: LocalCtx): Promise<string | undefined> {
  const i = q.lastIndexOf(", ");
  if (i < 0 || turnOf(q.slice(i + 2))?.kind !== "where") return undefined;
  const r = await localRoute(q.slice(0, i), c).catch(() => undefined);
  const ids = r?.kind === "query" && r.query.op === "compare" ? (placeVerdictOf(r.query)?.ids ?? (r.query.entities.every((e) => e.kind === "nta") ? r.query.entities.map((e) => e.id) : [])) : [];
  const m = r?.kind === "query" ? r.query.measures[0] : undefined;
  if (!ids.length || !m || !("dataset" in m) || m.dataset === "rent" || !c.boot.root.datasets[m.dataset]) return undefined;
  return `/?${new URLSearchParams({ q, focus: `nta:${ids.join("+")}`, level: "tract", layers: `${m.dataset},boro`, lens: "amount", ...(m.cat ? { cat: m.cat } : {}) })}`;
}

export async function localRoute(q: string, c: LocalCtx): Promise<RouteHit | undefined> {
  const where = await whereInPlace(q, c);
  if (where) return { kind: "href", href: where };
  const r0 = await routeLocal(q, c);
  const dropped = r0?.kind === "query" && (await dropsCompared(q, r0.query, c.boot).catch(() => false));
  const side = dropped && c.boot.root.datasets.around ? await compareQuery(q, c.boot).catch(() => undefined) : undefined;
  const r = side ? { kind: "query" as const, query: side } : dropped ? undefined : r0;
  if (homeViewAt(q) === "schools" && addressesIn(q).length === 1) {
    const home = await lotRoute(q, c).catch(() => undefined);
    if (home?.kind === "href") return home;
  }
  const tractOf = (a: string) => addressTract(a, q, c);
  if (r?.kind === "query" && r.query.op === "records") return { kind: "query", query: await atTheAddress(q, r.query, tractOf) };
  const around = nearAddress(q);
  if (around) {
    const tract = await tractOf(around.address).catch(() => undefined);
    if (typeof tract === "object") return { kind: "query", query: needQuery("which") };
    const places = tract ? await loadGeoPlaces(c.boot).catch(() => undefined) : undefined;
    const nta = tract ? places?.tract[tract]?.[1] : undefined;
    const hood = nta ? places?.nta[nta]?.[0] : undefined;
    const again = hood ? await routeLocal(`${around.rest.replace(/[?.!\s]+$/, "")} in ${hood}`, c).catch(() => undefined) : undefined;
    if (again) return again;
  }
  const tail = !around ? trailingPlace(q) : undefined;
  if (tail && c.boot.root.datasets.buildings && (blockWorkQuestion(q) || plannedQuestion(q))) {
    const bbl = await bblOfName(tail.name, c.boot).catch(() => undefined);
    if (bbl && blockWorkQuestion(q)) return { kind: "query", query: lotRec(bbl, "buildings", "work") };
    if (bbl && "/b/$bbl" in c.routes) return { kind: "href", href: sunHref(bbl, namesParam([tail.name])) };
  }
  const unplaced = !r || (r.kind === "query" && r.query.entities.every((e) => e.kind === "city"));
  if (tail && (unplaced || tail.by !== "in")) {
    const at = await neighborhoodOfName(tail.name, c).catch(() => undefined);
    const ask = at && `${tail.rest} ${at.extra}`.replace(/[?.!\s]+$/, "").trim();
    const again = at && ask && /[a-z]{3}/i.test(ask) ? await routeLocal(`${ask} in ${at.hood}`, c).catch(() => undefined) : undefined;
    if (again) return again;
  }
  return r;
}

async function tripHref(trip: Trip, c: Pick<LocalCtx, "boot" | "building" | "buildingName" | "routes" | "signal">): Promise<string> {
  const here = fromHere(trip.from) ? c.building : undefined;
  const bbl = here ?? (addressAt(trip.from) ? await bblOfAddress(c.boot, trip.from, c.signal).catch(() => undefined) : await bblOfName(trip.from, c.boot).catch(() => undefined));
  if (bbl && "/b/$bbl" in c.routes) return subwayHref(bbl, here ? (c.buildingName ? namesParam([c.buildingName]) : undefined) : namesParam([trip.from]), trip.to);
  const at = await tripStart(trip.from, c.boot);
  if (!at) return SUBWAY_MAP_HREF;
  const m = await loadManifest(c.boot.root, c.boot.datasets, "subwayfacts").catch(() => undefined);
  const st = m?.files?.map ? await Promise.all([import("./subwayMap"), pubJson<import("./subwayMap").SubwayMapFile>(m.files.map)]).then(([{ nearestStation }, f]) => nearestStation(at, f.stations)).catch(() => null) : null;
  const to = trip.to && !fromHere(trip.to) ? `&to=${encodeURIComponent(trip.to)}` : "";
  return `${subwayMapHref(at[0], at[1])}${st ? `#st=${encodeURIComponent(st.id)}&from=${at[0].toFixed(5)},${at[1].toFixed(5)}&walk=${st.walk}${to}` : ""}`;
}

async function tripStart(from: string, boot: Boot): Promise<[number, number] | undefined> {
  const pl = !addressAt(from) ? await loadGeoPlaces(boot).catch(() => undefined) : undefined;
  const p = pl ? parseQuestion(from, pl).place : undefined;
  const hood = p && p.kind !== "address" && !p.loose && p.center ? { ...p, center: middleOf(p, pl!.nta) } : undefined;
  if (hood && sameName(hood.name, from)) return [hood.center[0], hood.center[1]];
  const index = await loadNames(boot).catch(() => undefined);
  const lead = index && !addressAt(from) ? findLeading(from, index) : undefined;
  if (lead && !lead.extra.replace(/[^a-z0-9]+/gi, "")) return [lead.place.x, lead.place.y];
  if (hood) return [hood.center[0], hood.center[1]];
  const f = await (await import("../features/park/load")).findSpot(boot, from).catch(() => undefined);
  return f && "spot" in f ? [f.spot.lon, f.spot.lat] : undefined;
}

async function judgedWay(q: string, way: Trip, c: LocalCtx): Promise<{ kind: "query"; query: Query } | undefined> {
  const places = await loadGeoPlaces(c.boot);
  if (!places) return undefined;
  const ntas: string[] = [];
  for (const end of [way.from, way.to].filter((x) => !fromHere(x))) {
    const at = await tripStart(end, c.boot);
    const tract = at ? nearestTract(at, places) : undefined;
    const nta = tract ? places.tract[tract]?.[1] : undefined;
    if (nta && !ntas.includes(nta)) ntas.push(nta);
  }
  const t = ntas.length ? (placeVerdictQuestion(q) ?? placeVerdictQuestion("is it safe")) : undefined;
  if (!t || (t.key !== "rent" && !c.boot.root.datasets.acs) || !t.measures.some((m) => c.boot.root.datasets[m.dataset])) return undefined;
  return { kind: "query", query: qOf("compare", t.measures.map(toRef), { entities: [...ntas.slice(0, 4).map((id): EntityRef => ({ kind: "nta", id })), ...CITY], norm: PER_RES }) };
}

async function neighborhoodOfName(name: string, c: LocalCtx): Promise<{ hood: string; extra: string } | undefined> {
  const index = await loadNames(c.boot), lead = index ? findLeading(name, index) : undefined;
  const places = lead?.place ? await loadGeoPlaces(c.boot) : undefined;
  if (!lead?.place || !places) return undefined;
  const tract = await tractOfName(lead.place, c.boot, places);
  const nta = tract ? places.tract[tract]?.[1] : undefined;
  const hood = nta ? places.nta[nta]?.[0] : undefined;
  return hood ? { hood, extra: lead.extra } : undefined;
}

const BORO_IN = /\b(manhattan|brooklyn|queens|the bronx|bronx|staten island)\b/i;
export function inBoroughNamed(address: string, q: string): string {
  if (BORO_IN.test(address) || /\b1\d{4}\b/.test(address)) return address;
  const i = q.toLowerCase().indexOf(address.toLowerCase());
  const boro = i >= 0 ? /^[\s,]*(?:in\s+)?(manhattan|brooklyn|queens|the bronx|bronx|staten island)\b/i.exec(q.slice(i + address.length))?.[1] : undefined;
  return boro ? `${address}, ${boro}` : address;
}

export type Which = { which: true };
const PLACE_HINT = /\b(manhattan|brooklyn|bklyn|bk|queens|qns|bronx|bx|staten island|si|new york,? ny|ny 1\d{4}|1[01]\d{3})\b/i;

export async function addressTract(address: string, q: string, c: LocalCtx): Promise<string | Which | undefined> {
  const boro = BORO_IN.exec(q)?.[1];
  if (boro || PLACE_HINT.test(q)) return tractOfAddress(boro ? `${address}, ${boro}` : address, c.signal);
  const boros = await boroughsOfAddress(address, c.signal).catch(() => []);
  if (boros.length < 2) return tractOfAddress(address, c.signal);
  const one = await landmarkOf(c.boot, boros, c.signal).catch(() => undefined);
  const m = one ? await loadManifest(c.boot.root, c.boot.datasets, "buildings").catch(() => undefined) : undefined;
  const block = one && m?.files?.lots ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(one)}.json`).catch(() => null) : null;
  return (one && block?.lots[one]?.t) || { which: true };
}

export async function atTheAddress(q: string, query: Query, tractOf: (address: string) => Promise<string | Which | undefined>): Promise<Query> {
  if (query.op !== "records" || query.entities.length !== 1 || query.entities[0]!.kind !== "city" || query.measures.some((m) => "dataset" in m && m.dataset === NEED)) return query;
  const a = addressAt(q);
  if (!a) return query;
  const tract = await tractOf(a).catch(() => undefined);
  return typeof tract === "object" ? needQuery("which") : tract ? { ...query, entities: [{ kind: "tract", id: tract }] } : query;
}

// ---- declarative local query dispatch table -------------------------------------------------

type QueryRule = readonly [readonly string[], (q: string, c: LocalCtx) => Query | undefined | Promise<Query | undefined>];

const QUERY_ROUTES: readonly QueryRule[] = [
  [[], async (q, c) => {
    if (!seasonQuestion(q)) return undefined;
    const p = await parseGeo(q, c.boot).catch(() => undefined);
    return qOf("records", [{ dataset: "rent", cat: "season" }], { entities: placeEntities(p?.place, !p?.place && HERE_RE.test(q) ? profileEntity(c.search) : undefined) });
  }],
  [[], async (q, c) => {
    if (!asksProfile(q)) return undefined;
    const p = await parseGeo(q, c.boot), k = p?.place?.kind;
    return p?.place && !p.compare && (k === "nta" || k === "tract") ? profileQuery({ kind: k, id: p.place.id.split("+")[0]! }) : undefined;
  }],
  [["standouts"], async (q, c) => (!(await parseGeo(q, c.boot))?.place ? strangeQuery(q) : undefined)],
  [["monthly"], (q) => (changedQuestion(q) ? qOf("trend", [{ preset: "all" }], { entities: CITY, time: SERIES }) : undefined)],
  [["monthly"], async (q, c) => {
    if (!/\bthis year\b/i.test(q) || (!/\b(last year|previous year|a year ago|year to date|ytd|so far)\b/i.test(q) && !/\b(vs\.?|versus|compared?|than)\b/i.test(q))) return undefined;
    const p = await parseGeo(q, c.boot), ds = p?.patch.layers?.find((l) => l !== "boro"), y = new Date().getFullYear();
    return p && ds && (!p.place || p.place.kind === "borough")
      ? qOf("trend", [toRef({ dataset: ds, cat: p.patch.cat })], { entities: [p.place ? { kind: "borough", id: p.place.id } : CITY[0]!], time: { kind: "span", from: y - 1, to: y } }) : undefined;
  }],
  [[], (q, c) => yearRangeOf(q, c.boot)],
  [["subwaycrime"], subwayCrimeQuery],
  [["landlords"], (q) => { const lm = landlordMeasure(q); return lm ? landlordQuery(lm, landlordBorough(q)) : undefined; }],
  [["buildings"], async (q, c) => {
    const ownerName = !c.building ? ownerOfName(q) : undefined;
    if (!ownerName) return undefined;
    c.onStep(msg.tpl_step_building_name());
    const bbl = await bblOfName(ownerName, c.boot).catch(() => undefined);
    return bbl ? lotRec(bbl, "buildings", "owner") : needQuery("building");
  }],
  [["rentstab"], stabQuery],
  [["rentstab"], async (q, c) => (stabCountAsked(q) ? qOf("rank", [{ dataset: "rentstab", cat: "units" }], { entities: placeEntities((await parseGeo(q, c.boot))?.place) }) : undefined)],
  [["housing-database-project-level"], newHomesQuery],
  [["buildings"], topLotsQuery],
  [["restaurantlists"], cuisineQuery],
  [["restaurants"], (q, c) => restaurantQuery(q, c.search)],
  [[], async (q, c) => {
    const m = await (await import("./kindPlaces")).kindMatch(q, c.boot);
    if (!m) return undefined;
    const p = (await parseGeo(q, c.boot))?.place;
    const here = !p && /\b(near me|nearby|around me|around here|here|my (area|neighbou?rhood|block))\b/i.test(q) ? profileEntity(c.search) : undefined;
    const entities: EntityRef[] = p?.kind === "nta" ? [{ kind: "nta", id: p.id.split("+")[0]! }] : p?.kind === "borough" || p?.kind === "tract" ? [{ kind: p.kind, id: p.id }] : here ? [here] : CITY;
    return qOf("records", [{ dataset: "kinds", cat: `${m.source}-${m.key}`.slice(0, 48) }], { entities });
  }],
  [["311x"], async (q, c) => (responseAsked(q) ? responseQuery(q, await categoriesOf(c.boot, "311x").catch(() => [])) : undefined)],
  [["rent", "pluto"], (q, c) => { const rel = relateRentQuery(q); return rel && "dataset" in rel.measures[0]! && c.boot.root.datasets[rel.measures[0].dataset] ? rel : undefined; }],
  [["bikelanes", "collisions"], bikeLaneQuery],
  [["alpr"], async (q, c) => {
    const camQ = cameraQuery(q, c.search);
    if (!camQ) return undefined;
    const p = camQ.entities[0]?.kind === "city" && !addressesIn(q).length ? (await parseGeo(q, c.boot).catch(() => undefined))?.place : undefined;
    const e: EntityRef | undefined = (p?.kind === "nta" || p?.kind === "tract" || p?.kind === "borough") && !p.id.includes("+") ? { kind: p.kind, id: p.id } : undefined;
    return e ? { ...camQ, entities: [e] } : camQ;
  }],
  [["intersections"], async (q, c) => {
    const xq = intersectionQuery(q);
    if (!xq) return undefined;
    const p = xq.entities.length ? undefined : (await parseGeo(q, c.boot).catch(() => undefined))?.place;
    return p?.kind === "nta" ? { ...xq, entities: ntaEnts(p.id) } : xq;
  }],
  [["ehdp"], (q, c) => (/\b(hottest|hotter|coolest|cooler|surface temp\w*)\b/i.test(q) ? healthQuery(q, c.boot) : undefined)],
  [["ehdp"], (q, c) => (canopyQuestion(q) ? healthQuery(q.replace(/\bgreenest\b/gi, "most tree canopy cover").replace(/\b(trees?|shade|leafy)\b/gi, "tree canopy cover"), c.boot) : undefined)],
  [["environment"], environmentQuery],
  [["trees"], shareQuery],
  [["birthplace"], async (q, c) => {
    if (!birthAsked(q)) return undefined;
    const pl = (await parseGeo(q, c.boot, withoutCountry(q)))?.place;
    return birthQuery(q, pl?.kind === "borough" ? [{ kind: "borough", id: pl.id }] : pl?.kind === "nta" ? ntaEnts(pl.id) : []);
  }],
  [["precincts", "acs"], async (q, c) => {
    if (!hateAsked(q)) return undefined;
    const pl = (await parseGeo(q, c.boot))?.place;
    return hateQuery(q, pl?.kind === "borough" ? [{ kind: "borough", id: pl.id }] : ntaOrTractEntities(pl));
  }],
  [["precincts", "acs"], precinctQuery],
  [[], async (q, c) => {
    const kinds = !!c.boot.root.datasets.crimetypes && crimeKindsAsked(q);
    const violence = !kinds && !!c.boot.root.datasets.violence && !trendQuestion(q) ? violenceAsked(q) : undefined;
    if (!kinds && !violence) return undefined;
    const p = await parseGeo(q, c.boot);
    const here = !p?.place && /\b(my|our|this|here|near me|around me|nearby|the selected)\b/i.test(q) ? profileEntity(c.search) : undefined;
    return qOf("records", [kinds ? { dataset: "crimetypes" } : { dataset: "violence", cat: violence }], { entities: placeEntities(p?.place, here) });
  }],
  [["rent"], gentrifyQuery],
  [["rent"], affordableQuery],
  [[], placeVerdictQuery],
  [["acs", "nypd"], safetyQuery],
  [["area"], walkQuery],
  [["ehdp"], (q, c) => healthQuery(q, c.boot)],
  [["noise311"], (q, c) => nightNoisePlace(q, c.boot, c.search)],
  [[], async (q, c) => {
    if (!trendQuestion(q)) return undefined;
    const p = await parseGeo(q, c.boot), ds = p?.patch.layers?.find((l) => l !== "boro");
    if (!p || !ds || ds === "rent" || !c.boot.root.datasets[ds]) return undefined;
    const entities = ntaOrTractEntities(p.place);
    if (!entities.length && !p.place && HERE_RE.test(q)) { const here = profileEntity(c.search); if (here) entities.push(here); }
    return entities.length ? qOf("trend", [toRef({ dataset: ds, cat: p.patch.cat })], { entities, time: SERIES }) : undefined;
  }],
  [["acs"], async (q, c) => {
    if (!hotspotAsked(q)) return undefined;
    const p = await parseGeo(q, c.boot), ds = !p || p.place || p.compare ? undefined : p.patch.layers?.find((l) => l !== "boro" && l !== "rent");
    const cats = ds && c.boot.root.datasets[ds] ? await categoriesOf(c.boot, ds) : [];
    return ds && cats.length ? qOf("rank", [{ dataset: ds, cat: catOf(q, cats) }], { entities: CITY, norm: PER_RES }) : undefined;
  }],
  [["around"], async (q, c) => {
    if (!/\b(chang\w*|evolv\w*|transform\w*|different)\b/i.test(q) || !/\b(how|what)\b|\bsince\b/i.test(q) || /\b(this|my|our) (month|week|year)\b|\b(vs\.?|versus|compare)\b/i.test(q)) return undefined;
    const p = await parseGeo(q, c.boot);
    if (p?.place?.kind !== "nta" || p.patch.layers?.length) return undefined;
    const y = /\bsince (19|20)(\d\d)\b/.exec(q);
    return qOf("trend", [{ preset: "all" }], { entities: ntaEnts(p.place.id), time: { kind: "span", from: y ? Number(y[1]! + y[2]!) : new Date().getFullYear() - 15 } });
  }],
  [["around"], (q, c) => compareQuery(q, c.boot)],
  [["landlords", "owners"], async (q, c) => {
    const tm = c.building ? thisLandlordMeasure(q) : undefined;
    if (!tm) return undefined;
    c.onStep(msg.tpl_step_landlords());
    const net = await networkOfLot(c.boot, c.building!).catch(() => undefined);
    return net ? qOf("profile", [{ dataset: "landlords", cat: tm }], { entities: [{ kind: "network", id: net.id }], norm: PER_HOMES }) : undefined;
  }],
];

async function routeLocal(q: string, c: LocalCtx): Promise<RouteHit | undefined> {
  const ds = c.boot.root.datasets;
  if (ds.asp && parkingQuestion(q)) return { kind: "href", href: await parkHref(c.boot, q, c.buildingName) };
  if (ds.restrooms && restroomQuestion(q)) return { kind: "href", href: await restroomHref(c.boot, q, c.buildingName) };
  const way = judgesTrip(q) ? tripEnds(q) : undefined;
  if (way) { const along = await judgedWay(q, way, c).catch(() => undefined); if (along) return along; }
  const toOnly = c.building && !judgesTrip(q) ? tripToOf(q) : undefined;
  const trip = ds.subwayfacts ? (tripOf(q) ?? (toOnly ? { from: "here", to: toOnly } : undefined)) : undefined;
  if (trip) return { kind: "href", href: await tripHref(trip, c) };
  if (addressesIn(q).length >= 2) return lotRoute(q, c);
  if (!c.about && !addressesIn(q).length && ds.buildings && ds.placenames) {
    const places = await loadGeoPlaces(c.boot).catch(() => undefined);
    const inside = places ? await (await import("./buildingByName")).buildingInText(q, c.boot, places).catch(() => undefined) : undefined;
    if (inside) return lotRoute(q, { ...c, building: inside.bbl, buildingName: inside.name, about: true });
  }
  const prof = profileQuestion(q, c.search);
  if (prof) return { kind: "query", query: prof };
  let ctx = contextNeed(q, c);
  if (ctx === "place") { const idx = await loadNames(c.boot).catch(() => undefined); if (idx && namedPlaceOf(q, idx)) ctx = undefined; }
  if (ctx === "building" && ds.buildings) {
    const named = await namedLotIn(q, c.boot).catch(() => undefined);
    if (named) return lotRoute(q, { ...c, building: named.bbl, buildingName: named.name, about: true });
  }
  if (ctx) return { kind: "query", query: needQuery(ctx) };
  if (asksWhy(q)) return undefined;
  if (ownHomeProblem(q) && ds.buildings) {
    const own = await lotRoute(q, c);
    if (own && !(own.kind === "query" && own.query.measures.some((m) => "dataset" in m && m.dataset === NEED && m.cat === "building") && commonAsked(q))) return own;
  }
  for (const [req, run] of QUERY_ROUTES) {
    if (!req.every((d) => ds[d])) continue;
    const hit = await Promise.resolve(run(q, c)).catch(() => undefined);
    if (hit) return { kind: "query", query: hit };
  }
  return lotRoute(q, c);
}

async function tractOfAddress(address: string, signal?: AbortSignal): Promise<string | undefined> {
  const r = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(address)}`, { signal });
  return r.ok ? (((await r.json()) as { data?: { tract?: string | null }[] }).data?.[0]?.tract ?? undefined) : undefined;
}

const compareHref = (bbls: string[], asked?: string) => `/compare?${new URLSearchParams({ e: serializeQuery(lotQuery(bbls)).e!, ...(asked ? { n: asked } : {}) })}`;

async function lotRoute(q: string, c: LocalCtx): Promise<RouteHit | undefined> {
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
  if (!plan && !gone && "/compare" in c.routes && c.boot.root.datasets.buildings && ownHomeProblem(q)) {
    const name = homeNameIn(q);
    if (name) c.onStep(msg.tpl_step_building_name());
    const bbl = name ? ((await bblOfName(name, c.boot).catch(() => undefined)) ?? (await namedLotIn(q, c.boot).catch(() => undefined))?.bbl) : c.building;
    if (!bbl) return { kind: "query", query: needQuery("building") };
    plan = { bbls: [bbl] };
  }
  if (!plan) return gone ? { kind: "query", query: needQuery(gone) } : undefined;
  c.onStep("addresses" in plan ? msg.tpl_step_address() : msg.tpl_step_building_screen());
  let picked: string | undefined;
  if ("addresses" in plan && plan.addresses.length === 1 && !PLACE_HINT.test(q)) {
    const boros = await boroughsOfAddress(plan.addresses[0]!, c.signal).catch(() => []);
    if (boros.length > 1) {
      picked = await landmarkOf(c.boot, boros, c.signal).catch(() => undefined);
      if (!picked) return { kind: "query", query: needQuery("which") };
    }
  }
  const bbls = picked ? [picked] : "bbls" in plan ? plan.bbls : await Promise.all(plan.addresses.map((a) => bblOfAddress(c.boot, inBoroughNamed(a, q), c.signal).catch(() => undefined)));
  if (bbls.some((b) => !b)) return "addresses" in plan && plan.addresses.length === 1 ? { kind: "query", query: needQuery("unfound") } : undefined;
  const asked = "addresses" in plan ? namesParam(plan.addresses) : c.buildingName ? namesParam([c.buildingName]) : undefined;
  if (bbls.length > 1) return { kind: "href", href: compareHref(bbls as string[], asked) };
  const bbl = bbls[0]!, hasB = "/b/$bbl" in c.routes, ds = c.boot.root.datasets;
  if (ds.noise311 && hourNoiseQuestion(q)) return { kind: "query", query: nightNoiseQuery([{ kind: "lot", id: bbl }], noiseHourAsked(q)) };
  if (heatQuestion(q)) return { kind: "query", query: lotRec(bbl, "buildings", "heat", { time: SERIES }) };
  if (verdictQuestion(q) && !laneAsked(q)) return { kind: "query", query: lotRec(bbl, "buildings", "verdict", { time: SERIES, norm: PER_HOMES }) };
  const lane = laneAsked(q) ? laneOf(q) : undefined;
  if (lane && lane !== "rodent") return { kind: "query", query: lotRec(bbl, "buildings", `lane-${lane}`, { time: SERIES, norm: PER_HOMES }) };
  if (ratQuestion(q)) return { kind: "query", query: ratQuery(bbl) };
  if (hasB && THEN.test(q)) return { kind: "href", href: thenHref(bbl, asked) };
  if (hasB && (sunQuestion(q) || (ds.planned && plannedQuestion(q)))) return { kind: "href", href: sunHref(bbl, asked) };
  if (blockWorkQuestion(q)) return { kind: "query", query: lotRec(bbl, "buildings", "work") };
  if (hasB && ds.subwayfacts && subwayDetailQuestion(q)) return { kind: "href", href: subwayHref(bbl, asked) };
  if (subwayQuestion(q) && ds.lotfacts) return { kind: "query", query: subwayQuery(bbl) };
  const fact = lotFactAsked(q);
  if (fact) return { kind: "query", query: lotRec(bbl, "buildings", fact) };
  const home = compareHref([bbl], asked);
  return { kind: "href", href: hasB ? lotHref(q, bbl, home, asked) : home };
}
