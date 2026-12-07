// Typed searches that ask for a chain (C14, ADR 0041): "ZIP codes with 40+ bars, then noise
// complaints", "neighborhoods with above-average rats and HPD violations per home". Read only when
// the words name a level of areas and either two measures or one measure with a number or "above
// average", and every other word is one this reader knows: anything else goes on to the other
// readers. Reads the reader's words (English; Spanish arrives through the phrasebook). Pure.
import type { Chain, ChainGrain, ChainNorm, ChainStep, Keep, MeasureRef } from "@bludhaven/schema";
import { MAX_STEPS } from "@bludhaven/schema";
import { mend } from "./chainMend";
import { AREAS, BOROUGHS, GRAINS, KNOWN, MEASURES, NORMS, RISKY, RULED, RULES, UNHELD, VALUES } from "./chainWords";

const norm = (s: string) =>
  mend(
    ` ${s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/(\d),(\d{3})/g, "$1$2")
      .replace(/(\d)\s*\+/g, "$1+")
      .replace(/[^a-z0-9+. ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()} `,
  );

const JOINS = new Set(["and", "then", "plus", "also", "with", "or", "vs", "versus", "but", "while", "whereas", "yet"]);

interface Hit {
  from: number;
  to: number;
}

/** Each match of `re` as a whole-word span, first from left; consumed spans are blanked in `s`. */
function take(s: { v: string }, re: RegExp): (Hit & { m: RegExpExecArray })[] {
  const out: (Hit & { m: RegExpExecArray })[] = [];
  const g = new RegExp(` (?:${re.source})(?= )`, "g");
  let m: RegExpExecArray | null;
  while ((m = g.exec(s.v))) {
    const from = m.index + 1,
      to = m.index + m[0].length;
    out.push({ from, to, m });
    s.v = s.v.slice(0, from) + " ".repeat(to - from) + s.v.slice(to);
    g.lastIndex = to;
  }
  return out;
}

interface Found {
  measure: MeasureRef;
  at: Hit;
  keep?: Keep;
}

/** The measures named, in the order typed. */
function measuresIn(s: { v: string }): Found[] {
  const out: Found[] = [];
  for (const [re, measure, keep] of RULED) for (const h of take(s, re)) out.push({ measure, at: h, keep });
  for (const [re, measure] of MEASURES) for (const h of take(s, re)) out.push({ measure, at: h });
  // "Rents are cheap": the measure and its own word are one step, where the measure was first named.
  const same = (a: MeasureRef, b: MeasureRef) => a.dataset === b.dataset && a.cat === b.cat;
  const merged = out.flatMap((f) => {
    if (f.keep !== undefined && out.some((x) => x.keep === undefined && same(x.measure, f.measure))) return [];
    const ruled =
      f.keep === undefined ? out.find((x) => x.keep !== undefined && same(x.measure, f.measure)) : undefined;
    return [ruled ? { ...f, keep: ruled.keep } : f];
  });
  return merged.sort((a, b) => a.at.from - b.at.from);
}

/** The measure a rule or count sits with: the next one when only a word or two lies between, else the one before. */
function owner(at: Hit, ms: readonly Found[], text: string): number {
  const next = ms.findIndex((x) => x.at.from >= at.to);
  const prev = next < 0 ? ms.length - 1 : next - 1;
  if (next >= 0) {
    const gap = text.slice(at.to, ms[next]?.at.from).trim();
    const words = gap ? gap.split(" ") : [];
    // "Rats above average and evictions": a joining word between says the rule closed the step before.
    const joined = words.some((w) => JOINS.has(w));
    // "Noise is bad, add bars": a rule said as "is …" tells of the measure before it.
    const said = /^(?:is|are|gets?|got|runs?|stays?) /.test(text.slice(at.from, at.to));
    if (prev < 0 || (words.length <= 2 && !joined && !said)) return next;
  }
  return Math.max(prev, 0);
}

export interface ChainRead {
  chain: Chain;
  /** Steps only, no level: words to add to a chain already open ("and noise"). */
  addOnly: boolean;
  /** In a partial reading, the words left out (a change over time, a measure Pier doesn't hold). */
  left?: string[];
}

/**
 * How strictly words are read: every word known; a few unknown words that change nothing; or the
 * measures named, whatever else the words say, with the words left out listed for a note.
 */
