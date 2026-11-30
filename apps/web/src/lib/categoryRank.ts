// "Illegal parking hotspots", "which areas have the most ambulance calls": a dataset's category (or
// the whole dataset) ranked by place per resident. Pure: which category a question names, which
// grain to rank at, and each place's largest category. The panel (CategoryRank) loads the cubes.
import type { Category } from "./eventFrame";

/** Words too common in category names to name one ("request", "condition", "other"). */
const STOP = new Set(["request", "requests", "complaint", "complaints", "condition", "conditions", "other", "and", "the", "for", "general", "collection", "misc", "miscellaneous", "type"]);
const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));

/**
 * The category a question names, matched on the words of each category's key and label: the one
 * with the most words in the question, then the larger share of its words, then the larger total.
 */
export function catOf(q: string, cats: readonly Category[]): string | undefined {
  const asked = new Set(wordsOf(q).flatMap((w) => [w, w.replace(/(ies)$/, "y").replace(/s$/, "")]));
  const has = (w: string) => asked.has(w) || asked.has(w.replace(/s$/, ""));
  let best: { key: string; hit: number; frac: number; total: number } | undefined;
  for (const c of cats) {
    const ws = [...new Set([...wordsOf(c.key), ...wordsOf(c.label)])];
    const hit = ws.filter(has).length;
    if (!hit) continue;
    const cand = { key: c.key, hit, frac: hit / ws.length, total: c.total };
    if (!best || cand.hit > best.hit || (cand.hit === best.hit && (cand.frac > best.frac || (cand.frac === best.frac && cand.total > best.total)))) best = cand;
  }
  return best?.key;
}

export type Grain = "tract" | "nta" | "zip";
/** The grain asked for ("by ZIP code", "blocks", "neighborhoods"), else neighborhoods, among those the dataset has. */
export function grainFor(q: string, has: readonly Grain[]): Grain | undefined {
  const asked: Grain | undefined = /\bzip/i.test(q) ? "zip" : /\b(tracts?|blocks?|streets?|corners?|hot ?spots?)\b/i.test(q) ? "tract" : /\b(neighbou?rhoods?|areas?)\b/i.test(q) ? "nta" : undefined;
  return asked && has.includes(asked) ? asked : (["nta", "tract", "zip"] as const).find((g) => has.includes(g));
}

/**
 * "Illegal parking hotspots", "where are the noise hotspots": where the reports are, ranked by count
 * (QA-82). A question about residents ("worst for residents", "per person") stays per resident.
 */
export function byCountAsked(q: string): boolean {
  return /\bhot ?spots?\b/i.test(q) && !/\b(residents?|per (person|capita|resident|head)|people who live|to live)\b/i.test(q);
}

/** Each place's largest named category ("Other" names nothing) and its share of the place's total, from per-category counts by place. */
export function topCategory(id: string, byCat: readonly { key: string; label: string; v: Map<string, number> }[], total: number): { label: string; share: number } | undefined {
  let best: { label: string; n: number } | undefined;
  for (const c of byCat) { if (/^other\b/i.test(c.label) || c.key === "other") continue; const n = c.v.get(id) ?? 0; if (n > 0 && (!best || n > best.n)) best = { label: c.label, n }; }
  return best && total > 0 ? { label: best.label, share: best.n / total } : undefined;
}

export { hotspotAsked } from "./questions";
