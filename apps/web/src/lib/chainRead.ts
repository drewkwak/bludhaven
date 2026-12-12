// Typed searches asking for a chain (C14, ADR 0041): reads English (Spanish via phrasebook). Pure.
import type { Chain, ChainGrain, ChainNorm, ChainStep, Keep, MeasureRef } from "@bludhaven/schema";
import { MAX_STEPS } from "@bludhaven/schema";
import { nearest, slip } from "./plan/words";
import { stripDiacritics } from "./text";

const INCOME: MeasureRef = { dataset: "acs", cat: "median_household_income" };
const RENT: MeasureRef = { dataset: "rent" };
const CRIME: MeasureRef = { dataset: "nypd" };
const HEAT: MeasureRef = { dataset: "311x", cat: "heat-hot-water" };
const VALUES = new Set(["acs", "rent"]);
const RULED: [RegExp, MeasureRef, Keep][] = [
  [/(?:low|lower|lowest|poor|poorer|poorest)[- ]income|poor(?:er|est)?|working[- ]class|low[- ]wage/, INCOME, "below"],
  [/(?:high|higher|highest)[- ]income|wealthy|wealthier|wealthiest|rich|richer|richest|affluent|well[- ]off|well[- ]to[- ]do/, INCOME, "above"],
  [/(?:high|higher|highest)[- ]rents?|expensive|pricey|pricier/, RENT, "above"],
  [/(?:low|lower|lowest|cheap|cheaper)[- ]rents?|cheap|cheaper|cheapest|inexpensive/, RENT, "below"],
  [/(?:the )?(?:least|less) safe|unsafe|(?:the )?(?:most |more )?dangerous|high[- ]crime|crime[- ]ridden|sketch(?:y|ier|iest)/, CRIME, "above"],
  [/(?:the )?(?:safest|safer)|(?:the )?most safe|safe|low[- ]crime/, CRIME, "below"],
  [/(?:it s |is it |it is |its )?(?:cold|freezing)(?: inside| indoors| at home| in (?:the |their )?(?:apartments?|homes?|buildings?))|(?:cold|freezing|unheated) (?:apartments?|homes?|buildings?)|(?:people |tenants |residents )?(?:are |getting |get )?freezing/, HEAT, "above"],
];
const M_RAW: [RegExp, string, string?][] = [
  [/(?:311 )?(?:complaints?|calls?|reports?) (?:about|for|over|of) noise(?: at night)?/, "noise311"],
  [/(?:median )?(?:household )?incomes?|earnings/, "acs", "median_household_income"],
  [/(?:median )?(?:gross )?rents?(?: prices?| costs?| levels?)?|housing costs?/, "rent"],
  [/(?:night ?time |late ?night |overnight )noise(?: complaints?)?|noise(?: complaints?)? (?:at night|after dark|overnight)/, "noise311", "night"],
  [/(?:daytime |day ?time )noise(?: complaints?)?|noise(?: complaints?)? (?:during the day|by day)/, "noise311", "day"],
  [/(?:311 )?noise(?: complaints?| reports?| calls?)?|noisy/, "noise311"],
  [/liquor stores?/, "liquor", "liquor-store"],
  [/(?:liquor|alcohol) licen[cs]es?/, "liquor"],
  [/bars?(?: and restaurants?)?(?: licen[cs]es?| liquor licen[cs]es?)?|bar licen[cs]es?|nightlife/, "liquor", "food-and-beverage-business"],
  [/(?:cannabis|weed|marijuana) (?:dispensar(?:y|ies)|shops?|stores?)|dispensar(?:y|ies)|cannabis(?: licen[cs]es?)?/, "cannabis"],
  [/failed rat inspections?|rat activity/, "rodents", "failed-for-rat-activity"],
  [/(?:rat|rodent) (?:inspections?|complaints?|sightings?|reports?|problems?|issues?|infestations?)|rats|rodents/, "rodents"],
  [/(?:hpd|housing) complaints?|tenant complaints?/, "hpdcomplaints"],
  [/(?:hpd |housing |housing code |code )?violations/, "hpd"],
  [/(?:dob|building) violations/, "dobviol"],
  [/(?:311 )?(?:no heat|heat(?: and hot water)?|hot water)(?: complaints?)?/, "311x", "heat-hot-water"],
  [/(?:311 )?illegal parking(?: complaints?)?/, "311x", "illegal-parking"],
  [/(?:311 )?blocked driveways?(?: complaints?)?/, "311x", "blocked-driveway"],
  [/(?:311 )?(?:street conditions?|potholes?|bad streets?)(?: complaints?)?/, "311x", "street-condition"],
  [/(?:311 )?abandoned (?:vehicles?|cars?)(?: complaints?)?/, "311x", "abandoned-vehicle"],
  [/(?:311 )?plumbing(?: complaints?)?/, "311x", "plumbing"],
  [/elevator(?: complaints?| outages?| problems?)?/, "dobcomplaints", "elevator-defective-inoperative"],
  [/illegal (?:conversions?|apartments?|units?)/, "dobcomplaints", "illegal-conversion"],
  [/after ?hours (?:construction|work)(?: complaints?)?/, "dobcomplaints", "after-hours-work-illegal"],
  [/(?:dob|building|construction) complaints?/, "dobcomplaints"],
  [/(?:restaurants? (?:with )?(?:an? )?)?(?:c|bad|low|failing|poor) grades?|c graded restaurants?|restaurants? graded c/, "grades", "c"],
  [/(?:graded )?restaurants?(?: grades?| inspections?)?/, "grades"],
  [/311(?: complaints?| calls?| requests?| reports?)?/, "311x"],
  [/(?:felony )?assaults?/, "crimetypes", "felony-assault"],
  [/robber(?:y|ies)|muggings?/, "crimetypes", "robbery"],
  [/burglar(?:y|ies)|break ?ins?/, "crimetypes", "burglary"],
  [/car thefts?|stolen cars?|auto thefts?|vehicle thefts?/, "crimetypes", "car-theft"],
  [/murders?|homicides?/, "crimetypes", "murder"],
  [/felon(?:y|ies)(?: complaints?)?/, "nypd", "felony"],
  [/crimes?|crime complaints?|(?:nypd|police) complaints?/, "nypd"],
  [/shootings?/, "shootings"], [/arrests?/, "arrests"],
  [/pedestrians? (?:injur(?:ies|ed)|hurt)|pedestrian injur(?:y|ies)/, "collisions", "pedestrians_injured"],
  [/cyclists? (?:injur(?:ies|ed)|hurt)/, "collisions", "cyclists_injured"],
  [/traffic deaths?|crash deaths?/, "collisions", "killed"],
  [/(?:car |traffic )?(?:crashes|collisions)/, "collisions"],
  [/evictions?|(?:tenants |people |families )?(?:get |getting |got |are |being )?evicted/, "evictions"],
  [/bed ?bugs?(?: reports?)?/, "bedbugs", "infested_units"],
  [/(?:street )?trees/, "trees"],
  [/(?:vacant|empty) (?:storefronts?|stores?)/, "storefronts", "vacant"],
  [/storefronts?/, "storefronts"],
  [/citi ?bike(?: trips?| rides?)?|bike share(?: trips?)?/, "citibike"],
  [/(?:ambulance|ems)(?: calls?| runs?| dispatch(?:es)?| incidents?| responses?)?|medical emergenc(?:y|ies)(?: calls?)?/, "ems"],
  [/(?:building |structural )?fires/, "fdny", "structural-fires"],
  [/(?:fdny|fire department|fire)(?: calls?| incidents?| dispatch(?:es)?| runs?| responses?)|fdny/, "fdny"],
  [/(?:day ?cares?|child ?care)(?: centers?| programs?)?/, "childcare"],
  [/(?:construction|building) permits?|dob permits?|permits/, "dob"],
  [/affordable (?:housing|homes|units|apartments)/, "affordable"],
  [/(?:home |property )?sales/, "sales"],
  [/housing court(?: cases?)?|(?:hpd )?litigations?/, "litigations"],
];
const MEASURES: [RegExp, MeasureRef][] = M_RAW.map(([re, dataset, cat]) => [re, cat ? { dataset, cat } : { dataset }]);
const GRAINS: [RegExp, ChainGrain][] = [[/zip ?codes?|zips?|zipcodes?|postal codes?/, "zip"], [/census tracts?|tracts?/, "tract"], [/neighbou?rhoods?|nabes|hoods/, "nta"]];
const AREAS = /areas?|places|parts of (?:the )?(?:city|town|nyc)|communities|districts|sections of (?:the )?city/;
const BOROUGHS: [RegExp, string][] = [[/(?:the )?bronx|(?:the )?bx/, "36005"], [/brooklyn|bklyn|bk/, "36047"], [/manhattan/, "36061"], [/queens/, "36081"], [/staten island/, "36085"]];
const NUM = String.raw`(\d{1,6}(?:\.\d+)?)`;
const firstNum = (m: RegExpExecArray) => Number(m.slice(1).find((x) => x !== undefined));
const RULES: [RegExp, Keep, ((m: RegExpExecArray) => number)?][] = [
  [/both (?:run |are |rank |come in |score |go |running |being )?(?:very )?(?:high|higher|heavy)|(?:are|run) both high/, "above"],
  [/both (?:run |are |rank |come in |score |go |running |being )?(?:very )?(?:low|lower|light)|(?:are|run) both low/, "below"],
  [/not (?:many|much|a lot of|lots of|high|very high|very many)|hardly any|barely any|very few/, "below"],
  [/(?:is|are) (?:the )?(?:highest|worst)|(?:highest|worst|most)(?= $| and | but | in | on )/, "above"],
  [/(?:is|are) (?:the )?lowest|lowest(?= $| and | but | in | on )/, "below"],
  [new RegExp(String.raw`top ${NUM}|${NUM} (?:most|highest|worst)`), "top", firstNum],
  [new RegExp(String.raw`bottom ${NUM}|${NUM} (?:fewest|lowest|least)`), "bottom", firstNum],
  [new RegExp(String.raw`${NUM} ?\+|${NUM} or more|${NUM} and (?:up|over|above)|at least ${NUM}`), "ge", firstNum],
  [new RegExp(String.raw`(?:more|greater) than ${NUM}|over ${NUM}|above ${NUM}`), "ge", (m) => firstNum(m) + 1],
  [new RegExp(String.raw`${NUM} or (?:fewer|less)|at most ${NUM}|no more than ${NUM}`), "le", firstNum],
  [new RegExp(String.raw`(?:fewer|less) than ${NUM}|under ${NUM}|below ${NUM}`), "le", (m) => Math.max(0, firstNum(m) - 1)],
  [/(?:both (?:run |are |rank |remain |come in |score |go |being |running )?)?(?:above|over|higher than|more than|worse than|exceeds?|exceeding|exceeded|surpass(?:es|ing)?|outpac(?:e|es|ing)|tops?|beats?) (?:the )?(?:(?:city ?(?:wide )?|citywide |nyc |new york |city s )?(?:average|avg|typical|median|norm|rate)s?(?: rates?)?|(?:city ?wide|citywide|city|nyc|new york)(?: s)?)|above[ -](?:average|median)|higher[ -]than[ -]average|elevated|disproportionately high/, "above"],
  [/(?:both (?:run |are |rank |remain |come in |score |go |being |running )?)?(?:below|under|lower than|less than|fewer than|better than|beneath|trails?|trailing) (?:the )?(?:(?:city ?(?:wide )?|citywide |nyc |new york |city s )?(?:average|avg|typical|median|norm|rate)s?(?: rates?)?|(?:city ?wide|citywide|city|nyc|new york)(?: s)?)|below[ -](?:average|median)|lower[ -]than[ -]average|disproportionately low/, "below"],
  [/(?:is|are|runs?|stays?) (?:above|over|higher)/, "above"],
  [/(?:is|are|runs?|stays?) (?:below|under|lower)/, "below"],
  [/without(?: any)?|no|zero|none/, "none"],
  [/(?<!(?:is|are) there )any(?! (?:relation|relationship|link|connection|correlation|pattern|overlap))|at least (?:one|a|an)|some/, "any"],
  [/(?:very |really )?(?:high|heavy|lots of|a lot of|plenty of|tons of|many|so many|is high|are high)/, "above"],
  [/(?:is|are|gets?|got) (?:really |very |so )?(?:bad|worse|terrible|awful|a problem|rampant)/, "above"],
  [/(?:really |very )?(?:bad|serious|severe|major|big)/, "above"],
  [/(?:very |really )?(?:low|few|very few|little|light|is low|are low|are few|is rare|are rare|rare)/, "below"],
];
const NORMS: [RegExp, Exclude<ChainNorm, "d">][] = [
  [/per (?:person|people|resident|residents|capita|head|1 ?000 (?:people|residents)|10 ?000(?: (?:people|residents))?)|by population|population adjusted|(?:relative|compared) to (?:the )?population|adjusted for population|for (?:their|its|the) population/, "res"],
  [/per (?:home|homes|apartment|apartments|unit|units|household|households|1 ?000 homes)/, "homes"],
  [/per (?:square (?:mile|kilometer|km)|sq ?(?:mi|km)|km2|acre)|density/, "km2"],
  [/in total|total|raw count|overall count/, "raw"],
];
const KNOWN = new Set(
  "a an the and or with that have has having had also plus then than which what where whats show me list find map see give get compare comparing vs versus are is were be do does there their them those these of in for by on to at all every each city nyc new york citywide wide across most many more lots lot high highest higher heavy fewest fewer least lowest lower less worst best large big number numbers count counts rate rates level levels ranked rank ranking order ordered sorted sort how complaints complaint reports report calls call licenses license any some both too as well correlation correlate correlated link linked relationship related relate between overlap overlaps overlapping intersect coincide line up lines go together match matches against along together alongside same filter filtered keep only just add stack stacked layer layered also plus please i want to see like would can could you but while yet whereas few little low lower fewer problem problems issue issues rates per where when who about how much versus x each across throughout among within side over time both either hpd dob nypd fdny".split(" "),
);
const RISKY = /^(?:ris\w*|rose|lost|go(?:es|ing)|climb\w*|spik\w*|jump\w*|los(?:e|es|ing)|gain\w*|increas\w*|decreas\w*|grew|grow\w*|fell|fall\w*|drop\w*|declin\w*|chang\w*|went|gone|since|before|after|during|years?|months?|weeks?|days?|today|yesterday|last|past|recent\w*|trend\w*|wait\w*|long|longer|longest|fast\w*|slow\w*|quick\w*|time|times|respon\w*|takes?|took|how|not|never|dont|doesnt|isnt|arent|wasnt|without|near|nearby|street|avenue|ave|st|blvd|road|my|our|this|here|why|cause\w*|because|predict\w*|\d\S*)$/;
const CHANGE = /(?:has |have |is |are )?(?:went|go(?:es|ing)?|gone) (?:up|down)|(?:rose|risen|rising|rises|rise|increas\w*|decreas\w*|declin\w*|dropp\w*|fell|falling|grew|growing|climb\w*|spik\w*|jump\w*)(?: (?:up|sharply|a lot|fast|quickly))?/;
const UNHELD = /rent[- ]?(?:stabiliz|regulat)\w*(?: apartments?| units?| homes?| housing)?|(?:stabiliz|regulat)\w*(?: apartments?| units?| homes?| housing)?|asthma|(?:bad |dirty |poor |clean )?air(?: quality| pollution)?|pollution|trucks?(?: traffic)?|garbage|trash|litter|graffiti|schools?|rent burden(?:ed)?|homeless(?:ness)?|shelters?|obesity|diabetes|overdoses?|poverty|unemployment|jobs|(?:near (?:the |a )?)?subway(?: ridership| stations?)?|parks?|heat vulnerability|restaurant violations?/;
const superlative = (before: string): "above" | "below" | undefined =>
  / (?:the )?(?:most|more|highest|higher|worst|worse|biggest|bigger)$/.test(before) ? "above"
  : / (?:the )?(?:fewest|least|fewer|less|lowest|lower|smallest)$/.test(before) ? "below" : undefined;
