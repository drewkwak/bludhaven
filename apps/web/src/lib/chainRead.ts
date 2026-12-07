// Typed searches that ask for a chain (C14, ADR 0041): "ZIP codes with 40+ bars, then noise
// complaints", "neighborhoods with above-average rats and HPD violations per home". Read only when
// the words name a level of areas and either two measures or one measure with a number or "above
// average", and every other word is one this reader knows: anything else goes on to the other
// readers. Reads the reader's words (English; Spanish arrives through the phrasebook). Pure.
import type { Chain, ChainGrain, ChainNorm, ChainStep, Keep, MeasureRef } from "@bludhaven/schema";
import { MAX_STEPS } from "@bludhaven/schema";

/** Measures a chain can read, longest phrases first: each has area cubes (see lib/chainLoad). */
const INCOME: MeasureRef = { dataset: "acs", cat: "median_household_income" };
const RENT: MeasureRef = { dataset: "rent" };
/** Measures that are a value every area has, not a count of things. */
const VALUES = new Set(["acs", "rent"]);
/** Words that carry their own rule with them: "low-income", "wealthy". */
const RULED: [RegExp, MeasureRef, Keep][] = [
  [/(?:low|lower|lowest|poor|poorer|poorest)[- ]income|poor(?:er|est)?/, INCOME, "below"],
  [/(?:high|higher|highest)[- ]income|wealthy|wealthier|wealthiest|rich|richer|richest|affluent/, INCOME, "above"],
  [/(?:high|higher|highest)[- ]rents?|expensive|pricey|pricier/, RENT, "above"],
  [/(?:low|lower|lowest|cheap|cheaper)[- ]rents?|cheap|cheaper|cheapest|inexpensive/, RENT, "below"],
];

