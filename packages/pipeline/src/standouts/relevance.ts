// How much a standout matters (ADR 0018, 4): from catalog data only, never a rule per measure.
// Polarity is the catalog's where it says (presets), else read from the words that name the
// measure; the domain weight says which parts of the city's data bear on living somewhere.
import { domainOfId, indexEntry, PRESETS } from "@bludhaven/catalog";

export type Polarity = "worse" | "better" | "neutral";

/** By catalog domain: what bears on living in a place first. Unknown domains read as reference. */
export const DOMAIN_WEIGHT: Record<string, number> = {
  housing: 1, safety: 1, health: 1, buildings: 0.85, "311": 0.85, transit: 0.7, education: 0.7,
  business: 0.5, social: 0.45, government: 0.25, reference: 0.25,
};

const PRESET_POLARITY = new Map<string, Polarity>(
  Object.values(PRESETS).flatMap((p) => p.groups.flatMap((g) => g.measures.flatMap((m) => (m.dataset ? [[m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.polarity] as const] : [])))),
);

const WORSE = /\b(violations?|complaints?|fail(ed|ures?)?|active|infest\w*|injur\w*|kill\w*|deaths?|fatal\w*|crimes?|felon\w*|shoot\w*|arrests?|evict\w*|vacate|hazard\w*|illegal|unsafe|lead|mold|rats?|rodents?|pests?|bedbugs?|noise|leaks?|crash\w*|collisions?|litigation|harass\w*|stop work|unsanitary|heat|hot water|homeless\w*|overdose\w*|spills?|asbestos|defective|inoperative|broken|damaged|dangerous|abandoned|dirty|odou?rs?|smoke|fires?|floods?|flooding|sewers?|garbage|trash|graffiti|dumping|no permit)\b/i;
const BETTER = /\b(passed|trees?|good|gardens?|parks?|green\w*|libraries|library|farmers markets?|bike lanes?|planted|affordable)\b/i;

/**
 * A measure's polarity: the catalog's, else from the words that name it (a category's own label,
 * since "units" in a bedbug filing counts homes covered, not homes infested), else neutral.
 */
export function polarityOf(m: string, label: string, catLabel?: string): Polarity {
  const p = PRESET_POLARITY.get(m);
  if (p) return p;
  const words = catLabel ?? label;
  return BETTER.test(words) ? "better" : WORSE.test(words) ? "worse" : "neutral";
}

/**
 * Relevance 0..1 of a dataset's measure, before the learned multiplier: its domain, then down for
 * a stale or archived source, a generated (tier 2) entry nobody has read yet, and a snapshot (one
 * year), whose counts say where things are rather than what happens.
 */
export function relevanceOf(dataset: string, latestYear: number, nowYear: number, years: number): number {
  const e = indexEntry(dataset);
  const d = DOMAIN_WEIGHT[domainOfId(dataset)] ?? DOMAIN_WEIGHT.reference!;
  const stale = nowYear - latestYear > 2 ? 0.3 : 1;
  const archived = e?.archived ? 0.4 : 1;
  const generated = e && e.tier > 1 ? 0.6 : 1;
  const snapshot = years < 2 ? 0.6 : 1;
  return d * stale * archived * generated * snapshot;
}

/** How a direction reads for a polarity: a problem, a plain fact, or good news. */
export const dirWeight = (polarity: Polarity, dir: 1 | -1) => (polarity === "worse" ? (dir === 1 ? 1 : 0) : polarity === "better" ? (dir === -1 ? 1 : 0.4) : dir === 1 ? 0.6 : 0);
