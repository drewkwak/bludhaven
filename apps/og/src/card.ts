// What a share card says, from the same page data the web Worker renders: a kicker, the title, one
// line of what it is, the page's one or two most telling facts, and where it is on the city map.
// Pure, so it is tested without fonts or wasm.
// Owner names never appear on a card (ADR 0011 covers pages; a card travels further).
import { count, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex } from "@bludhaven/schema/building";
import { buildingClass, prettyAddress, rentChange } from "../../web/src/features/dossier/format";
import type { BuildingView, PlaceView } from "../../web/src/features/dossier/types";
import type { Finding } from "@bludhaven/schema/finding";
import type { StudyCard } from "../../web/src/features/studies/cards";
import { headline, KIND_WORDS, shortMonth, times } from "../../web/src/features/findings/words";

export type Tone = "worse" | "typical" | "better";

export interface Fact {
  /** A short tag above the line ("pests", "rent"), set in capitals. */
  tag: string;
  text: string;
  tone: Tone;
}

export interface Card {
  kicker: string;
  title: string;
  /** One line under the title: what the place is. */
  sub: string;
  /** At most two, best first; the renderer drops the second when it would not fit. */
  facts: Fact[];
  /** The identifier in the map's corner ("BBL 1-00835-0041", "NTA MN0501"). */
  ref: string;
  /** What the map shows: a point ([lon, lat]) and the 2020 neighborhoods (NTA codes) to light up. */
  map: { at: [number, number] | null; nta: string[]; pins?: Pin[] };
}

/** A lettered point on the map: the homes of a comparison, A first. */
export interface Pin {
  at: [number, number];
  label: string;
}

/** A fact longer than this does not fit two lines of the card's fact type. */
export const FACT_MAX = 74;
/** The sub line and the kicker hold about this many characters. */
export const SUB_MAX = 52;
export const KICKER_MAX = 44;
const START = 2010;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fits = (f: Fact) => f.text.length <= FACT_MAX;

/**
 * Up to two facts that fit, best first; a long first fact is kept alone (the renderer gives it three
 * lines). In order, a long fact is never skipped for a shorter one after it (a study's sentences).
 */
export function pickFacts(all: Fact[], inOrder = false): Fact[] {
  if (inOrder) return all[0] && fits(all[0]) && all[1] && fits(all[1]) ? all.slice(0, 2) : all.slice(0, 1);
  const short = all.filter(fits);
  if (short.length >= 2) return short.slice(0, 2);
  if (short.length === 1) return short;
  return all.slice(0, 1);
}

/** Parts joined with dots, as many as fit one line of the card's sub line. */
export const line = (parts: (string | null | undefined | false)[], max = SUB_MAX) =>
  parts.filter((p): p is string => !!p).reduce((out, p) => (!out ? p : `${out} · ${p}`.length <= max ? `${out} · ${p}` : out), "");

/** "350 5th Ave": the street word shortened, so two addresses fit the title together. */
const shortAddress = (s: string) =>
  s.replace(/\b(Avenue|Street|Road|Place|Boulevard|Parkway|Drive|Lane|Court|Terrace)\b/g, (w) => SHORT[w] ?? w);
const SHORT: Record<string, string> = { Avenue: "Ave", Street: "St", Road: "Rd", Place: "Pl", Boulevard: "Blvd", Parkway: "Pkwy", Drive: "Dr", Lane: "Ln", Court: "Ct", Terrace: "Ter" };

