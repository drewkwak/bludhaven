// Whether a built-in answer fits what was asked. The built-in answers are found by words ("heat",
// "most"), and a word can point to an answer about something else: "which year had the most no-heat
// complaints" names heat and most, yet asks for a year, and counts complaints. Before a built-in
// answer is shown, its shape (places ranked, one place, a series over time) and its subject (the
// records the question counts) are checked against the question. An answer that doesn't fit is not
// shown; the question goes on to Ask's closer reading, which answers it or says what isn't held.
// Pure, and shared by the search box and the Ask Worker.
import type { Query } from "@bludhaven/schema";

/**
 * The question asks for a time rather than a place: which year, month, season or day, when
 * something peaked, or counts year by year. English and Spanish.
 */
export const timeAsked = (q: string) =>
  /\b(?:which|what)\s+(?:(?:\w+\s+){0,2})?(?:years?|months?|seasons?|days?(?: of the week)?|weeks?|times? of (?:the )?(?:year|day)|hours?|decades?)\b/i.test(
    q,
  ) ||
  /^\s*when\b|\bwhen (?:did|do|does|is|are|was|were|will)\b/i.test(q) ||
  /\b(?:peak(?:s|ed)?|busiest|worst|best|highest|lowest) (?:years?|months?|seasons?|times?)\b/i.test(q) ||
  /\b(?:by|each|every|per|a) (?:years?|months?)\b|\byear (?:by|over|to) year\b|\bover the (?:last |past )?(?:\w+ )?years\b|\bin (?:the )?(?:last|past) \w+ years\b/i.test(
    q,
  ) ||
  /\b(?:qu[ée]|cu[áa]l) (?:a[ñn]o|mes|temporada|d[íi]a|[ée]poca)\b|\bcu[áa]ndo\b|\bpor a[ñn]o\b|\bcada a[ñn]o\b/i.test(
    q,
  );

/** The question counts records: complaints, calls, reports, violations, inspections, tickets. */
export const recordsAsked = (q: string) =>
  /\b(?:complaints?|complain\w*|311|calls?|reports?|reported|requests?|violations?|tickets?|summons\w*|inspections?|sightings?|cases?|quejas?|denuncias?|llamadas|reportes?|violaciones)\b/i.test(
    q,
  );

/** An answer that is itself about time: a series, a span of years, a season of the year, hours of the night or day. */
export const answersWhen = (x: Query) =>
  x.op === "trend" ||
  x.time.kind === "series" ||
  x.time.kind === "span" ||
  x.measures.some((m) => "dataset" in m && (m.cat === "season" || (m.dataset === "noise311" && (m.cat === "night" || m.cat === "day"))));

/**
 * Whether an answer's measures include the dataset the words name, directly or inside a derived set.
 * The per-building sets (buildings, landlords) are built from the city's records (violations,
 * complaints, permits), so they count as about whichever records the words name.
 */
const about = (x: Query, dataset: string) =>
  x.measures.some(
    (m) =>
      "preset" in m ||
      m.dataset === "buildings" ||
      m.dataset === "landlords" ||
      m.dataset === dataset ||
      (m.cat ?? "").split(".")[0] === dataset ||
      (m.cat ?? "").startsWith(`${dataset}:`),
  );

/**
 * Whether a built-in answer fits the question. `read` is the dataset the reader found in the words
 * (lib/parse), when it found one. Two misfits:
 * - shape: the question asks when (a year, a month) and the answer ranks or describes places;
 * - subject: the question counts records the reader recognised, and the answer is about another set
 *   (an index or survey that shares a word with them).
 */
export function answerFits(q: string, x: Query, read?: string): boolean {
  if (timeAsked(q) && !answersWhen(x)) return false;
  if (read && recordsAsked(q) && !about(x, read)) return false;
  return true;
}

/**
 * Typed as a question rather than a name to look up: a question word or helper verb first, a
 * question mark, or Spanish question words. "Rats in Bushwick", "350 5th Ave" and "Astoria" are
 * searches; "are there rats in Bushwick" and "where can I park" are questions, which Ask answers,
 * choosing among the built-in answers first.
 */
export const questionShaped = (q: string) =>
  /\?\s*$|^\s*¿/.test(q) ||
  /^\s*(?:what|what's|whats|which|where|where's|when|why|who|whose|how|is|are|was|were|do|does|did|can|could|should|will|would|has|have|had|any|tell me|show me|i want|i need|i'm looking|im looking|looking for|qu[ée]|cu[áa]l\w*|d[óo]nde|cu[áa]ndo|c[óo]mo|por qu[ée]|qui[ée]n\w*|hay|puedo|tengo|necesito|busco)\b/i.test(
    q,
  );