const MEASURES: [RegExp, MeasureRef][] = [
  // "311 complaints about noise" is noise, not 311 and noise.
  [/(?:311 )?(?:complaints?|calls?|reports?) (?:about|for|over|of) noise(?: at night)?/, { dataset: "noise311" }],
  [/(?:median )?(?:household )?incomes?|earnings/, INCOME],
  [/(?:median )?(?:gross )?rents?(?: prices?| costs?| levels?)?|housing costs?/, RENT],
  [
    /(?:night ?time |late ?night |overnight )noise(?: complaints?)?|noise(?: complaints?)? (?:at night|after dark|overnight)/,
    { dataset: "noise311", cat: "night" },
  ],
  [
    /(?:daytime |day ?time )noise(?: complaints?)?|noise(?: complaints?)? (?:during the day|by day)/,
    { dataset: "noise311", cat: "day" },
  ],
  [/(?:311 )?noise(?: complaints?| reports?| calls?)?|noisy/, { dataset: "noise311" }],
  [/liquor stores?/, { dataset: "liquor", cat: "liquor-store" }],
  [/(?:liquor|alcohol) licen[cs]es?/, { dataset: "liquor" }],
  [
    /bars?(?: and restaurants?)?(?: licen[cs]es?| liquor licen[cs]es?)?|bar licen[cs]es?|nightlife/,
    { dataset: "liquor", cat: "food-and-beverage-business" },
  ],
  [
    /(?:cannabis|weed|marijuana) (?:dispensar(?:y|ies)|shops?|stores?)|dispensar(?:y|ies)|cannabis(?: licen[cs]es?)?/,
    { dataset: "cannabis" },
  ],
  [/failed rat inspections?|rat activity/, { dataset: "rodents", cat: "failed-for-rat-activity" }],
  [
    /(?:rat|rodent) (?:inspections?|complaints?|sightings?|reports?|problems?|issues?|infestations?)|rats|rodents/,
    { dataset: "rodents" },
  ],
  [/(?:hpd|housing) complaints?|tenant complaints?/, { dataset: "hpdcomplaints" }],
  [/(?:hpd |housing |housing code |code )?violations/, { dataset: "hpd" }],
  [/(?:dob|building) violations/, { dataset: "dobviol" }],
  [
    /(?:311 )?(?:no heat|heat(?: and hot water)?|hot water)(?: complaints?)?/,
    { dataset: "311x", cat: "heat-hot-water" },
  ],
  [/(?:311 )?illegal parking(?: complaints?)?/, { dataset: "311x", cat: "illegal-parking" }],
  [/(?:311 )?blocked driveways?(?: complaints?)?/, { dataset: "311x", cat: "blocked-driveway" }],
  [
    /(?:311 )?(?:street conditions?|potholes?|bad streets?)(?: complaints?)?/,
    { dataset: "311x", cat: "street-condition" },
  ],
  [/(?:311 )?abandoned (?:vehicles?|cars?)(?: complaints?)?/, { dataset: "311x", cat: "abandoned-vehicle" }],
  [/(?:311 )?plumbing(?: complaints?)?/, { dataset: "311x", cat: "plumbing" }],
  [
    /elevator(?: complaints?| outages?| problems?)?/,
    { dataset: "dobcomplaints", cat: "elevator-defective-inoperative" },
  ],
  [/illegal (?:conversions?|apartments?|units?)/, { dataset: "dobcomplaints", cat: "illegal-conversion" }],
  [
    /after ?hours (?:construction|work)(?: complaints?)?/,
    { dataset: "dobcomplaints", cat: "after-hours-work-illegal" },
  ],
  [/(?:dob|building|construction) complaints?/, { dataset: "dobcomplaints" }],
  [
    /(?:restaurants? (?:with )?(?:an? )?)?c grades?|c graded restaurants?|restaurants? graded c/,
    { dataset: "grades", cat: "c" },
  ],
  [/(?:graded )?restaurants?(?: grades?| inspections?)?/, { dataset: "grades" }],
  [/311(?: complaints?| calls?| requests?| reports?)?/, { dataset: "311x" }],
  [/(?:felony )?assaults?/, { dataset: "crimetypes", cat: "felony-assault" }],
  [/robber(?:y|ies)|muggings?/, { dataset: "crimetypes", cat: "robbery" }],
  [/burglar(?:y|ies)|break ?ins?/, { dataset: "crimetypes", cat: "burglary" }],
  [/car thefts?|stolen cars?|auto thefts?|vehicle thefts?/, { dataset: "crimetypes", cat: "car-theft" }],
  [/murders?|homicides?/, { dataset: "crimetypes", cat: "murder" }],
  [/felon(?:y|ies)(?: complaints?)?/, { dataset: "nypd", cat: "felony" }],
  [/crimes?|crime complaints?|(?:nypd|police) complaints?/, { dataset: "nypd" }],
  [/shootings?/, { dataset: "shootings" }],
  [/arrests?/, { dataset: "arrests" }],
  [
    /pedestrians? (?:injur(?:ies|ed)|hurt)|pedestrian injur(?:y|ies)/,
    { dataset: "collisions", cat: "pedestrians_injured" },
  ],
  [/cyclists? (?:injur(?:ies|ed)|hurt)/, { dataset: "collisions", cat: "cyclists_injured" }],
  [/traffic deaths?|crash deaths?/, { dataset: "collisions", cat: "killed" }],
  [/(?:car |traffic )?(?:crashes|collisions)/, { dataset: "collisions" }],
  [/evictions?/, { dataset: "evictions" }],
  [/bed ?bugs?(?: reports?)?/, { dataset: "bedbugs", cat: "infested_units" }],
  [/(?:street )?trees/, { dataset: "trees" }],
  [/(?:vacant|empty) (?:storefronts?|stores?)/, { dataset: "storefronts", cat: "vacant" }],
  [/storefronts?/, { dataset: "storefronts" }],
  [/citi ?bike(?: trips?| rides?)?|bike share(?: trips?)?/, { dataset: "citibike" }],
  [
    /(?:ambulance|ems)(?: calls?| runs?| dispatch(?:es)?| incidents?| responses?)?|medical emergenc(?:y|ies)(?: calls?)?/,
    { dataset: "ems" },
  ],
  [/(?:building |structural )?fires/, { dataset: "fdny", cat: "structural-fires" }],
  [
    /(?:fdny|fire department|fire)(?: calls?| incidents?| dispatch(?:es)?| runs?| responses?)|fdny/,
    { dataset: "fdny" },
  ],
  [/(?:day ?cares?|child ?care)(?: centers?| programs?)?/, { dataset: "childcare" }],
  [/(?:construction|building) permits?|dob permits?|permits/, { dataset: "dob" }],
  [/affordable (?:housing|homes|units|apartments)/, { dataset: "affordable" }],
  [/(?:home |property )?sales/, { dataset: "sales" }],
  [/housing court(?: cases?)?|(?:hpd )?litigations?/, { dataset: "litigations" }],
];

const GRAINS: [RegExp, ChainGrain][] = [
  [/zip ?codes?|zips?|zipcodes?|postal codes?/, "zip"],
  [/census tracts?|tracts?/, "tract"],
  [/neighbou?rhoods?|nabes|hoods/, "nta"],
];

const AREAS = /areas?|places|parts of (?:the )?(?:city|town|nyc)|communities|districts|sections of (?:the )?city/;

const BOROUGHS: [RegExp, string][] = [
  [/(?:the )?bronx/, "36005"],
  [/brooklyn/, "36047"],
  [/manhattan/, "36061"],
  [/queens/, "36081"],
  [/staten island/, "36085"],
];