const CITY_CMP = / (more|higher|greater|fewer|less|lower) ((?:\S+ ){1,4}?)than (?:the )?(?:rest of the )?(?:(?:city ?wide|citywide|city|nyc|new york)(?: s)?(?: (?:average|avg|rate|median|norm|typical)s?)?|(?:average|avg|typical|normal|usual|norm)s?)(?= )/g;
const cityCmp = (_: string, w: string, m: string) => ` ${m}${/more|higher|greater/.test(w) ? "above" : "below"} average`;

// ---- typo mending ---------------------------------------------------------------------------
let vocab: Set<string> | undefined;
let whole: RegExp[] = [];
const seen = new Map<string, boolean>();
const SPELLED = "neighborhood neighborhoods neighbourhoods zip zips codes code tracts tract census areas places boroughs brooklyn bronx queens manhattan staten island complaints complaint violations evictions eviction income rent rents trees crashes collisions shootings robberies burglaries assaults felony restaurants grades licenses inspections sightings noise heat bars rats crime calls fires conversions wealthy rich poor".split(" ");
const BORO_NAMES = ["brooklyn", "manhattan", "queens", "staten", "island", "bronx"];

function mendWords(): Set<string> {
  if (vocab) return vocab;
  const sources = [
    ...MEASURES.map(([re]) => re.source), ...RULED.map(([re]) => re.source), ...RULES.map(([re]) => re.source),
    ...NORMS.map(([re]) => re.source), ...GRAINS.map(([re]) => re.source), ...BOROUGHS.map(([re]) => re.source),
    AREAS.source, RISKY.source, UNHELD.source,
  ];
  vocab = new Set([...KNOWN, ...SPELLED, ...sources.flatMap((s) => s.toLowerCase().match(/[a-z]{3,}/g) ?? [])]);
  whole = sources.map((src) => new RegExp(`^(?:${src})$`));
  return vocab;
}

