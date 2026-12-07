// Which measure a rule word sits with in a search the stack reader reads ("rats above average and
// evictions", "heat above average, fewer evictions").
import type { Keep, MeasureRef } from "@bludhaven/schema";
import { superlative } from "./chainWords";

export interface Hit {
  from: number;
  to: number;
}

export interface Found {
  measure: MeasureRef;
  at: Hit;
  keep?: Keep;
}

const JOINS = new Set(["and", "then", "plus", "also", "with", "or", "vs", "versus", "but", "while", "whereas", "yet"]);

/** The measure a rule or count sits with: the next one when only a word or two lies between, else the one before. */
export function owner(at: Hit, ms: readonly Found[], text: string, rules: readonly Hit[] = []): number {
  const next = ms.findIndex((x) => x.at.from >= at.to);
  const prev = next < 0 ? ms.length - 1 : next - 1;
  // "Heat above average, fewer evictions": a rule or "fewer" before the next measure is that measure's own (QA-482).
  const upto = ms[next]?.at.from ?? 0;
  const between =
    rules.some((o) => o !== at && o.from >= at.to && o.to <= upto) ||
    superlative(` ${text.slice(at.to, upto).trim()}`) !== undefined ||
    postfixed(ms[next], text, rules);
  if (next >= 0 && !between) {
    const gap = text.slice(at.to, ms[next]?.at.from).trim();
    const words = gap ? gap.split(" ") : [];
    // "Rats above average and evictions": a joining word between says the rule closed the step before.
    const joined = words.some((w) => JOINS.has(w));
    // "Heat complaints are bad, add evictions": a rule said as "is …" tells of the measure before it.
    const said = /^(?:is|are|gets?|got|runs?|stays?) /.test(text.slice(at.from, at.to));
    if (prev < 0 || (words.length <= 2 && !joined && !said)) return next;
  }
  return Math.max(prev, 0);
}

/** "Rats above average, heat above average": the next measure has its own side right after it. */
function postfixed(m: Found | undefined, text: string, rules: readonly Hit[]): boolean {
  if (!m) return false;
  return rules.some(
    (o) => o.from >= m.at.to && !text.slice(m.at.to, o.from).trim() && AVG_SIDE.test(text.slice(o.from, o.to)),
  );
}

const AVG_SIDE = /^(?:above|below) average$/;
