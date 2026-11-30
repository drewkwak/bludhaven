// The lead of a side-by-side ("Williamsburg vs Bushwick", QA-103): what a renter weighs first, in
// words. Rent by place, then the renter measure on which the places differ most, as a ratio between
// them ("about 2 times Williamsburg's rate"). Pure, so the panel only loads and lays out.
import type { MeasureRead } from "./placeVerdict";

const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const and = (xs: readonly string[]) =>
  xs.length > 2 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs.join(" and ");

/** A difference this small isn't worth a headline. */
export const LEAD_MIN = 1.25;
/** Counts this small make a ratio noise. */
const MIN_N = 10;

export interface Widest {
  key: string;
  words: string;
  hi: number;
  lo: number;
  ratio: number;
}

/** The renter measure where the places' rates are furthest apart (as a ratio), if any clears LEAD_MIN. */
export function widest(facts: readonly (readonly (MeasureRead | undefined)[])[], ordered = false): Widest | undefined {
  let best: Widest | undefined;
  for (const row of facts) {
    if (!row.length || row.some((m) => !m || m.n < MIN_N)) continue;
    const ms = row as readonly MeasureRead[];
    const rates = ms.map((m) => m.rate);
    const hi = rates.indexOf(Math.max(...rates));
    const lo = rates.indexOf(Math.min(...rates));
    const ratio = rates[hi]! / rates[lo]!;
    if (ratio >= LEAD_MIN && (!best || ratio > best.ratio))
      best = { key: ms[0]!.key, words: ms[0]!.words, hi, lo, ratio };
    // In order of weight, the first measure that differs leads ("serious crimes" before "pedestrians hurt").
    if (ordered && best) return best;
  }
  return best;
}

/** "Williamsburg's median rent is $2,450 and Bushwick's $1,980; Bushwick has about 2 times Williamsburg's rate of shootings per resident." */
export function compareLead(
  names: readonly string[],
  rents: readonly (number | null)[] | undefined,
  facts: readonly (readonly (MeasureRead | undefined)[])[],
  per: (key: string) => string,
  /** What "within a quarter of each other" is about: the measures led with, in order of weight. */
  on?: string,
): string | undefined {
  const parts: string[] = [];
  if (rents && rents.length === names.length && rents.every((v) => v != null)) {
    const rs = rents as number[];
    parts.push(
      names.length === 2
        ? `${names[0]}'s median rent is ${usd(rs[0]!)} and ${names[1]}'s ${usd(rs[1]!)}`
        : `median rents run ${and(names.map((n, i) => `${usd(rs[i]!)} in ${n}`))}`,
    );
  }
  const w = widest(facts, !!on);
  if (w)
    parts.push(
      w.ratio >= 1.95
        ? `${names[w.hi]} has about ${Math.round(w.ratio)} times ${names[w.lo]}'s rate of ${w.words} per ${per(w.key)}`
        : `${names[w.hi]} has about ${Math.round((w.ratio - 1) * 100)}% more ${w.words} per ${per(w.key)} than ${names[w.lo]}`,
    );
  else if (facts.some((r) => r.length && r.every((m) => m && m.n >= MIN_N)))
    parts.push(`on ${on ?? "crime, housing-code violations and rats"} they are within a quarter of each other`);
  if (!parts.length) return undefined;
  const s = parts.join("; ");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}