function known(w: string): boolean {
  if (w === "" || /\d/.test(w) || mendWords().has(w)) return true;
  let k = seen.get(w);
  if (k === undefined) { k = whole.some((re) => re.test(w)); seen.set(w, k); }
  return k;
}

function fixWord(w: string): string {
  if (known(w)) return w;
  const near = nearest(w, mendWords());
  if (near !== undefined && slip(w, near)) return near;
  const swaps = new Set(Array.from({ length: Math.max(0, w.length - 1) }, (_, i) => i).flatMap((i) => {
    const x = w.slice(0, i) + (w[i + 1] ?? "") + (w[i] ?? "") + w.slice(i + 2);
    return x !== w && mendWords().has(x) ? [x] : [];
  }));
  if (swaps.size === 1) return [...swaps][0] ?? w;
  const one = (a: string) => a.length === w.length && Array.from(a).filter((c, i) => c !== w[i]).length === 1;
  return (w.length >= 6 ? BORO_NAMES.find(one) : undefined) ?? w;
}

function mend(t: string): string {
  const ws = t.trim().split(" ");
  for (let i = 0; i + 1 < ws.length; i++) {
    const a = ws[i] ?? "", b = ws[i + 1] ?? "";
    if ((known(a) && known(b)) || /\d/.test(a + b)) continue;
    for (const [x, y] of [[a.slice(0, -1), a.slice(-1) + b], [a + b.slice(0, 1), b.slice(1)]] as [string, string][])
      if (x && y && known(x) && known(y)) { [ws[i], ws[i + 1]] = [x, y]; break; }
  }
  return ` ${ws.map(fixWord).join(" ")} `;
}

