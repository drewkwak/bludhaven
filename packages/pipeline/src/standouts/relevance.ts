// How much a standout matters (ADR 0018, 4). Which measures are said at all, and how more of each
// reads, is the short list in measures.ts.

export type Polarity = "worse" | "better" | "neutral";

/**
 * Relevance 0..1 of a listed measure: every one of them matters to someone living there, so it is
 * cut only for a source that stopped, and for a snapshot (one year), whose counts say where things
 * are rather than what happens.
 */
export function relevanceOf(latestYear: number, nowYear: number, years: number): number {
  return (nowYear - latestYear > 2 ? 0.3 : 1) * (years < 2 ? 0.6 : 1);
}

/** How a direction reads for a polarity: a problem, a plain fact, or good news. */
export const dirWeight = (polarity: Polarity, dir: 1 | -1) => (polarity === "worse" ? (dir === 1 ? 1 : 0) : polarity === "better" ? (dir === -1 ? 1 : 0.4) : dir === 1 ? 0.6 : 0);