export type ReadMode = "strict" | "loose" | "partial";

interface Rule extends Hit {
  keep: Keep;
  value?: number;
}

/** Each rule on the step it sits with; false when a number in one cannot be read. */
function withRules(steps: ChainStep[], rules: readonly Rule[], ms: readonly Found[], t: string): boolean {
  for (const r of rules) {
    const i = owner(r, ms, t);
    const st = steps[i];
    // "No" right before a measure names that measure's absence; anywhere else it is not a rule.
    if (!st || (r.keep === "none" && i !== ms.findIndex((x) => x.at.from >= r.to))) continue;
    if (r.value !== undefined && !Number.isFinite(r.value)) return false;
    steps[i] = { ...st, keep: r.keep, ...(r.value === undefined ? {} : { value: r.value }) };
  }
  return true;
}

/**
 * "Lots of robberies and burglaries": a side typed before a measure and its "and" partner goes with
 * both, when the partner has no rule of its own.
 */
function shared(steps: ChainStep[], p: { rules: readonly Rule[]; ms: readonly Found[] }, t: string) {
  for (const r of p.rules) {
    // "Both run high": every measure named without its own rule takes it.
    if (t.slice(r.from, r.to).startsWith("both ") || / both (?:high|low) /.test(` ${t.slice(r.from, r.to)} `))
      steps.forEach((st, j) => {
        if (st.keep === "show") steps[j] = { ...st, keep: r.keep };
      });
    // Only a loose word ("lots of", "high"): "above-average rats and evictions" stays with the rats.
    if (
      (r.keep !== "above" && r.keep !== "below") ||
      /average|avg|median|rate|norm|typical/.test(t.slice(r.from, r.to))
    )
      continue;
    const i = p.ms.findIndex((x) => x.at.from >= r.to);
    const a = p.ms[i],
      b = p.ms[i + 1],
      nb = steps[i + 1];
    if (!a || !b || !nb || nb.keep !== "show" || owner(r, p.ms, t) !== i) continue;
    if (t.slice(a.at.to, b.at.from).trim() === "and") steps[i + 1] = { ...nb, keep: r.keep };
  }
  trailing(steps, p, t);
}

/** "Rats and noise high", "bares y robos son altos": a side said after a pair is both measures'. */
function trailing(steps: ChainStep[], p: { rules: readonly Rule[]; ms: readonly Found[] }, t: string) {
  for (const r of p.rules) {
    if (!/^(?:is |are )?(?:very |really )?(?:high|low|heavy|light)$/.test(t.slice(r.from, r.to))) continue;
    const j = p.ms.findLastIndex((x) => x.at.to <= r.from);
    const a = p.ms[j - 1],
      b = p.ms[j],
      sa = steps[j - 1];
    if (!a || !b || sa?.keep !== "show" || !/^(?:are|is)?$/.test(t.slice(b.at.to, r.from).trim())) continue;
    if (t.slice(a.at.to, b.at.from).trim() === "and") steps[j - 1] = { ...sa, keep: r.keep };
  }
}

/** "Per home" follows what it divides: it goes with the measure before it. */
function withNorms(steps: ChainStep[], norms: readonly (Hit & { n: ChainNorm })[], ms: readonly Found[]) {
  for (const n of norms) {
    const before = ms.filter((x) => x.at.to <= n.from).length - 1;
    const st = steps[Math.max(before, 0)];
    if (st) st.norm = n.n;
  }
}

const WORST =
  / (?:the )?(?:worst|hardest hit|most affected) (?:zip|postal|neighbou?rhoods?|areas|places|parts|census|tracts?)/;

/**
 * The reading's finishing rules: a count before the level is a top n on the first step; a bare
 * "with noise" after the first step keeps the areas that have any (the first step only names what to
 * list); a count typed with no "per" is a count of things ("40+ bars" is 40 licenses).
 */