// ---- rule ownership & sharing ---------------------------------------------------------------
interface Hit { from: number; to: number }
interface Found { measure: MeasureRef; at: Hit; keep?: Keep }
interface Rule extends Hit { keep: Keep; value?: number }
const JOINS = new Set(["and", "then", "plus", "also", "with", "or", "vs", "versus", "but", "while", "whereas", "yet"]);
const AVG_SIDE = /^(?:above|below) average$/;
const sameRef = (a: MeasureRef, b: MeasureRef) => a.dataset === b.dataset && a.cat === b.cat;

const postfixed = (m: Found | undefined, text: string, rules: readonly Hit[]) =>
  !!m && rules.some((o) => o.from >= m.at.to && !text.slice(m.at.to, o.from).trim() && AVG_SIDE.test(text.slice(o.from, o.to)));

function owner(at: Hit, ms: readonly Found[], text: string, rules: readonly Hit[] = []): number {
  const next = ms.findIndex((x) => x.at.from >= at.to);
  const prev = next < 0 ? ms.length - 1 : next - 1;
  const upto = ms[next]?.at.from ?? 0;
  const between =
    rules.some((o) => o !== at && o.from >= at.to && o.to <= upto) ||
    superlative(` ${text.slice(at.to, upto).trim()}`) !== undefined ||
    postfixed(ms[next], text, rules);
  if (next >= 0 && !between) {
    const gap = text.slice(at.to, ms[next]?.at.from).trim();
    const ws = gap ? gap.split(" ") : [];
    const said = /^(?:is|are|gets?|got|runs?|stays?) /.test(text.slice(at.from, at.to));
    if (prev < 0 || (ws.length <= 2 && !ws.some((w) => JOINS.has(w)) && !said)) return next;
  }
  return Math.max(prev, 0);
}

