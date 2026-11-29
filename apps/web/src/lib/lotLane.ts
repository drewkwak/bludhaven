// "How many evictions has this building had?" (usefulness Q7), and the same for any lane a building
// page draws (violations, complaints, court cases, bedbugs, permits, 311): which lane a question
// names, matched on the lanes' own labels, and the building's count by year against the other
// buildings on its block per home. Pure: the panel loads the block file.
import { BUILDING_LANES, monthOf, type LaneKey, type Lot } from "@bludhaven/schema/building";
import { catOf } from "./categoryRank";

/** The lane a question names ("evictions", "HPD violations", "housing court"), or undefined. */
export function laneOf(q: string): LaneKey | undefined {
  // "Court cases" and "Housing court" name litigation; the labels carry the rest.
  const lanes = BUILDING_LANES.map((l) => ({ key: l.key, label: l.key === "litig" ? `${l.label} litigation lawsuits` : l.label, total: 0 }));
  return catOf(q, lanes) as LaneKey | undefined;
}
/** "How many …", "has it had …", "any … here": a count asked about one building. */
export const laneAsked = (q: string) => /\b(how many|how often|number of|history|ever|any|record of|had|have there been)\b/i.test(q);

export interface LaneYears { a: string | null; years: number[]; here: number[]; block: number[]; total: number; units: number | null; blockUnits: number; blockLots: number; last: number }

const byYear = (packed: number[] | undefined, years: number[]) => {
  const out = years.map(() => 0);
  if (packed) for (let i = 0; i < packed.length; i += 2) { const k = years.indexOf(monthOf(packed[i]!).year); if (k >= 0) out[k]! += packed[i + 1]!; }
  return out;
};

/**
 * The lane's count by year from `from` through `to` at the building, and the summed count for the
 * other homes-bearing lots on its block (those with a unit count), so per home they compare.
 */
export function laneYears(lots: Record<string, Lot>, bbl: string, lane: string, from: number, to: number): LaneYears | undefined {
  const me = lots[bbl];
  if (!me) return undefined;
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const here = byYear(me.e[lane], years);
  const others = Object.entries(lots).filter(([k, l]) => k !== bbl && (l.u ?? 0) > 0);
  const block = years.map(() => 0);
  for (const [, l] of others) byYear(l.e[lane], years).forEach((n, i) => (block[i]! += n));
  let last = -1;
  const p = me.e[lane];
  if (p) for (let i = 0; i < p.length; i += 2) if (p[i + 1]! > 0) last = Math.max(last, p[i]!);
  return { a: me.a ?? null, years, here, block, total: here.reduce((a, b) => a + b, 0), units: me.u ?? null, blockUnits: others.reduce((a, [, l]) => a + (l.u ?? 0), 0), blockLots: others.length, last };
}

export interface WorstLot { bbl: string; a: string | null; units: number; n: number; per100: number }
/**
 * A landlord's worst buildings on one lane (usefulness Q4): each lot's records from month `from`
 * through `to` per 100 homes, worst first, among lots with at least `minUnits` homes so one bad
 * apartment in a two-family house doesn't lead. Lots with no record in the window are left out.
 */
export function worstLots(lots: Record<string, Lot>, lane: string, from: number, to: number, minUnits = 3): WorstLot[] {
  const out: WorstLot[] = [];
  for (const [bbl, l] of Object.entries(lots)) {
    const units = l.u ?? 0;
    if (units < minUnits) continue;
    const p = l.e[lane];
    let n = 0;
    if (p) for (let i = 0; i < p.length; i += 2) if (p[i]! >= from && p[i]! <= to) n += p[i + 1]!;
    if (n > 0) out.push({ bbl, a: l.a ?? null, units, n, per100: (n * 100) / units });
  }
  return out.sort((x, y) => y.per100 - x.per100 || y.n - x.n);
}
