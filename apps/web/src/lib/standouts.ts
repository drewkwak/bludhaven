// Worth knowing (ADR 0018): a place's standouts, read from its small nightly file, and the sentence
// each one is shown as. The numbers come from the file; the words from this template, never a model.
import { STANDOUT_BAR, STANDOUT_SHOWN, isStandoutArea, type RootManifest, type DatasetManifest, type Standout, type StandoutArea, type StandoutBlock, type StandoutLevel } from "@bludhaven/schema";
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import { m } from "../paraglide/messages.js";
import { loadManifest } from "./data";
import { getLocale, intlLocale } from "./i18n";
import { catName } from "./catNames";
import { pubJson } from "./pub";
import { WORTH_WORDS } from "./worthWords";

/** The places a level counts, in the plural: "tracts", "neighborhoods", "ZIP codes". */
const MANY: Record<StandoutLevel, () => string> = { tract: () => m.tpl_standout_many_tract(), nta: () => m.tpl_standout_many_nta(), zip: () => m.tpl_standout_many_zip() };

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

const num = (n: number) => n.toLocaleString(intlLocale());
const times = (r: number) => (r >= 10 ? num(Math.round(r)) : r.toFixed(1).replace(/\.0$/, ""));
const rate = (r: number) => (r < 10 ? r.toFixed(1) : num(Math.round(r)));

/** A listed measure's plain name; for any other, "noise (311 service requests)": a category first, its dataset after, lower case unless it starts with an acronym. */
export function measureWords(label: string, measure?: string): string {
  const plain = measure ? WORTH_WORDS[measure]?.() : undefined;
  if (plain) return plain;
  // The dataset first, its category after: "NYPD complaints (felony)", not "felony (NYPD complaints)",
  // which read as "the highest rate of felony" (place audit, cause O).
  const i = label.indexOf(": ");
  let [name, cat] = i < 0 ? [label, ""] : [label.slice(0, i), label.slice(i + 2)];
  // The label is published in English; another language names the dataset and category itself.
  if (measure && getLocale() !== "en") {
    name = LAYER_INFO[measure.split(".")[0] as keyof typeof LAYER_INFO]?.name ?? name;
    if (cat) cat = catName(cat[0]!.toUpperCase() + cat.slice(1), getLocale()).toLowerCase();
  }
  const w = cat ? `${name} (${cat})` : name;
  return /^[A-Z][a-z]/.test(w) ? w[0]!.toLowerCase() + w.slice(1) : w;
}

/** "the Bronx's", "Brooklyn's"; Spanish "del Bronx", "de Brooklyn". */
const boroOf = (boro: string) => m.tpl_standout_boro_of({ boro });

/**
 * The standout as one sentence: its rank in the borough when it is near the top, else how many
 * times the borough's rate it runs, and how far into the city's places it sits.
 */
export function standoutSentence(s: Standout, level: StandoutLevel): string {
  const v = { what: measureWords(s.label, s.m), boro: boroOf(s.borough), of: s.of, many: MANY[level]() };
  if (s.dir === -1) return m.tpl_standout_fewest({ ...v, times: times(1 / Math.max(s.ratio, 0.01)) });
  if (s.rank <= 5) return m.tpl_standout_rank({ ...v, rank: String(s.rank), times: times(s.ratio) });
  return m.tpl_standout_times({ ...v, times: times(s.ratio), pct: Math.floor(s.pct) });
}

/** The numbers under the sentence: count, year and rate per 1,000 homes against the borough's. */
export const standoutFacts = (s: Standout) => m.tpl_standout_facts({ n: num(s.n), year: s.year, rate: rate(s.rate), peer: rate(s.peer_rate) });

/** A lot's peers in words: "20 to 49 homes, built before 1940" (ADR 0020). */
export function peerWords(peer: NonNullable<Standout["peer"]>): string {
  const [lo, hi] = peer.homes, [from, to] = peer.built;
  const size = hi == null ? m.tpl_standout_size_open({ lo }) : m.tpl_standout_size_band({ lo, hi });
  const age = from == null && to == null ? null : from == null ? m.tpl_standout_built_before({ year: to! + 1 }) : to == null ? m.tpl_standout_built_since({ year: from }) : m.tpl_standout_built_between({ from, to });
  return age ? `${size}, ${age}` : size;
}

/**
 * A lot's standout as one sentence: its rank among buildings like it when near the top, else how
 * many times their rate it runs. The building is always "this building": the page names it.
 */
export function lotStandoutSentence(s: Standout): string {
  const what = measureWords(s.label, s.m);
  const like = s.peer ? m.tpl_standout_like_peer({ boro: s.borough, peer: peerWords(s.peer) }) : m.tpl_standout_like({ boro: s.borough });
  if (s.rank <= 5) return m.tpl_standout_lot_rank({ rank: String(s.rank), what, of: num(s.of), like, times: times(s.ratio) });
  return m.tpl_standout_lot_times({ times: times(s.ratio), what, like, pct: Math.floor(s.pct) });
}

/** The numbers under a lot's sentence. */
export const lotStandoutFacts = (s: Standout) => m.tpl_standout_lot_facts({ n: num(s.n), year: s.year, rate: rate(s.rate), peer: rate(s.peer_rate) });

/** What a building page shows from its block's file: what clears the bar, strongest first. */
export const lotShown = (b: StandoutBlock | null | undefined, bbl: string, k = STANDOUT_SHOWN): Standout[] =>
  (b?.lots[bbl] ?? []).filter((s) => s.score >= STANDOUT_BAR).slice(0, k);