const norm = (s: string) =>
  mend(
    ` ${stripDiacritics(s.toLowerCase())
      .replace(/(\d),(\d{3})/g, "$1$2")
      .replace(/(\d)\s*\+/g, "$1+")
      .replace(/ \+ /g, " and ")
      .replace(/[^a-z0-9+. ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()} `
      .replace(/ (above|below|under|over) median (household )?(incomes?|rents?)(?= )/g, " $2$3 $1 median")
      .replace(CITY_CMP, cityCmp),
  );

function take(s: { v: string }, re: RegExp): (Hit & { m: RegExpExecArray })[] {
  const out: (Hit & { m: RegExpExecArray })[] = [];
  const g = new RegExp(` (?:${re.source})(?= )`, "g");
  let m: RegExpExecArray | null;
  while ((m = g.exec(s.v))) {
    const from = m.index + 1, to = m.index + m[0].length;
    out.push({ from, to, m });
    s.v = s.v.slice(0, from) + " ".repeat(to - from) + s.v.slice(to);
    g.lastIndex = to;
  }
  return out;
}

function measuresIn(s: { v: string }): Found[] {
  const out: Found[] = [
    ...RULED.flatMap(([re, measure, keep]) => take(s, re).map((at) => ({ measure, at, keep }))),
    ...MEASURES.flatMap(([re, measure]) => take(s, re).map((at) => ({ measure, at }))),
  ];
  return out.flatMap((f) => {
    if (f.keep !== undefined && out.some((x) => x.keep === undefined && sameRef(x.measure, f.measure))) return [];
    const ruled = f.keep === undefined ? out.find((x) => x.keep !== undefined && sameRef(x.measure, f.measure)) : undefined;
    return [ruled ? { ...f, keep: ruled.keep } : f];
  }).sort((a, b) => a.at.from - b.at.from);
}

export interface ChainRead {
  chain: Chain;
  addOnly: boolean;
  scopeLeft?: boolean;
  gone?: MeasureRef[];
  left?: string[];
}

export type ReadMode = "strict" | "loose" | "partial";

function withRules(steps: ChainStep[], rules: readonly Rule[], ms: readonly Found[], t: string): boolean {
  for (const r of rules) {
    const i = owner(r, ms, t, rules), st = steps[i];
    if (!st || (r.keep === "none" && i !== ms.findIndex((x) => x.at.from >= r.to))) continue;
    if (r.value !== undefined && !Number.isFinite(r.value)) return false;
    steps[i] = { ...st, keep: r.keep, ...(r.value === undefined ? {} : { value: r.value }) };
  }
  return true;
}

