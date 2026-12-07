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
/** Words that carry their own rule with them: "low-income", "wealthy". */
const RULED: [RegExp, MeasureRef, Keep][] = [
  [/(?:low|lower|lowest|poor|poorer|poorest)[- ]income|poor(?:er|est)?/, INCOME, "below"],
  [/(?:high|higher|highest)[- ]income|wealthy|wealthier|wealthiest|rich|richer|richest|affluent/, INCOME, "above"],
  [/(?:high|higher|highest)[- ]rents?|expensive|pricey|pricier/, RENT, "above"],
  [/(?:low|lower|lowest|cheap|cheaper)[- ]rents?|cheap|cheaper|cheapest|inexpensive/, RENT, "below"],
];

const MEASURES: [RegExp, MeasureRef][] = [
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
  [/(?:no heat|heat(?: and hot water)?|hot water)(?: complaints?)?/, { dataset: "311x", cat: "heat-hot-water" }],
  [/illegal parking(?: complaints?)?/, { dataset: "311x", cat: "illegal-parking" }],
  [/blocked driveways?(?: complaints?)?/, { dataset: "311x", cat: "blocked-driveway" }],
  [/311(?: complaints?| calls?| requests?| reports?)?/, { dataset: "311x" }],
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
  [/zip ?codes?|zips|zipcodes?|postal codes?/, "zip"],
  [/census tracts?|tracts?/, "tract"],
  [/neighbou?rhoods?|nabes|hoods/, "nta"],
];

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
    "correlated link linked relationship related relate between against along together alongside same filter filtered " +
    "keep only just add stack stacked layer layered also plus please i want to see like would can could you " +
    "but while yet whereas few little low lower fewer problem problems issue issues rates per where when who " +
    "about how much versus x each across throughout among within side over time both either"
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

const JOINS = new Set(["and", "then", "plus", "also", "with", "or", "vs", "versus"]);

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
  return out.sort((a, b) => a.at.from - b.at.from);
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
    if (i === 0 || st?.keep !== "show") return;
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

/** The words a chain is read from, each kind taken out in turn; undefined when any is doubled or unknown. */
function partsOf(t: string) {
  const s = { v: t };
  // "The 10 ZIP codes with the most shootings": a count before the level.
  const lead = take(s, /(?:the |top )?\d{1,3}(?= (?:zip|postal|neighbou?rhood|nabe|hood|census|tract))/)[0];
  const leadN = lead ? Number(/\d+/.exec(t.slice(lead.from, lead.to))?.[0]) : undefined;
  const grains = new Set(GRAINS.flatMap(([re, g]) => take(s, re).map(() => g)));
  // "Areas", "places", "parts of the city": a level of areas, the finest the measures share.
  const areas =
    take(s, /areas?|places|parts of (?:the )?(?:city|town|nyc)|communities|districts|sections of (?:the )?city/)
      .length > 0;
  const boros = new Set(BOROUGHS.flatMap(([re, id]) => take(s, re).map(() => id)));
  const ms = measuresIn(s);
  const rules: Rule[] = RULES.flatMap(([re, keep, n]) => take(s, re).map((h) => ({ ...h, keep, value: n?.(h.m) })));
  const norms = NORMS.flatMap(([re, n]) => take(s, re).map((h) => ({ ...h, n })));
  const unknown = s.v.split(" ").some((w) => w !== "" && !KNOWN.has(w));
  if (unknown || ms.length === 0 || ms.length > MAX_STEPS || grains.size > 1 || boros.size > 1) return undefined;
  return { leadN, grain: [...grains][0], boro: [...boros][0], areas, ms, rules, norms };
}

/**
 * A chain from a search's words, or undefined when the words ask for something else. `single` takes
 * one measure over a level too, for a search no other rule read.
 */
export function readChain(text: string, single = false): ChainRead | undefined {
  const t = norm(text);
  const p = partsOf(t);
  if (!p) return undefined;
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

/**
 * Whether words read like a stacked search even where some are not ones a chain carries ("ZIP codes
 * with lots of bars and asthma"): a level and a measure, or two measures. Such a search goes to Ask,
 * never to a note that it couldn't be read.
 */
export function looksChained(text: string): boolean {
  const s = { v: norm(text) };
  const grains = GRAINS.some(([re]) => take(s, re).length > 0);
  const n = measuresIn(s).length;
  return n >= 2 || (grains && n >= 1);
}