const NUM = String.raw`(\d{1,6}(?:\.\d+)?)`;
/** Rules a step can carry, tried in order; `n` reads the number from the match. */
const RULES: [RegExp, Keep, ((m: RegExpExecArray) => number)?][] = [
  [new RegExp(String.raw`top ${NUM}|${NUM} (?:most|highest|worst)`), "top", (m) => Number(m[1] ?? m[2])],
  [new RegExp(String.raw`bottom ${NUM}|${NUM} (?:fewest|lowest|least)`), "bottom", (m) => Number(m[1] ?? m[2])],
  [
    new RegExp(String.raw`${NUM} ?\+|${NUM} or more|${NUM} and (?:up|over|above)|at least ${NUM}`),
    "ge",
    (m) => Number(m[1] ?? m[2] ?? m[3] ?? m[4]),
  ],
  [
    new RegExp(String.raw`(?:more|greater) than ${NUM}|over ${NUM}|above ${NUM}`),
    "ge",
    (m) => Number(m[1] ?? m[2] ?? m[3]) + 1,
  ],
  [
    new RegExp(String.raw`${NUM} or (?:fewer|less)|at most ${NUM}|no more than ${NUM}`),
    "le",
    (m) => Number(m[1] ?? m[2] ?? m[3]),
  ],
  [
    new RegExp(String.raw`(?:fewer|less) than ${NUM}|under ${NUM}|below ${NUM}`),
    "le",
    (m) => Math.max(0, Number(m[1] ?? m[2] ?? m[3]) - 1),
  ],
  [
    /(?:above|over|higher than|more than|worse than) (?:the )?(?:city ?(?:wide )?|nyc |new york )?(?:average|avg|typical|median|norm|rate)|above[ -]average|higher[ -]than[ -]average/,
    "above",
  ],
  [
    /(?:below|under|lower than|less than|fewer than|better than) (?:the )?(?:city ?(?:wide )?|nyc |new york )?(?:average|avg|typical|median|norm|rate)|below[ -]average|lower[ -]than[ -]average/,
    "below",
  ],
  [/without(?: any)?|no|zero|none/, "none"],
  // "High crime", "lots of bars", "few trees": against the city's rate, after any number was read.
  [/(?:very |really )?(?:high|heavy|lots of|a lot of|plenty of|tons of|is high|are high)/, "above"],
  [/(?:very |really )?(?:low|few|very few|little|light|is low|are low|are few|is rare|are rare|rare)/, "below"],
];

const NORMS: [RegExp, Exclude<ChainNorm, "d">][] = [
  [
    /per (?:person|people|resident|residents|capita|head|1 ?000 (?:people|residents)|10 ?000(?: (?:people|residents))?)|by population|population adjusted/,
    "res",
  ],
  [/per (?:home|homes|apartment|apartments|unit|units|household|households|1 ?000 homes)/, "homes"],
  [/per (?:square (?:mile|kilometer|km)|sq ?(?:mi|km)|km2|acre)|density/, "km2"],
  [/in total|total|raw count|overall count/, "raw"],
];

/** Words a chain search may carry beside its measures, rules, level and borough. */
const KNOWN = new Set(
  (
    "a an the and or with that have has having had also plus then than which what where whats show me list find map " +
    "see give get compare comparing vs versus are is were be do does there their them those these of in for by on to at " +
    "all every each city nyc new york citywide wide across most many more lots lot high highest higher heavy fewest fewer least lowest lower less " +
    "large big number numbers count counts rate rates level levels ranked rank ranking order ordered sorted sort how " +
    "complaints complaint reports report calls call licenses license any some both too as well correlation correlate " +
    "correlated link linked relationship related relate between overlap overlaps overlapping intersect coincide line up lines go together match matches against along together alongside same filter filtered " +
    "keep only just add stack stacked layer layered also plus please i want to see like would can could you " +
    "but while yet whereas few little low lower fewer problem problems issue issues rates per where when who " +
    "about how much versus x each across throughout among within side over time both either hpd dob nypd fdny"
  ).split(" "),
);