function shared(steps: ChainStep[], p: { rules: readonly Rule[]; ms: readonly Found[] }, t: string) {
  for (const r of p.rules) {
    const slice = t.slice(r.from, r.to);
    if (slice.startsWith("both ") || / both (?:high|low) /.test(` ${slice} `))
      steps.forEach((st, j) => { if (st.keep === "show") steps[j] = { ...st, keep: r.keep }; });
    if (r.keep === "above" || r.keep === "below") {
      const i = p.ms.findIndex((x) => x.at.from >= r.to);
      if (i >= 0 && owner(r, p.ms, t, p.rules) === i) {
        for (let k = i + 1; k < p.ms.length; k++) {
          const st = steps[k], gap = t.slice(p.ms[k - 1]?.at.to ?? 0, p.ms[k]?.at.from ?? 0).trim();
          if (st?.keep !== "show" || !/^(?:and(?: in| of| for)?)?$/.test(gap)) break;
          steps[k] = { ...st, keep: r.keep };
        }
      }
    }
    if (/^(?:is |are )?(?:very |really )?(?:high|low|heavy|light)$/.test(slice)) {
      const j = p.ms.findLastIndex((x) => x.at.to <= r.from);
      const a = p.ms[j - 1], b = p.ms[j], sa = steps[j - 1];
      if (a && b && sa?.keep === "show" && /^(?:are|is)?$/.test(t.slice(b.at.to, r.from).trim()) && t.slice(a.at.to, b.at.from).trim() === "and")
        steps[j - 1] = { ...sa, keep: r.keep };
    }
  }
}

const WORST = / (?:the )?(?:worst|hardest hit|most affected) (?:zip|postal|neighbou?rhoods?|areas|places|parts|census|tracts?)/;
const AFTER_THEN = / (?:with|have|having|has|had|that have|then|then add|add|also add|plus|then keep(?: only)?(?: those| the ones)?(?: with)?) (?:any |some )?$/;
const talksOfLinkOrChange = (t: string) =>
  / (?:relat|link|correlat|connect|overlap|go together|coincid)/.test(t) || t.split(" ").some((w) => RISKY.test(w));

function finish(steps: ChainStep[], ms: readonly Found[], t: string, leadN: number | undefined) {
  if (steps[0]?.keep === "show" && WORST.test(t)) steps[0] = { ...steps[0], keep: "above" };
  if (leadN !== undefined && steps[0]?.keep === "show")
    steps[0] = { ...steps[0], keep: / (?:fewest|least|lowest|bottom) /.test(t) ? "bottom" : "top", value: leadN };
  ms.forEach((f, i) => {
    const st = steps[i];
    if (i > 0 && st?.keep === "show" && !VALUES.has(f.measure.dataset) && AFTER_THEN.test(t.slice(0, f.at.from)))
      steps[i] = { ...st, keep: "any" };
  });
  if (steps.length > 1) {
    ms.forEach((f, i) => {
      const st = steps[i];
      if (st?.keep !== "show" || VALUES.has(f.measure.dataset)) return;
      const before = t.slice(0, f.at.from).trimEnd();
      const prev = ms[i - 1], joined = prev !== undefined && t.slice(prev.at.to, f.at.from).trim() === "and";
      if (superlative(before) ?? (joined ? superlative(t.slice(0, prev.at.from).trimEnd()) : undefined)) return;
      const asked =
        / where (?:(?:is|are)(?: there)?(?: the| a| lots of| many)?|there (?:is|are)(?: lots of| many)?)$/.test(before) ||
        (before.endsWith(" where") && /^(?:it s|is it|it is|its) /.test(t.slice(f.at.from)));
      if ((asked || t.startsWith(" where ")) && !talksOfLinkOrChange(t)) steps[i] = { ...st, keep: "any" };
    });
  }
  for (const st of steps) if ((st.keep === "ge" || st.keep === "le") && st.norm === "d") st.norm = "raw";
  if (steps.length > 1) {
    ms.forEach((f, i) => {
      const st = steps[i];
      if (st?.keep !== "show") return;
      const keep = superlative(t.slice(0, f.at.from).trimEnd());
      if (!keep) return;
      steps[i] = { ...st, keep };
      const next = ms[i + 1], nst = steps[i + 1];
      if (next && nst?.keep === "show" && t.slice(f.at.to, next.at.from).trim() === "and") steps[i + 1] = { ...nst, keep };
    });
  }
}

function isChain(steps: readonly ChainStep[], p: { grain?: ChainGrain; boro?: string; areas: boolean; ms: readonly Found[] }, adding: boolean, single: boolean): boolean {
  if (!p.grain && !adding && (p.areas || steps.length > 1)) return true;
  if (!p.grain && single && steps.length === 1 && steps[0]?.norm !== "d") return true;
  if (!p.grain) return p.boro === undefined && (adding || steps.some((st) => st.keep !== "show"));
  return single || steps.length > 1 || steps.some((st, i) => st.keep !== "show" && st.keep !== "top" && st.keep !== "bottom" && p.ms[i]?.keep !== st.keep);
}

const passes = (unknown: readonly string[], unheld: number, mode: ReadMode) =>
  mode === "partial" || (unheld === 0 && (mode === "strict" ? unknown.length === 0 : unknown.length <= 4 && !unknown.some((w) => w.split(" ").some((x) => RISKY.test(x)))));

