// Worth knowing (ADR 0018): a place's standouts, read from its small nightly file, and the sentence
// each one is shown as. The numbers come from the file; the words from this template, never a model.
import { STANDOUT_BAR, STANDOUT_SHOWN, isStandoutArea, type RootManifest, type DatasetManifest, type Standout, type StandoutArea, type StandoutBlock, type StandoutLevel } from "@bludhaven/schema";
import { indexEntry } from "@bludhaven/catalog";
import { loadManifest } from "./data";
import { pubJson } from "./pub";

const KIND: Record<StandoutLevel, [one: string, many: string]> = { tract: ["tract", "tracts"], nta: ["neighborhood", "neighborhoods"], zip: ["ZIP code", "ZIP codes"] };

/** A place's standouts file, or null when the dataset isn't published or the place has none. */
export async function loadStandouts(root: RootManifest, inline: Record<string, DatasetManifest>, level: StandoutLevel, id: string): Promise<StandoutArea | null> {
  const m = await loadManifest(root, inline, "standouts");
  if (!m?.profiles) return null;
  const f = await pubJson<unknown>(`${m.profiles}${level}/${id}.json`).catch(() => null);
  return isStandoutArea(f) ? f : null;
}

export interface TopStandout { level: StandoutLevel; id: string; s: Standout }

/** The city's strongest standouts, one per dataset, from the standouts manifest's headline. */
export async function loadTopStandouts(root: RootManifest, inline: Record<string, DatasetManifest>): Promise<TopStandout[] | null> {
  const m = await loadManifest(root, inline, "standouts");
  if (!m) return null;
  const top = (m.headline as { top?: TopStandout[] } | undefined)?.top;
  return Array.isArray(top) ? top.filter((x) => x && typeof x.id === "string" && x.s && typeof x.s.score === "number" && live(x.s.m) && readable(x.s.label)) : [];
}

/**
 * A measure that reads as words in a sentence. Some catalog names are the source's title cut at 70
 * characters ("Local Law 8 of 2020 – Complaints of Illegal Parking of Vehicles Operat") and some
 * categories are a record's full resolution text ("(the police department responded to the complaint
 * and …)"); neither is said to a renter unasked (QA-261).
 */
const NAME_MAX = 56;
const CATEGORY_MAX = 48;
export function readable(label: string | undefined): boolean {
  if (!label) return false;
  const i = label.indexOf(": ");
  const [name, cat] = i < 0 ? [label, ""] : [label.slice(0, i), label.slice(i + 2)];
  return name.length <= NAME_MAX && cat.length <= CATEGORY_MAX && !/[()]/.test(cat);
}

/** A measure from a dataset that is still updated: one frozen years ago (2018 poll sites) is never offered unasked. */
const live = (m: string | undefined) => !indexEntry(String(m ?? "").split(".")[0]!)?.archived;

/** What a view shows: what clears the bar, strongest first, leaving out the measures it already shows (`dataset` or `dataset.cat`) and datasets no longer updated. */
export const shownOf = (a: StandoutArea | null | undefined, skip: ReadonlySet<string> = new Set(), k = STANDOUT_SHOWN): Standout[] =>
  (a?.items ?? []).filter((s) => s.score >= STANDOUT_BAR && !skip.has(s.m) && live(s.m) && readable(s.label)).slice(0, k);

const ORD = ["", "", "second ", "third ", "fourth ", "fifth "];
const times = (r: number) => (r >= 10 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1).replace(/\.0$/, ""));

/** "noise (311 service requests)": a category first, its dataset after, lower case unless it starts with an acronym. */
export function measureWords(label: string): string {
  // The dataset first, its category after: "NYPD complaints (felony)", not "felony (NYPD complaints)",
  // which read as "the highest rate of felony" (place audit, cause O).
  const i = label.indexOf(": ");
  const w = i < 0 ? label : `${label.slice(0, i)} (${label.slice(i + 2)})`;
  return /^[A-Z][a-z]/.test(w) ? w[0]!.toLowerCase() + w.slice(1) : w;
}

/** "the Bronx's", "Brooklyn's". */
const boroOf = (b: string) => `${b === "Bronx" ? "the Bronx" : b}'s`;

/**
 * The standout as one sentence: its rank in the borough when it is near the top, else how many
 * times the borough's rate it runs, and how far into the city's places it sits.
 */
export function standoutSentence(s: Standout, level: StandoutLevel): string {
  const [, many] = KIND[level];
  const what = measureWords(s.label);
  if (s.dir === -1) return `Among the fewest ${what} per home of ${boroOf(s.borough)} ${s.of} ${many}: ${times(1 / Math.max(s.ratio, 0.01))} times below the borough's rate.`;
  if (s.rank <= 5) return `The ${ORD[s.rank] ?? ""}highest rate of ${what} of ${boroOf(s.borough)} ${s.of} ${many}, ${times(s.ratio)} times the borough's.`;
  return `${times(s.ratio)} times ${boroOf(s.borough)} rate of ${what}, higher than ${Math.floor(s.pct)}% of ${many} in the city.`;
}

/** The numbers under the sentence: count, year and rate per 1,000 homes against the borough's. */
export const standoutFacts = (s: Standout) =>
  `${s.n.toLocaleString("en-US")} in ${s.year} · ${s.rate < 10 ? s.rate.toFixed(1) : Math.round(s.rate).toLocaleString("en-US")} per 1,000 homes, borough ${s.peer_rate < 10 ? s.peer_rate.toFixed(1) : Math.round(s.peer_rate).toLocaleString("en-US")}`;

/** A lot's peers in words: "20 to 49 homes, built before 1940" (ADR 0020). */
export function peerWords(peer: NonNullable<Standout["peer"]>): string {
  const [lo, hi] = peer.homes, [from, to] = peer.built;
  const size = hi == null ? `${lo} or more homes` : `${lo} to ${hi} homes`;
  const age = from == null && to == null ? null : from == null ? `built before ${to! + 1}` : to == null ? `built ${from} or later` : `built ${from} to ${to}`;
  return age ? `${size}, ${age}` : size;
}

/**
 * A lot's standout as one sentence: its rank among buildings like it when near the top, else how
 * many times their rate it runs. The building is always "this building": the page names it.
 */
export function lotStandoutSentence(s: Standout): string {
  const what = measureWords(s.label);
  const like = s.peer ? `${s.borough} buildings with ${peerWords(s.peer)}` : `${s.borough} buildings like it`;
  if (s.rank <= 5) return `The ${ORD[s.rank] ?? ""}highest rate of ${what} of ${s.of.toLocaleString("en-US")} ${like}, ${times(s.ratio)} times theirs.`;
  return `${times(s.ratio)} times the rate of ${what} of ${like}, higher than ${Math.floor(s.pct)}% of the city's buildings.`;
}

/** The numbers under a lot's sentence. */
export const lotStandoutFacts = (s: Standout) =>
  `${s.n.toLocaleString("en-US")} in ${s.year} · ${s.rate < 10 ? s.rate.toFixed(1) : Math.round(s.rate).toLocaleString("en-US")} per 1,000 homes, buildings like it ${s.peer_rate < 10 ? s.peer_rate.toFixed(1) : Math.round(s.peer_rate).toLocaleString("en-US")}`;

/** What a building page shows from its block's file: what clears the bar, strongest first. */
export const lotShown = (b: StandoutBlock | null | undefined, bbl: string, k = STANDOUT_SHOWN): Standout[] =>
  (b?.lots[bbl] ?? []).filter((s) => s.score >= STANDOUT_BAR).slice(0, k);