function finish(steps: ChainStep[], ms: readonly Found[], t: string, leadN: number | undefined) {
  const first = steps[0];
  // "The worst neighborhoods for heat complaints": the first measure runs above the city (QA-435).
  if (first?.keep === "show" && WORST.test(t)) steps[0] = { ...first, keep: "above" };
  const lead = steps[0];
  if (leadN !== undefined && lead?.keep === "show")
    steps[0] = { ...lead, keep: / (?:fewest|least|lowest) /.test(t) ? "bottom" : "top", value: leadN };
  ms.forEach((f, i) => {
    const st = steps[i];
    // A median (income, rent) is had by every area: "with income" only names it.
    if (i === 0 || st?.keep !== "show" || VALUES.has(f.measure.dataset)) return;
    // "Then noise complaints", "then keep those with noise": a later step after "then" narrows the set,
    // as "with" does (an "any" that keeps every area runs as above the city rate, and says so).
    if (
      / (?:with|have|having|has|had|that have|then|then add|add|also add|plus|then keep(?: only)?(?: those| the ones)?(?: with)?) (?:any |some )?$/.test(
        t.slice(0, f.at.from),
      )
    )
      steps[i] = { ...st, keep: "any" };
  });
  for (const st of steps) if ((st.keep === "ge" || st.keep === "le") && st.norm === "d") st.norm = "raw";
  if (steps.length > 1) superlatives(steps, ms, t);
}

/**
 * In a stack, "the most crashes" and "fewer trees" cut against the city's rate (QA-425). One measure
 * alone stays a ranking ("ZIP codes with the most bars").
 */
function superlative(before: string): "above" | "below" | undefined {
  if (/ (?:the )?(?:most|more)$/.test(before)) return "above";
  if (/ (?:the )?(?:fewest|least|fewer|less)$/.test(before)) return "below";
  return undefined;
}

function superlatives(steps: ChainStep[], ms: readonly Found[], t: string) {
  ms.forEach((f, i) => {
    const st = steps[i];
    if (st?.keep !== "show") return;
    const before = t.slice(0, f.at.from).trimEnd();
    const keep = superlative(before);
    if (!keep) return;
    steps[i] = { ...st, keep };
    // "The most rats and HPD violations": the word is both measures'.
    const next = ms[i + 1],
      nst = steps[i + 1];
    if (next && nst?.keep === "show" && t.slice(f.at.to, next.at.from).trim() === "and")
      steps[i + 1] = { ...nst, keep };
  });
}

/**
 * Whether the words ask for a chain: a level and two measures or a cut, or steps to add. One measure
 * is a chain only with a cut the rankings don't make ("40+ bars", "above average"), or when `single`
 * says no ranking read it ("ZIP codes with the most bars").
 */
function isChain(
  steps: readonly ChainStep[],
  p: { grain?: ChainGrain; boro?: string; areas: boolean; ms: readonly Found[] },
  adding: boolean,
  single: boolean,
): boolean {
  // A word's own side ("cheap", "low-income") is no cut by itself: "the most expensive neighborhoods"
  // stays a ranking.
  const typed = (st: ChainStep, i: number) => p.ms[i]?.keep !== st.keep;
  // Two measures and nothing else ("bars and noise", "rats vs HPD violations in Brooklyn") are a
  // chain at the finest level both are published at.
  if (!p.grain && !adding && (p.areas || steps.length > 1)) return true;
  if (!p.grain) return p.boro === undefined && (adding || steps.some((st) => st.keep !== "show"));
  return (
    single ||
    steps.length > 1 ||
    steps.some((st, i) => st.keep !== "show" && st.keep !== "top" && st.keep !== "bottom" && typed(st, i))
  );
}

/** The words no rule read, in the order typed. */
const unknownIn = (rest: string) => rest.split(" ").filter((w) => w !== "" && !KNOWN.has(w));

/** Whether the words left over pass for the mode: none, a few that change nothing, or any. */
function passes(unknown: readonly string[], unheld: number, mode: ReadMode): boolean {
  if (mode === "partial") return true;
  if (unheld > 0) return false;
  if (mode === "strict") return unknown.length === 0;
  return unknown.length <= 4 && !unknown.some((w) => RISKY.test(w));
}

/**
 * The words a chain is read from, each kind taken out in turn; undefined when any is doubled or
 * unknown. `loose` passes over a few unknown words that change nothing (see looseOk).
 */