/** Straight-line meters between two [lon, lat] points. */
function apart([x1, y1]: [number, number], [x2, y2]: [number, number]) {
  const r = Math.PI / 180;
  const a = Math.sin(((y2 - y1) * r) / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin(((x2 - x1) * r) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}
const distanceText = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m apart` : `${(m / 1000).toFixed(1)} km apart`);

export const LETTERS = ["A", "B", "C", "D"];

/**
 * A comparison's card: the homes by name, where they sit against each other, and each home's own
 * most telling fact under its letter. Each fact is that building's own (its home report's headline),
 * so the card never claims a winner the page's full verdict might not back.
 */
export function compareCard(vs: BuildingView[]): Card {
  const one = vs.map((v) => buildingCard(v));
  const names = one.map((c) => shortAddress(c.title));
  const ntas = [...new Set(vs.map((v) => v.place.nta).filter((n): n is string => !!n))];
  const hoods = [...new Set(vs.map((v) => v.place.ntaName).filter((n): n is string => !!n))];
  const boroughs = [...new Set(vs.map((v) => v.place.borough).filter((n): n is string => !!n))];
  const pins: Pin[] = vs.flatMap((v, i) => (v.lot.lon != null && v.lot.lat != null ? [{ at: [v.lot.lon, v.lot.lat] as [number, number], label: LETTERS[i]! }] : []));
  const far = pins.length === 2 ? distanceText(apart(pins[0]!.at, pins[1]!.at)) : null;
  const where = hoods.length === 1 ? `Both in ${hoods[0]}` : boroughs.length === 1 ? `Both in ${boroughs[0]}` : boroughs.join(" and ");
  // Under each letter, that home's first fact that fits; a home with none says so rather than borrowing.
  const facts: Fact[] = vs.slice(0, 2).map((v, i) => {
    const f = factsOf(v).find(fits);
    return { tag: `${LETTERS[i]} · ${names[i]}`, text: f?.text ?? "Nothing stands out in the city's records here.", tone: f?.tone ?? "typical" };
  });
  return {
    kicker: vs.length > 2 ? `Compare · ${vs.length} homes` : "Compare two homes",
    // No break inside an address: the title wraps only between the homes ("350 / 5th Ave" read as two).
    title: names.map((n) => n.replace(/ /g, "\u00a0")).join(vs.length > 2 ? ", " : " vs "),
    sub: line([where, far]),
    facts,
    ref: `${vs.length} HOMES`,
    map: { at: null, nta: ntas, pins },
  };
}

/** "1931", "102 floors", "8,764 homes": what the building is, in one line. */
function buildingSub(v: BuildingView, named: boolean) {
  const { lot } = v;
  const lm = v.status?.landmark;
  const addr = prettyAddress(lot.a);
  const kind = lm?.landmark ? `${lm.style ? `${lm.style} ` : ""}landmark` : buildingClass(lot.c);
  return [
    named && addr ? addr : null,
    kind ? cap(kind) : null,
    lot.u ? `${count(lot.u)} ${lot.u === 1 ? "home" : "homes"}` : null,
    lot.y ? `built ${lot.y}` : null,
    lot.f ? `${lot.f} ${lot.f === 1 ? "floor" : "floors"}` : null,
  ];
}

/** A building's facts, best first: its home report's headlines, then record counts. */
function factsOf(v: BuildingView): Fact[] {
  const { lot } = v;
  const landmark = v.status?.landmark?.landmark?.trim();
  // The home report's own headlines, best first: the page's most telling facts, in its words.
  // One that only repeats the title (the landmark line on a landmark's card) says nothing new.
  const home: Fact[] = (v.home?.pool ?? [])
    .filter((h) => !(h.key === "landmark" && landmark))
    .map((h) => ({ tag: h.tag, text: h.title, tone: h.tone }));
  // Record counts stand in where the report has little to say (an office tower, a new lot).
  const end = Math.max(...v.meta.lanes.map((l) => l.last ?? 0), monthIndex(START, 1));
  const counts = BUILDING_LANES.map((l) => ({ l, n: laneSum(lot.e[l.key], monthIndex(START, 1), end) })).filter((x) => x.n > 0);
  const n311 = counts.find((x) => x.l.key === "311")?.n ?? 0;
  const hpd = counts.find((x) => x.l.key === "hpdviol")?.n ?? 0;
  const records: Fact[] = [
    ...(hpd ? [{ tag: "housing code", text: `${count(hpd)} HPD ${hpd === 1 ? "violation" : "violations"} on record since ${START}.`, tone: "typical" as const }] : []),
    ...(n311 ? [{ tag: "311", text: `${count(n311)} ${n311 === 1 ? "call" : "calls"} to 311 about this address since ${START}.`, tone: "typical" as const }] : []),
  ];
  return [...home, ...records];
}

export function buildingCard(v: BuildingView): Card {
  const { lot, place } = v;
  const addr = prettyAddress(lot.a);
  const landmark = v.status?.landmark?.landmark?.trim();
  const named = v.status?.named?.name?.trim();
  const title = landmark || named || addr || `Tax lot ${formatBbl(v.bbl)}`;
  return {
    kicker: kicker("Building", place.ntaName, place.borough),
    title,
    sub: line(buildingSub(v, title !== addr)),
    facts: pickFacts(factsOf(v)),
    ref: `BBL ${formatBbl(v.bbl)}`,
    map: { at: lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : null, nta: place.nta ? [place.nta] : [] },
  };
}

/** "Building · Stuyvesant Town" when the neighborhood's full name would not fit, else the full name; the borough without one. */
function kicker(kind: string, name: string | null | undefined, fallback: string | null | undefined) {
  if (!name) return [kind, fallback].filter(Boolean).join(" · ");
  const full = `${kind} · ${name}`;
  return full.length <= KICKER_MAX ? full : `${kind} · ${name.split("-")[0]}`;
}

const KIND = { tract: "Census tract", nta: "Neighborhood", zip: "ZIP code" } as const;
const REF = { tract: "GEOID", nta: "NTA", zip: "ZIP" } as const;
const OF = { tract: "tracts", nta: "neighborhoods", zip: "ZIP codes" } as const;

/** "higher than 97% of neighborhoods", only when the whole range of the estimate's rank says so. */
function standWords(s: { pctLo: number; pctHi: number; of: number } | null | undefined, kind: PlaceView["kind"], words = ["higher", "lower"]) {
  if (!s || s.of < 20) return null;
  if (s.pctLo >= 75) return `${words[0]} than ${Math.floor(s.pctLo)}% of ${OF[kind]}`;
  if (s.pctHi <= 25) return `${words[1]} than ${Math.floor(100 - s.pctHi)}% of ${OF[kind]}`;
  return null;
}

export function placeFacts(v: PlaceView): Fact[] {
  const facts: Fact[] = [];
  // What the page calls worth knowing: picked for being unusual against places like it.
  for (const w of v.worth?.items ?? []) facts.push({ tag: "worth knowing", text: w.text, tone: "typical" });
  const pts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const rent = pts.at(-1);
  if (rent) {
    const where = standWords(v.rent?.stand?.amount, v.kind);
    facts.push({ tag: `rent, ${rent.period}`, text: `${usd(rent.v!, rent.m)} median rent${where ? `, ${where}` : ""}.`, tone: "typical" });
    const basePeriod = v.rent?.stand?.basePeriod;
    const base = pts.find((p) => p.period === basePeriod) ?? pts.find((p) => p.year >= START);
    const ch = base && base !== rent ? rentChange(base, rent) : null;
    // A change is stated only when it is clear of the combined margin of error, as on the page.
    if (ch?.clear) {
      const fast = standWords(v.rent?.stand?.change, v.kind, ["faster", "slower"]);
      facts.push({
        tag: "rent change",
        text: `${ch.pct >= 0 ? "Up" : "Down"} ${Math.abs(ch.pct).toFixed(0)}% after inflation since ${base!.period}${fast ? `: ${fast}` : ""}.`,
        tone: ch.pct > 0 ? "worse" : "better",
      });
    }
  }
  const hpd = v.events.find((e) => e.ds === "hpd");
  const last = hpd ? hpd.values[hpd.values.length - 1 - (hpd.partialYear === hpd.years.at(-1) ? 1 : 0)] : null;
  if (last) facts.push({ tag: "housing code", text: `${count(last)} HPD violations in its last full year.`, tone: "typical" });
  return facts;
}

export function placeCard(v: PlaceView): Card {
  const name = v.kind === "tract" ? v.name.replace("Census tract", "Tract") : v.name;
  const borough = v.parents.find((p) => p.kind === "borough")?.name ?? v.borough ?? null;
  const nta = v.parents.find((p) => p.kind === "nta");
  return {
    kicker: kicker(KIND[v.kind], v.kind === "tract" ? nta?.name : null, null),
    title: name,
    sub: line([borough ?? "New York City", v.lots ? `${count(v.lots.units)} homes on ${count(v.lots.lots)} lots` : null]),
    facts: pickFacts(placeFacts(v)),
    ref: `${REF[v.kind]} ${v.id}`,
    map: { at: v.at ?? null, nta: v.kind === "nta" ? [v.id] : nta ? [nta.id] : [] },
  };
}

/** A study's card: its question and its one-line answer, over the neighborhoods it is about. */
export function studyCard(s: StudyCard): Card {
  // Its one line, sentence by sentence: the first is the answer, the second backs it when it fits.
  const sentences = s.line.match(/[^.!?]+[.!?]+/g)?.map((x) => x.trim()) ?? [s.line];
  return {
    kicker: "Study",
    title: s.title,
    sub: "From the city's own records",
    facts: pickFacts(sentences.map((text, i) => ({ tag: i ? "and" : "the short answer", text, tone: "typical" as const })), true),
    ref: `/s/${s.slug}`.toUpperCase(),
    map: { at: null, nta: s.nta },
  };
}

/** A finding's card: what moved, by how much, where, and that it held on months it was not found in. */
export function findingCard(f: Finding): Card {
  const base = f.kind === "anomaly" ? "the usual share of the city" : f.kind === "changepoint" ? "the earlier share of the city" : "the earlier citywide level";
  const facts: Fact[] = [{ tag: "how much", text: `${times(f.ratio)} ${base}: ${count(f.observed)} records, ${shortMonth(f.from)} to ${shortMonth(f.to)}.`, tone: f.ratio >= 1 ? "worse" : "better" }];
  if (f.kind !== "data_change") facts.push({ tag: "checked", text: "It held in the months it was not found in.", tone: "typical" });
  return {
    // A network finding's place names its owner, which a card never does.
    kicker: f.kind === "network" ? `Finding · ${KIND_WORDS.network}` : `Finding · ${f.place}`,
    title: headline(f),
    sub: `${KIND_WORDS[f.kind]}${f.since ? ` since ${shortMonth(f.since)}` : ""} · what happened, not why`,
    facts: pickFacts(facts),
    ref: f.level.toUpperCase(),
    map: { at: null, nta: f.level === "nta" ? [f.geo_id] : [] },
  };
}

export const DEFAULT_CARD: Card = {
  kicker: "New York City · the city's own records",
  title: "Check any building in New York City",
  sub: "Every address, block and neighborhood",
  facts: [
    { tag: "your building", text: "Violations, the landlord, rats, heat and flood risk, from city records.", tone: "typical" },
    { tag: "your block", text: "Crime, noise, the subway, parking rules, sunlight, internet and rent.", tone: "typical" },
  ],
  ref: "NYC · 5 BOROUGHS",
  map: { at: null, nta: [] },
};