const EXCLUDE = /(?:excluding|exclude|except(?: for)?|but not(?: in)?|not in|outside(?: of)?|apart from|other than|without|leave out|minus) (?:the )?(?:bronx|brooklyn|manhattan|queens|staten island)|(?:excluding|except(?: for)?|apart from|other than) (?:\S+ ){0,2}\S+(?= $)/;
const SUBAREA = /(?:upper|lower|northern|southern|eastern|western|central|north|south|east|west|midtown|downtown|uptown)(?= (?:the )?(?:manhattan|brooklyn|bronx|queens|staten island) )|(?:community|council|school|police) (?:districts?|boards?)|(?:police )?precincts?/;
const CUT = /(?:remove|delete|take (?:off|out|away)|get rid of)(?: the| those with| the ones with)?/;
const REMOVE = /(?:remove|drop|delete|take (?:off|out|away)|get rid of|clear|hide|no more|lose)/;
const SORT = /(?:sort|sorted|rank|ranked|order|ordered|list|listed)(?: it| them| the list| this)? by/;
const CITY = /citywide|city ?wide|(?:the )?whole city|all (?:five |5 )?boroughs|every borough|all of (?:nyc|new york|the city)/;
const nextAfter = (ms: readonly Found[], h: Hit | undefined) => (h ? ms.find((x) => x.at.from >= h.to)?.measure : undefined);

function edited(steps: readonly ChainStep[], ms: readonly Found[], e: { gone: MeasureRef[]; sortBy?: MeasureRef }) {
  const seenM: MeasureRef[] = [];
  const keep = ms.flatMap((f, i) => {
    const st = steps[i];
    if (!st || e.gone.some((g) => sameRef(g, f.measure)) || seenM.some((x) => sameRef(x, f.measure))) return [];
    seenM.push(f.measure);
    return [{ f, st }];
  });
  if (!keep.length) return undefined;
  const sort = e.sortBy ? Math.max(0, keep.findIndex((k) => sameRef(k.f.measure, e.sortBy!))) : 0;
  return { steps: keep.map((k) => k.st), ms: keep.map((k) => k.f), sort };
}

function partsOf(t: string, mode: ReadMode) {
  const s = { v: t };
  const unheld = take(s, UNHELD).map((h) => h.m[0].trim());
  const cuts = take(s, CUT), sorts = take(s, SORT);
  const lead = take(s, /(?:the |top |bottom |the top |the bottom )?\d{1,3}(?= (?:zip|postal|neighbou?rhood|nabe|hood|census|tract))/)[0];
  const leadN = lead ? Number(/\d+/.exec(t.slice(lead.from, lead.to))?.[0]) : undefined;
  const grains = new Set(GRAINS.flatMap(([re, g]) => take(s, re).map(() => g)));
  const areas = take(s, AREAS).length > 0;
  const outs = [EXCLUDE, SUBAREA].flatMap((re) => take(s, re).map((h) => h.m[0].trim()));
  const changes = take(s, CHANGE).map((h) => h.m[0].trim());
  const boroHits = BOROUGHS.flatMap(([re, id]) => take(s, re).map((h) => ({ ...h, id })));
  const boros = new Set(boroHits.map((h) => h.id));
  const ms = measuresIn(s);
  const cutBoro = cuts.some((h) => boroHits.some((b) => b.from >= h.to && t.slice(h.to, b.from).trim() === ""));
  const rules: Rule[] = RULES.flatMap(([re, keep, n]) => take(s, re).map((h) => ({ ...h, keep, value: n?.(h.m) })));
  const norms = NORMS.flatMap(([re, n]) => take(s, re).map((h) => ({ ...h, n })));
  const many = boros.size > 1 ? boroHits.map((h) => t.slice(h.from, h.to).trim()) : [];
  const unknown = [...changes, ...s.v.split(" ").filter((w) => w !== "" && !KNOWN.has(w)), ...outs, ...many];
  if (!passes(unknown, unheld.length, mode) || ms.length === 0 || ms.length > MAX_STEPS || grains.size > 1) return undefined;
  const edits = { gone: cuts.flatMap((h) => { const m = nextAfter(ms, h); return m ? [m] : []; }), sortBy: nextAfter(ms, sorts[0]) };
  return {
    leadN, grain: [...grains][0], boro: cutBoro || boros.size > 1 ? undefined : [...boros][0],
    areas, ms, rules, norms, left: [...unheld, ...unknown], unheld: unheld.length, edits, scopeLeft: outs.length + many.length > 0,
  };
}