function partsOf(t: string, mode: ReadMode) {
  const s = { v: t };
  // "Rent burden" and "asthma" are measures no chain holds: taken first, so "rent" isn't read in one.
  const unheld = take(s, UNHELD).map((h) => h.m[0].trim());
  // "The 10 ZIP codes with the most shootings": a count before the level.
  const lead = take(s, /(?:the |top )?\d{1,3}(?= (?:zip|postal|neighbou?rhood|nabe|hood|census|tract))/)[0];
  const leadN = lead ? Number(/\d+/.exec(t.slice(lead.from, lead.to))?.[0]) : undefined;
  const grains = new Set(GRAINS.flatMap(([re, g]) => take(s, re).map(() => g)));
  // "Areas", "places", "parts of the city": a level of areas, the finest the measures share.
  const areas = take(s, AREAS).length > 0;
  const boros = new Set(BOROUGHS.flatMap(([re, id]) => take(s, re).map(() => id)));
  const ms = measuresIn(s);
  const rules: Rule[] = RULES.flatMap(([re, keep, n]) => take(s, re).map((h) => ({ ...h, keep, value: n?.(h.m) })));
  const norms = NORMS.flatMap(([re, n]) => take(s, re).map((h) => ({ ...h, n })));
  const unknown = unknownIn(s.v);
  if (!passes(unknown, unheld.length, mode) || ms.length === 0 || ms.length > MAX_STEPS) return undefined;
  if (grains.size > 1 || boros.size > 1) return undefined;
  const left = [...unheld, ...unknown];
  return { leadN, grain: [...grains][0], boro: [...boros][0], areas, ms, rules, norms, left, unheld: unheld.length };
}

const enough = (p: { ms: readonly Found[]; unheld: number }, mode: ReadMode) =>
  mode === "strict" || p.ms.length + (mode === "partial" ? p.unheld : 0) >= 2;

/**
 * A chain from a search's words, or undefined when the words ask for something else. `single` takes
 * one measure over a level too, for a search no other rule read. `loose` reads two or more measures
 * past a few words that change nothing ("neighborhoods that suffer from both rats and evictions"),
 * for a stack no other rule read: the chips then show what was read.
 */
export function readChain(text: string, single = false, mode: ReadMode = "strict"): ChainRead | undefined {
  const t = norm(text);
  const p = partsOf(t, mode);
  // A loose or partial reading needs two measures named; one held beside one we don't hold ("poor
  // neighborhoods with bad air") opens as a partial stack that says what it left out.
  if (!p || !enough(p, mode)) return undefined;
  const steps: ChainStep[] = p.ms.map((f) => ({ measure: f.measure, norm: "d", keep: f.keep ?? "show" }));
  if (!withRules(steps, p.rules, p.ms, t)) return undefined;
  withNorms(steps, p.norms, p.ms);
  shared(steps, p, t);
  finish(steps, p.ms, t, p.leadN);
  const adding = / (?:add|and|plus|also|then|with)$/.test(t.slice(0, p.ms[0]?.at.from ?? 0).trimEnd());
  if (!isChain(steps, p, adding, single || mode === "partial")) return undefined;
  const addOnly = !p.grain && !p.areas && (adding || steps.length === 1);
  return { chain: chainOf(steps, p), addOnly, ...(mode === "partial" && p.left.length > 0 ? { left: p.left } : {}) };
}

/** The chain the steps make at the level and borough read. */
const chainOf = (steps: ChainStep[], p: { grain?: ChainGrain; boro?: string }): Chain => ({
  ...(p.grain ? { grain: p.grain } : {}),
  scope: p.boro === undefined ? { kind: "city" } : { kind: "borough", id: p.boro },
  steps,
  sort: 0,
});

/**
 * Whether words read like a stacked search even where some are not ones a chain carries ("ZIP codes
 * with lots of bars and asthma"): a level and a measure, or two measures. Such a search goes to Ask,
 * never to a note that it couldn't be read.
 */
export function looksChained(text: string): boolean {
  const s = { v: norm(text) };
  const grains = GRAINS.some(([re]) => take(s, re).length > 0);
  const n = measuresIn(s).length + take(s, UNHELD).length;
  return n >= 2 || (grains && n >= 1);
}