const norm = (s: string) =>
  ` ${s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/(\d)\s*\+/g, "$1+")
    .replace(/[^a-z0-9+. ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;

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
    if (prev < 0 || (words.length <= 2 && !joined)) return next;
  }
  return Math.max(prev, 0);
}

export interface ChainRead {
  chain: Chain;
  /** Steps only, no level: words to add to a chain already open ("and noise"). */
  addOnly: boolean;
}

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

/** "Per home" follows what it divides: it goes with the measure before it. */
function withNorms(steps: ChainStep[], norms: readonly (Hit & { n: ChainNorm })[], ms: readonly Found[]) {
  for (const n of norms) {
    const before = ms.filter((x) => x.at.to <= n.from).length - 1;
    const st = steps[Math.max(before, 0)];
    if (st) st.norm = n.n;
  }
}

/**
 * The reading's finishing rules: a count before the level is a top n on the first step; a bare
 * "with noise" after the first step keeps the areas that have any (the first step only names what to
 * list); a count typed with no "per" is a count of things ("40+ bars" is 40 licenses).
 */
function finish(steps: ChainStep[], ms: readonly Found[], t: string, leadN: number | undefined) {
  const first = steps[0];
  if (leadN !== undefined && first?.keep === "show")
    steps[0] = { ...first, keep: / (?:fewest|least|lowest) /.test(t) ? "bottom" : "top", value: leadN };
  ms.forEach((f, i) => {
    const st = steps[i];
    // A median (income, rent) is had by every area: "with income" only names it.
    if (i === 0 || st?.keep !== "show" || VALUES.has(f.measure.dataset)) return;
    if (/ (?:with|have|having|has|had|that have) (?:any |some )?$/.test(t.slice(0, f.at.from)))
      steps[i] = { ...st, keep: "any" };
  });
  for (const st of steps) if ((st.keep === "ge" || st.keep === "le") && st.norm === "d") st.norm = "raw";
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

/**
 * Words a loose reading never passes over: change over time, a negation, a place or a date would
 * each change what was asked, so a search with one is left to Ask.
 */
const RISKY =
  /^(?:ris\w*|rose|increas\w*|decreas\w*|grew|grow\w*|fell|fall\w*|drop\w*|declin\w*|chang\w*|went|gone|since|before|after|during|years?|months?|weeks?|days?|today|yesterday|last|past|recent\w*|trend\w*|wait\w*|long|longer|longest|fast\w*|slow\w*|quick\w*|time|times|respon\w*|takes?|took|how|not|never|dont|doesnt|isnt|arent|wasnt|without|near|nearby|street|avenue|ave|st|blvd|road|my|our|this|here|why|cause\w*|because|predict\w*|\d\S*)$/;

/** Words a loose reading may pass over: a few, none of them risky, and no measure no chain holds. */
function looseOk(rest: string): boolean {
  const s = { v: rest };
  if (take(s, UNHELD).length > 0) return false;
  const unknown = s.v.split(" ").filter((w) => w !== "" && !KNOWN.has(w));
  return unknown.length <= 4 && !unknown.some((w) => RISKY.test(w));
}

/**
 * The words a chain is read from, each kind taken out in turn; undefined when any is doubled or
 * unknown. `loose` passes over a few unknown words that change nothing (see looseOk).
 */
function partsOf(t: string, loose: boolean) {
  const s = { v: t };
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
  const unknown = loose ? !looseOk(s.v) : s.v.split(" ").some((w) => w !== "" && !KNOWN.has(w));
  if (unknown || ms.length === 0 || ms.length > MAX_STEPS || grains.size > 1 || boros.size > 1) return undefined;
  return { leadN, grain: [...grains][0], boro: [...boros][0], areas, ms, rules, norms };
}

/**
 * A chain from a search's words, or undefined when the words ask for something else. `single` takes
 * one measure over a level too, for a search no other rule read. `loose` reads two or more measures
 * past a few words that change nothing ("neighborhoods that suffer from both rats and evictions"),
 * for a stack no other rule read: the chips then show what was read.
 */
export function readChain(text: string, single = false, loose = false): ChainRead | undefined {
  const t = norm(text);
  const p = partsOf(t, loose);
  if (!p || (loose && p.ms.length < 2)) return undefined;
  const steps: ChainStep[] = p.ms.map((f) => ({ measure: f.measure, norm: "d", keep: f.keep ?? "show" }));
  if (!withRules(steps, p.rules, p.ms, t)) return undefined;
  withNorms(steps, p.norms, p.ms);
  finish(steps, p.ms, t, p.leadN);
  const adding = / (?:add|and|plus|also|then|with)$/.test(t.slice(0, p.ms[0]?.at.from ?? 0).trimEnd());
  if (!isChain(steps, p, adding, single)) return undefined;
  const chain: Chain = {
    ...(p.grain ? { grain: p.grain } : {}),
    scope: p.boro === undefined ? { kind: "city" } : { kind: "borough", id: p.boro },
    steps,
    sort: 0,
  };
  return { chain, addOnly: !p.grain && !p.areas && (adding || steps.length === 1) };
}

/** Measures people stack that no chain holds: they still mark a search as a stack, for Ask. */
const UNHELD =
  /asthma|air (?:quality|pollution)|pollution|garbage|trash|litter|graffiti|schools?|rent burden(?:ed)?|homeless(?:ness)?|shelters?|obesity|diabetes|overdoses?|poverty|unemployment|jobs|subway (?:ridership|stations?)|parks?|heat vulnerability|restaurant violations?/;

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