export function readChain(text: string, single = false, mode: ReadMode = "strict"): ChainRead | undefined {
  const t = norm(text), p = partsOf(t, mode);
  const enough = p && (mode === "strict" || p.ms.length + (mode === "partial" ? p.unheld : 0) >= 2 || (mode === "partial" && p.scopeLeft && p.ms.length > 0) || (single && mode === "loose" && p.ms.length === 1));
  if (!p || !enough) return undefined;
  const steps: ChainStep[] = p.ms.map((f) => ({ measure: f.measure, norm: "d", keep: f.keep ?? "show" }));
  if (!withRules(steps, p.rules, p.ms, t)) return undefined;
  for (const n of p.norms) { const st = steps[Math.max(p.ms.filter((x) => x.at.to <= n.from).length - 1, 0)]; if (st) st.norm = n.n; }
  shared(steps, p, t);
  finish(steps, p.ms, t, p.leadN);
  const kept = edited(steps, p.ms, p.edits);
  if (!kept) return undefined;
  const adding = / (?:add|and|plus|also|then|with)$/.test(t.slice(0, kept.ms[0]?.at.from ?? 0).trimEnd());
  if (!isChain(kept.steps, { ...p, ms: kept.ms }, adding, single || mode === "partial")) return undefined;
  const chain: Chain = { ...(p.grain ? { grain: p.grain } : {}), scope: p.boro === undefined ? { kind: "city" } : { kind: "borough", id: p.boro }, steps: kept.steps, sort: kept.sort };
  return {
    chain, addOnly: !p.grain && !p.areas && (adding || kept.steps.length === 1),
    ...(mode === "partial" && p.left.length > 0 ? { left: p.left } : {}),
    ...(p.edits.gone.length ? { gone: p.edits.gone } : {}),
    ...(p.scopeLeft ? { scopeLeft: true } : {}),
  };
}

export function looksChained(text: string): boolean {
  const s = { v: norm(text) };
  const grains = GRAINS.some(([re]) => take(s, re).length > 0);
  const n = measuresIn(s).length + take(s, UNHELD).length;
  return n >= 2 || (grains && n >= 1);
}

const EDIT_WORDS = new Set("instead rather switch change show use view see make it them this that the list by to at in into on only just within limit restrict focus zoom level levels please now go back and then also all of every whole entire five out off away rid get no more first highest lowest top it s".split(" "));
const allKnown = (v: string) => v.split(" ").every((w) => w === "" || EDIT_WORDS.has(w) || KNOWN.has(w));
const stepsNamed = (chain: Chain, named: readonly Found[]) =>
  chain.steps.flatMap((st, i) => named.some((f) => f.measure.dataset === st.measure.dataset && (f.measure.cat === undefined || f.measure.cat === st.measure.cat)) ? [i] : []);

function removing(s: { v: string }, chain: Chain): Chain | undefined | null {
  const [cut] = take(s, REMOVE);
  if (!cut) return null;
  if (BOROUGHS.some(([re, id]) => chain.scope.kind === "borough" && chain.scope.id === id && take(s, re).length > 0) && allKnown(s.v) && !measuresIn({ ...s }).length)
    return { ...chain, scope: { kind: "city" } };
  const named = measuresIn(s);
  if (named.some((f) => f.at.from < cut.from || !stepsNamed(chain, [f]).length)) return null;
  const idx = stepsNamed(chain, named);
  if (!idx.length || !allKnown(s.v)) return null;
  const steps = chain.steps.filter((_, i) => !idx.includes(i));
  return steps.length ? { ...chain, steps, sort: Math.min(chain.sort, steps.length - 1) } : undefined;
}

function sorting(s: { v: string }, chain: Chain): Chain | null {
  if (!take(s, SORT).length) return null;
  const [i] = stepsNamed(chain, measuresIn(s));
  return i !== undefined && allKnown(s.v) ? { ...chain, sort: i } : null;
}

function reframing(s: { v: string }, chain: Chain): Chain | null {
  const grains = GRAINS.flatMap(([re, g]) => take(s, re).map(() => g));
  const boros = BOROUGHS.flatMap(([re, id]) => take(s, re).map(() => id));
  const city = take(s, CITY).length > 0;
  if (measuresIn(s).length || (!grains.length && !boros.length && !city) || !allKnown(s.v) || new Set(grains).size > 1 || new Set(boros).size > 1) return null;
  return { ...chain, ...(grains[0] ? { grain: grains[0] } : {}), ...(boros[0] ? { scope: { kind: "borough", id: boros[0] } } : city ? { scope: { kind: "city" } } : {}) };
}

export function editChain(text: string, chain: Chain): Chain | undefined | null {
  const t = norm(text);
  for (const edit of [removing, sorting, reframing]) { const got = edit({ v: t }, chain); if (got !== null) return got; }
  return null;
}

export const measuresNamed = (text: string): number => { const s = { v: norm(text) }; return measuresIn(s).length + take(s, UNHELD).length; };
export const unheldNamed = (text: string): number => take({ v: norm(text) }, UNHELD).length;
export const overAreas = (text: string): boolean => { const s = { v: norm(text) }; return (GRAINS.some(([re]) => take(s, re).length > 0) || take(s, AREAS).length > 0) && measuresIn(s).length + take(s, UNHELD).length >= 2; };
export const scopeLeft = (text: string): boolean => { const s = { v: norm(text) }; return take(s, EXCLUDE).length > 0 || take(s, SUBAREA).length > 0 || new Set(BOROUGHS.flatMap(([re, id]) => take(s, re).map(() => id))).size > 1; };
export const stackAsked = (text: string): boolean => { const s = { v: norm(text) }; return (GRAINS.some(([re]) => take(s, re).length > 0) || take(s, AREAS).length > 0) && looksChained(text); };