/** Words an edit to an open chain may carry beside its verb and what it names. */
const EDIT_WORDS = new Set(
  (
    "instead rather switch change show use view see make it them this that the list by to at in into on only just " +
    "within limit restrict focus zoom level levels please now go back and then also all of every whole entire five " +
    "out off away rid get no more first highest lowest top it s"
  ).split(" "),
);

/** Every word left is one an edit or a chain search carries. */
const allKnown = (v: string) => v.split(" ").every((w) => w === "" || EDIT_WORDS.has(w) || KNOWN.has(w));

/** The open chain's steps the named measures point at. */
function stepsNamed(chain: Chain, named: readonly Found[]): number[] {
  return chain.steps.flatMap((st, i) =>
    named.some(
      (f) =>
        f.measure.dataset === st.measure.dataset && (f.measure.cat === undefined || f.measure.cat === st.measure.cat),
    )
      ? [i]
      : [],
  );
}

const REMOVE = /(?:remove|drop|delete|take (?:off|out|away)|get rid of|clear|hide|no more|lose)/;
const SORT = /(?:sort|sorted|rank|ranked|order|ordered|list|listed)(?: it| them| the list| this)? by/;
const CITY =
  /citywide|city ?wide|(?:the )?whole city|all (?:five |5 )?boroughs|every borough|all of (?:nyc|new york|the city)/;

/** "remove rats", "drop the noise step": the chain without those steps; undefined when none is left. */
function removing(s: { v: string }, chain: Chain): Chain | undefined | null {
  if (!take(s, REMOVE).length) return null;
  const idx = stepsNamed(chain, measuresIn(s));
  if (!idx.length || !allKnown(s.v)) return null;
  const steps = chain.steps.filter((_, i) => !idx.includes(i));
  return steps.length ? { ...chain, steps, sort: Math.min(chain.sort, steps.length - 1) } : undefined;
}

/** "sort by evictions": the list ordered by that step. */
function sorting(s: { v: string }, chain: Chain): Chain | null {
  if (!take(s, SORT).length) return null;
  const [i] = stepsNamed(chain, measuresIn(s));
  return i !== undefined && allKnown(s.v) ? { ...chain, sort: i } : null;
}

/** "by ZIP code instead", "only in Queens", "citywide": the same steps at another level or over other areas. */
function reframing(s: { v: string }, chain: Chain): Chain | null {
  const grains = GRAINS.flatMap(([re, g]) => take(s, re).map(() => g));
  const boros = BOROUGHS.flatMap(([re, id]) => take(s, re).map(() => id));
  const city = take(s, CITY).length > 0;
  if (measuresIn(s).length || (!grains.length && !boros.length && !city) || !allKnown(s.v)) return null;
  if (new Set(grains).size > 1 || new Set(boros).size > 1) return null;
  const [grain] = grains,
    [boro] = boros;
  const out: Chain = { ...chain, ...(grain ? { grain } : {}) };
  if (boro) out.scope = { kind: "borough", id: boro };
  else if (city) out.scope = { kind: "city" };
  return out;
}

/**
 * An edit to the open chain: "remove rats", "sort by evictions", "by ZIP code instead", "only in
 * Queens", "citywide". Null when the words are not an edit; undefined when the edit leaves no step.
 */
export function editChain(text: string, chain: Chain): Chain | undefined | null {
  const t = norm(text);
  for (const edit of [removing, sorting, reframing]) {
    const got = edit({ v: t }, chain);
    if (got !== null) return got;
  }
  return null;
}

/** How many measures the words name, held or not ("rats and garbage complaints": 2). */
export function measuresNamed(text: string): number {
  const s = { v: norm(text) };
  return measuresIn(s).length + take(s, UNHELD).length;
}

/** Two or more measures over a level of areas ("neighborhoods where heat complaints went up and evictions are high"). */
export function overAreas(text: string): boolean {
  const s = { v: norm(text) };
  const level = GRAINS.some(([re]) => take(s, re).length > 0) || take(s, AREAS).length > 0;
  return level && measuresIn(s).length + take(s, UNHELD).length >= 2;
}

/** Words that ask a stack over a level of areas ("bronx neighborhoods with asthma and trucks"). */
export function stackAsked(text: string): boolean {
  const s = { v: norm(text) };
  const level = GRAINS.some(([re]) => take(s, re).length > 0) || take(s, AREAS).length > 0;
  return level && looksChained(text);
}
