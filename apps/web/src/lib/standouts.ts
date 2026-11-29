// Worth knowing (ADR 0018): a place's standouts, read from its small nightly file, and the sentence
// each one is shown as. The numbers come from the file; the words from this template, never a model.
import { STANDOUT_BAR, STANDOUT_SHOWN, isStandoutArea, type RootManifest, type DatasetManifest, type Standout, type StandoutArea, type StandoutLevel } from "@bludhaven/schema";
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

/** What a view shows: what clears the bar, strongest first, leaving out the measures it already shows (`dataset` or `dataset.cat`). */
export const shownOf = (a: StandoutArea | null | undefined, skip: ReadonlySet<string> = new Set(), k = STANDOUT_SHOWN): Standout[] =>
  (a?.items ?? []).filter((s) => s.score >= STANDOUT_BAR && !skip.has(s.m)).slice(0, k);

const ORD = ["", "", "second ", "third ", "fourth ", "fifth "];
const times = (r: number) => (r >= 10 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1).replace(/\.0$/, ""));

/** "Noise (311 service requests)": a category first, its dataset after. */
export function measureWords(label: string): string {
  const i = label.indexOf(": ");
  return i < 0 ? label : `${label.slice(i + 2)} (${label.slice(0, i)})`;
}

/**
 * The standout as one sentence: its rank in the borough when it is near the top, else how many
 * times the borough's rate it runs, and how far into the city's places it sits.
 */
export function standoutSentence(s: Standout, level: StandoutLevel): string {
  const [, many] = KIND[level];
  const what = measureWords(s.label);
  if (s.dir === -1) return `Among the fewest ${what} per home of ${s.borough}'s ${s.of} ${many}: ${times(1 / Math.max(s.ratio, 0.01))} times below the borough's rate.`;
  if (s.rank <= 5) return `The ${ORD[s.rank] ?? ""}highest rate of ${what} of ${s.borough}'s ${s.of} ${many}, ${times(s.ratio)} times the borough's.`;
  return `${times(s.ratio)} times ${s.borough}'s rate of ${what}, higher than ${Math.floor(s.pct)}% of ${many} in the city.`;
}

/** The numbers under the sentence: count, year and rate per 1,000 homes against the borough's. */
export const standoutFacts = (s: Standout) =>
  `${s.n.toLocaleString("en-US")} in ${s.year} · ${s.rate < 10 ? s.rate.toFixed(1) : Math.round(s.rate).toLocaleString("en-US")} per 1,000 homes, borough ${s.peer_rate < 10 ? s.peer_rate.toFixed(1) : Math.round(s.peer_rate).toLocaleString("en-US")}`;
