// The reader: marks every word of a search with what it is (a place, a subject, an ask, a time, a
// word that carries nothing), and says which words it could not read.
// A search is read when no word that carries meaning is left unread; only then may it be answered
// as read. Typos of a place or a known word are read as that word when exactly one is near.
import type { KindEntry } from "@bludhaven/schema/businesses";
import type { Places } from "../data";
import { ALIASES, DATASET_WORDS } from "../parse";
import { HELP_WORD, HELP_WORDS } from "../helpAsk";
import { CENSUS_RE } from "../people";
import { KIND_WORDS } from "../kinds";
import { normName, type NameIndex } from "../namedPlaces";
import { nearest, norm, slip, stem, tokens, type Token } from "./words";

// ---- lexicon (formerly plan/lexicon.ts) -----------------------------------------------------

export type SubjectType = "measure" | "kind" | "building" | "people" | "help";
export type AskId = "rank" | "compare" | "trend" | "judge" | "count" | "list" | "about" | "change";

export type Sense =
  | { tag: "subject"; type: SubjectType; id: string; cat?: string }
  | { tag: "ask"; id: AskId }
  | { tag: "time" }
  | { tag: "rel" }
  | { tag: "filler" }
  | { tag: "greet" }
  | { tag: "head" }
  | { tag: "gap"; id: string; what: string; near?: string };

type Line = [RegExp, Sense];
const ask = (id: AskId): Sense => ({ tag: "ask", id });

const GAPS: Line[] = [
  [/ (weather|forecast|temperature|rain(ing)?|snow(ing)?) /, { tag: "gap", id: "weather", what: "weather" }],
  [/ (mayor|governor|senator|council ?(member|man|woman)|elected officials?|congress\w*|politicians?) /, { tag: "gap", id: "officials", what: "elected officials" }],
  [/ (jobs?|hiring|job openings?|careers?|employment) /, { tag: "gap", id: "jobs", what: "job listings" }],
  [/ (airbnbs?|short term rentals?|vrbo) /, { tag: "gap", id: "airbnb", what: "short-term rentals" }],
  [/ (uber|lyft|taxi fares?|cab fares?|ride ?share) /, { tag: "gap", id: "rides", what: "ride prices" }],
  [/ (stocks?|stock price|share price|crypto\w*|bitcoin|nasdaq|dow jones) /, { tag: "gap", id: "markets", what: "markets" }],
  [/ (write|poem|poems|story|stories|essay|joke|jokes|song|lyrics) /, { tag: "gap", id: "writing", what: "writing" }],
  [/ (concerts?|shows?|festivals?|things to do|what to do|events? (this|tonight|today)|this weekend|tonight) /, { tag: "gap", id: "events", what: "events" }],
  [/ (broker fees?|brokers? fees?|no fee) /, { tag: "gap", id: "fees", what: "broker fees", near: "rent in {place}" }],
  [/ (buy|purchase|shopping|mattress\w*|furniture to buy) /, { tag: "gap", id: "shopping", what: "shopping" }],
  [/ (gyms?|fitness|yoga|pilates|crossfit) /, { tag: "gap", id: "gyms", what: "gyms" }],
  [/ ((dog|pet|cat)s? friendly|pets? allowed|allows? (dogs?|pets?|cats?)) /, { tag: "gap", id: "pets", what: "pet policies", near: "rent in {place}" }],
  [/ ((apartments?|units?|rooms?|places|homes?|houses?|studios?|condos?) (for rent|for sale|available)|listings?|open houses?|available apartments?) /, { tag: "gap", id: "listings", what: "apartment listings", near: "rent in {place}" }],
  [/ (school (ratings?|rankings?|scores?|grades?)|test scores?|best schools?|good schools?) /, { tag: "gap", id: "schools", what: "school ratings" }],
  [/ (section 8|housing vouchers?|apply for (housing|section 8|nycha)|housing connect|voucher) /, { tag: "gap", id: "vouchers", what: "applications", near: "free legal help in {place}" }],
  [/ (commute|commutes|how long (to|does it take)|travel time|get to) /, { tag: "gap", id: "commute", what: "travel times", near: "subway near {place}" }],
  [/ (trains?|subways?|lines?)( \w+){0,3} (running|delays?|delayed|suspended|on time|service changes?|status) | (delays?|service changes?|status|suspensions?) (on|of|for) (the )?(\w+ )?(trains?|lines?|subways?) | subway (delays?|status|service) /, { tag: "gap", id: "service", what: "live train service; the MTA's own site has it", near: "subway" }],
  [/ (upstairs|downstairs|next door) (neighbor|neighbour)s? |(neighbor|neighbour)s? /, { tag: "gap", id: "neighbor", what: "one neighbor's noise", near: "noise in {place}" }],
];

const FOOD: Line[] = [
  [/ (restaurants?|restaurnts?|eater(y|ies)|places to eat|food|takeout|take out|dining|eat|eating|diners?|bistros?) /, { tag: "subject", type: "kind", id: "restaurants" }],
  [/ (health (grades?|inspections?|inspectors?|codes?|safety|ratings?|scores?|violations?|department)|food safety|letter grades?|[abc] grades?|grades? [abc]|grades?|graded) /, { tag: "subject", type: "kind", id: "restaurants" }],
  [/ (cafes?|coffee( shops?)?|tea|bakery|bakeries|bagels?|delis?|pizza( places?| shops?)?|pizzerias?|sushi|ramen|tacos?|burgers?|chinese|japanese|korean|thai|indian|mexican|italian|french|caribbean|jamaican|halal|kosher|vegan|vegetarian|brunch|breakfast|dumplings?|bodegas?|juice( bars?)?|ice cream|donuts?|chicken|seafood) /, { tag: "subject", type: "kind", id: "restaurants" }],
];

const ASKS: Line[] = [
  [/ (compare|compared|comparing|vs|versus|or|than|difference between|between) /, ask("compare")],
  [/ (most|least|more|less|highest|lowest|fewest|biggest|largest|smallest|top|bottom|worst|best|cheapest|cheap|priciest|expensive|most expensive|affordable|inexpensive|noisiest|loudest|quietest|safest|cleanest|dirtiest|fastest|slowest|rank\w*|hot ?spots?|leading) /, ask("rank")],
  [/ (going (up|down)|go up|go down|ris(e|es|en|ing)|rose|grew|grow\w*|increas\w*|decreas\w*|climb\w*|jump\w*|soar\w*|fall\w*|fell|drop\w*|declin\w*|trend\w*|over (time|the years)|getting (worse|better|safer)|lately|recently|these days|anymore|still|up or down|chang\w*|since|evolv\w*|transform\w*|shift\w*|new) /, ask("trend")],
  [/ (is it|is|are|was|does|do|should i|would|safe|good|bad|nice|like|worth|livable|ok|okay|good place|place to live|to live|live|living|move|moving|family friendly|for families|families|kids) /, ask("judge")],
  [/ (how many|how much|number of|count|counts|total|amount|median|average|typical|cost|costs|price|prices|pay) /, ask("count")],
  [/ (show( me)?|list|find|where (is|are)|where|which|what are|map|see|view|look up|search|get) /, ask("list")],
  [/ (tell me about|about|overview|everything|all about|info|information|details|profile|summary|stats|statistics|data|facts) /, ask("about")],
];

const TIME: Line[] = [
  [/ ((last|past|previous|prior|recent|next|coming|first) ((\d+|a|one|two|three|few|couple|couple of|several|many) )?(hours?|days?|nights?|weeks?|months?|years?|decades?)|(this|last|past|next) (week|weekend)|(\d+|a|one|two|three|few|couple|couple of|several) (hours?|days?|weeks?|months?|years?) ago|since (19|20)\d{2}|year to date|ytd|so far|recently|lately|these days|nowadays|days?|weeks?|hours?) /, { tag: "time" }],
  [/ ((19|20)\d{2}s?|this year|last year|previous year|this month|last month|per year|a year|yearly|annual\w*|monthly|today|yesterday|now|current\w*|at night|night\w*|overnight|late|evenings?|mornings?|after dark|weekends?|weekdays?|winter|summer|spring|fall|month|months|year|years|decade|decades) /, { tag: "time" }],
];

const RELS: Line[] = [
  [/ (in|near|nearby|around|by|close to|next to|within|inside|outside|across|of|for|on|at|from|to|with|without|per|me|here|there|this|that|my|our) /, { tag: "rel" }],
];

const FILLER: Line[] = [
  [/ (the|a|an|and|any|some|all|every|each|please|pls|plz|whats|what|whos|who|how|why|when|which|i|im|we|you|your|it|its|they|them|their|there|is|are|was|were|be|been|can|could|would|should|will|do|does|did|have|has|had|get|got|give|tell|know|want|wanna|need|looking|look|like|just|really|very|so|also|too|much|many|lot|lots|of|to|for|on|at|in|me|my|our|us|this|that|these|those|than|then|if|or|and|but|not|no|yes|any|anything|something|stuff|things?|area|areas|neighborhood|neighborhoods|neighbourhood|neighbourhoods|hood|place|places|part|parts|city|town|nyc|new york|new york city|ny|people|one|ones|good|great|bad|nice|okay|ok|go|going|around|nearby|near|close|closest|nearest|right|now|currently|exactly|data|number|numbers|kind|type|level|levels|rate|rates|map|north|south|east|west|central|upper|lower|downtown|uptown|use|usage|public|local|big|small|open|free|car|cars|vehicles?) /, { tag: "filler" }],
];

const GREETS: Line[] = [
  [/ (hi|hey|hello|yo|sup|thanks|thank you|thx|ty|test|testing|lol|lmao|ok|okay|cool|nice|hmm+|um+|uh+|what|help) /, { tag: "greet" }],
];

const HEADS: Line[] = [
  [/ (shops?|stores?|spots?|sites?|sightings?|places?|locations?|centers?|centres?|offices?|businesses|venues?|joints?|options?) /, { tag: "head" }],
];

const BUILDING: Line[] = [
  [/ (building|buildings|bldg|apartment|apartments|apt|unit|landlord|landlords|owner|owners|owns|owned|sold|sale|deed|mortgage|sun|sunlight|light|floors?|built|year built|units|stories|elevator|lobby|super|management|manager|rent stabili[sz]ed|stabili[sz]ed|rent controlled|rent regulated|regulated|stabilization) /, { tag: "subject", type: "building", id: "building" }],
];

function measureLines(): Line[] {
  const out: Line[] = [];
  for (const [re, ds, cat] of DATASET_WORDS) {
    out.push([
      new RegExp(
        re.source.replace(/^ \(/, " (").replace(/\) $/, ")(?: (complaints?|reports?|requests?|calls?|cases?|incidents?|data|levels?|rates?|map|inspections?|grades?|scores?))? "),
        "g",
      ),
      { tag: "subject", type: ds === "restaurants" ? "kind" : "measure", id: ds, ...(cat ? { cat } : {}) },
    ]);
  }
  out.push(
    [/ (rents?|rental|rentals|renting|housing costs?|home values?|value|values|prices?|costs?|expensive|cheap\w*|affordab\w*) /, { tag: "subject", type: "measure", id: "rent" }],
    [/ (income|incomes|earn|make|wealth\w*|poor|poverty|rich) /, { tag: "subject", type: "people", id: "income" }],
    [/ (air quality|pollution|asthma|canopy|shade|leafy|greenest|walkab\w*|pedestrian friendly|floods?|flooding|flood zone|sandy|heat vulnerability) /, { tag: "subject", type: "measure", id: "health" }],
    [/ (crime|crimes|criminal|safe|safer|safest|unsafe|safety|dangerous|danger|sketchy|murders?|homicides?|robbery|robberies|burglar\w*|assaults?|theft|thefts|stolen|precincts?) /, { tag: "subject", type: "measure", id: "nypd" }],
    [/ (hate crimes?|hate incidents?|hate attacks?|hate violence|bias crimes?|bias incidents?|(anti ?)?(asian|jewish|black|hispanic|latino|muslim|arab|white|gay|lgbtq?|trans|transgender|religious) (hate crimes?|attacks?|crimes?|incidents?|violence)|(attacks?|crimes?|incidents?|violence) against (asians?|asian americans|jews|jewish people|black people|muslims|arabs|latinos|hispanics|gay people|lgbtq? people|trans people)) /, { tag: "subject", type: "measure", id: "precincts", cat: "hate" }],
    [/ (antisemit\w*|anti semit\w*|homophob\w*|transphob\w*|islamophob\w*|xenophob\w*) /, { tag: "subject", type: "measure", id: "precincts", cat: "hate" }],
    [/ (noise|noisy|loud|louder|loudest|quiet|quieter|quietest) /, { tag: "subject", type: "measure", id: "311x", cat: "noise" }],
    [/ (bike (lanes?|routes?|paths?)|protected lanes?|lanes?) /, { tag: "subject", type: "measure", id: "bikelanes" }],
    [/ (subway stations?|stations?|stops?|trains?|lines?) /, { tag: "subject", type: "measure", id: "subway" }],
  );
  return out;
}

function helpLines(): Line[] {
  return HELP_WORDS.flatMap((w) => {
    const sense = { tag: "subject", type: "help", id: w.kind } as const;
    const set: Line = [new RegExp(` (?:${w.re.source.replace(/\\b/g, "")}) `, "g"), sense];
    const thing: Line[] = w.thing
      ? [[new RegExp(` (?:${w.thing.source.replace(/\\b/g, "")}) (?:${HELP_WORD.source.replace(/\\b/g, "")}) `, "g"), sense]]
      : [];
    return [set, ...thing];
  });
}

const PEOPLE: Line[] = [
  [new RegExp(` (?:${CENSUS_RE.source.replace(/\\b/g, "")}) `, "g"), { tag: "subject", type: "people", id: "people" }],
];

export interface Word {
  w: string;
  sense?: Sense | { tag: "place"; name: string };
  /** The word this one was read as, when it was a typo. */
  fixed?: string;
}

export interface Plan {
  words: Word[];
  subjects: Extract<Sense, { tag: "subject" }>[];
  asks: AskId[];
  /** The places named, by the name they were read as. */
  places: string[];
  gaps: Extract<Sense, { tag: "gap" }>[];
  /** Words that carry meaning and that the reader couldn't read, as typed. */
  unread: string[];
  /** Words read only because some place names share them ("senior", "fires"): a kind at best, a guess. */
  guessed?: string[];
  /** Words read only as greetings, filler and the like: no place, subject, ask or time. */
  empty: boolean;
  /** The search with its typos read as the words they were near, when there were any. */
  fixed?: string;
}

export interface ReadContext {
  places?: Places;
  /** Landmarks, parks and named buildings (lib/namedPlaces). */
  names?: NameIndex;
  /** The licensed business kinds (businesses index). */
  kinds?: readonly KindEntry[];
}

/** Words of a business kind's label too general to name it alone ("retail", "dealer"). */
const GENERAL = new Set((
  "street avenue place square dealer retail business license service general vendor store shop other industry " +
  "contractor company individual provider misc products home agency and the for with electronic electronics new " +
  "permit temporary center centre station complaint complaints law internet lot sales services"
).split(" "));

/** A phrase as a pattern that takes each word's plural. */
const phrase = (words: string[]) => new RegExp(` (?:${words.map((w) => `${w}(?:e?s)?`).join(" ")}) `, "g");

const placeKinds: Line = [
  / (parks?|playgrounds?|gardens?|beach(es)?|pools?|schools?|librar(y|ies)|museums?|hospitals?|church(es)?|mosques?|synagogues?|temples?|cemeter(y|ies)|bridges?|piers?|plazas?|firehouses?|fire stations?|police stations?|post offices?|courthouses?|stadiums?|theaters?|theatres?|colleges?|universit(y|ies)|landmarks?|monuments?|statues?|houses|projects|developments?|ferr(y|ies)|ferry terminals?|bus stops?|bus terminals?|airports?|hotels?|motels?|drug ?stores?|pharmac(y|ies)) /,
  { tag: "subject", type: "kind", id: "places" },
];

let lexicon: Line[] | undefined;
const kindLines = new WeakMap<readonly KindEntry[], Line[]>();

function linesOf(kinds: readonly KindEntry[] | undefined): Line[] {
  lexicon ??= [...GAPS, ...PEOPLE, ...helpLines(), ...FOOD, ...measureLines(), placeKinds, ...BUILDING];
  if (!kinds) return lexicon;
  const at = lexicon.indexOf(placeKinds);
  let biz = kindLines.get(kinds);
  if (!biz) {
    biz = [];
    for (const [key, label] of kinds) {
      const sense: Sense = { tag: "subject", type: "kind", id: `biz:${key}` };
      const ws = norm(label).split(" ").filter(Boolean);
      // The whole label ("car wash"), then each of its distinctive words ("pawnbroker").
      biz.push([phrase(ws.map(stem)), sense]);
      const own = ws.filter((w) => !GENERAL.has(w) || w === "station" || w === "center");
      if (own.length > 1 && own.length < ws.length) biz.push([phrase(own.map(stem)), sense]);
      for (const w of ws)
        if (w.length > 3 && !GENERAL.has(w) && !GENERAL.has(stem(w))) biz.push([phrase([stem(w)]), sense]);
      for (const [re, everyday] of KIND_WORDS)
        if (re.test(label.toLowerCase())) for (const e of everyday) biz.push([phrase(norm(e).split(" ")), sense]);
    }
    kindLines.set(kinds, biz);
  }
  // After the measures, so "complaints" is 311's and not a license category's word.
  return [...lexicon.slice(0, at), ...biz, ...lexicon.slice(at)];
}

const TAIL: Line[] = [...ASKS, ...TIME, ...HEADS, ...RELS, ...GREETS, ...FILLER];

/** The place names a search can use: boroughs, every part of a neighborhood's name, and nicknames. */
function gazetteer(places: Places | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const [a, b] of Object.entries(ALIASES)) out.set(norm(a), b);
  for (const k of ["nyc", "new york", "new york city", "the city", "citywide", "city wide"])
    out.set(k, "new york city");
  if (!places) return out;
  for (const [name] of Object.values(places.borough)) out.set(norm(name), norm(name));
  for (const [name] of Object.values(places.nta)) {
    const parts = name
      .split(/-(?=[A-Z])/)
      .flatMap((p) => [
        p,
        p.replace(/\s*\([^)]*\)/g, ""),
        p.replace(/\s*\([^)]*\)/g, "").replace(/\s+(North|South|East|West|Central)$/, ""),
      ]);
    for (const p of [name, ...parts]) {
      const k = norm(p);
      if (k.length > 2 && !out.has(k)) out.set(k, k);
    }
  }
  return out;
}
const gazetteers = new WeakMap<object, Map<string, string>>();
const NONE = {};

/** Every word the lexicon spells out, for reading typos. */
let known: Set<string> | undefined;
function knownWords(lines: Line[], gaz: Map<string, string>): Set<string> {
  known ??= new Set(lines.flatMap(([re]) => re.source.match(/[a-z]{5,}/g) ?? []));
  const out = new Set(known);
  for (const k of gaz.keys()) for (const w of k.split(" ")) if (w.length >= 5) out.add(w);
  return out;
}

/** Marks the words a pattern covers, leaving words already marked as they are. */
function mark(
  s: string,
  ts: Token[],
  senses: (Word["sense"] | undefined)[],
  re: RegExp,
  sense: Word["sense"],
  phrasesOnly = false,
) {
  const g = new RegExp(re.source, "g");
  let m: RegExpExecArray | null;
  while ((m = g.exec(s))) {
    // Patterns are padded by spaces; the next match may start on this one's closing space.
    const from = m.index;
    const to = m.index + m[0].length;
    const covered = ts.filter((t) => t.at + 1 >= from && t.end + 1 <= to);
    if (phrasesOnly && covered.length < 2) {
      g.lastIndex = m.index + 1;
      continue;
    }
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i]!;
      if (t.at + 1 >= from && t.end + 1 <= to && !senses[i]) senses[i] = sense;
    }
    g.lastIndex = Math.max(m.index + 1, to - 1);
  }
}

export function readPlan(text: string, ctx: ReadContext): Plan {
  const gaz =
    gazetteers.get(ctx.places ?? NONE) ??
    gazetteers.set(ctx.places ?? NONE, gazetteer(ctx.places)).get(ctx.places ?? NONE)!;
  const lines = linesOf(ctx.kinds);
  let s = norm(text);
  let ts = tokens(s);
  // Typos first: a word no list reads, near exactly one place or known word, is read as that word.
  const vocab = knownWords([...lines, ...TAIL], gaz);
  const fixes: Record<number, string> = {};
  for (const [i, t] of ts.entries()) {
    if (/\d/.test(t.w) || gaz.has(t.w) || vocab.has(t.w) || vocab.has(stem(t.w))) continue;
    if ([...lines, ...TAIL].some(([re]) => new RegExp(re.source).test(` ${t.w} `))) continue;
    if (ctx.names?.has(normName(t.w))) continue;
    const near = nearest(t.w, vocab);
    if (near && slip(t.w, near)) fixes[i] = near;
  }
  const fixed = Object.keys(fixes).length ? ts.map((t, i) => fixes[i] ?? t.w).join(" ") : undefined;
  if (fixed) {
    s = fixed;
    ts = tokens(s);
  }
  const padded = ` ${s} `;
  const senses: (Word["sense"] | undefined)[] = ts.map(() => undefined);
  // Places, longest names first: "east harlem" is not also "harlem".
  for (let n = Math.min(6, ts.length); n >= 1; n--)
    for (let i = 0; i + n <= ts.length; i++) {
      if (senses.slice(i, i + n).some(Boolean)) continue;
      const span = ts
        .slice(i, i + n)
        .map((t) => t.w)
        .join(" ");
      const hood = gaz.get(span);
      // A landmark, park or named building, two words or more, or one long word ("Barclays").
      const named =
        !hood && ctx.names && (n > 1 || span.length >= 6) && ctx.names.has(normName(span)) ? span : undefined;
      const name = hood ?? named;
      if (name) for (let j = i; j < i + n; j++) senses[j] = { tag: "place", name };
    }
  // Phrases before single words: "a good place to live" is a judgement, not "live" music tickets.
  for (const [re, sense] of [...lines, ...TAIL]) mark(padded, ts, senses, re, sense, true);
  for (const [re, sense] of [...lines, ...TAIL]) mark(padded, ts, senses, re, sense);
  const words: Word[] = ts.map((t, i) => ({
    w: t.w,
    ...(senses[i] ? { sense: senses[i] } : {}),
    ...(fixes[i] ? { fixed: fixes[i] } : {}),
  }));
  const subjects: Plan["subjects"] = [];
  const gaps: Plan["gaps"] = [];
  const asks: AskId[] = [];
  const places: string[] = [];
  for (const { sense } of words) {
    if (!sense) continue;
    if (sense.tag === "subject" && !subjects.some((x) => x.id === sense.id && x.cat === sense.cat))
      subjects.push(sense);
    else if (sense.tag === "gap" && !gaps.some((x) => x.id === sense.id)) gaps.push(sense);
    else if (sense.tag === "ask" && !asks.includes(sense.id)) asks.push(sense.id);
    else if (sense.tag === "place" && !places.includes(sense.name)) places.push(sense.name);
  }
  // A number alone is part of an address or a ZIP, which other steps read; one with letters ("8th") too.
  // A word many place names share ("nail", "community", "dog") reads as part of a kind of place, as
  // the place-name kinds do (lib/kindPlaces); a word in none of them ("tattoo") stays unread.
  const common = ctx.names ? nameWords(ctx.names) : undefined;
  const guessed: string[] = [];
  for (const w of words)
    if (!w.sense && common?.has(w.w)) {
      w.sense = { tag: "head" };
      guessed.push(w.w);
    }
  const unread = words.filter((w) => !w.sense && !/\d/.test(w.w)).map((w) => w.w);
  const empty =
    !subjects.length &&
    !gaps.length &&
    !places.length &&
    !asks.length &&
    words.every((w) => !w.sense || ["greet", "filler", "rel", "head"].includes(w.sense.tag));
  return { words, subjects, asks, places, gaps, unread, guessed, empty, ...(fixed ? { fixed } : {}) };
}

const NAME_WORDS_MIN = 3;
const nameWordSets = new WeakMap<NameIndex, Set<string>>();
/** Words in at least a few place names, lower case. */
function nameWords(names: NameIndex): Set<string> {
  let out = nameWordSets.get(names);
  if (out) return out;
  const n = new Map<string, number>();
  for (const key of names.keys()) for (const w of new Set(key.toLowerCase().split(" "))) if (w.length >= 3) n.set(w, (n.get(w) ?? 0) + 1);
  out = new Set([...n].filter(([, c]) => c >= NAME_WORDS_MIN).flatMap(([w]) => [w, `${w}s`, `${w}es`]));
  nameWordSets.set(names, out);
  return out;
}

/** The search as the reader read it, without the words it couldn't: what to offer instead. */
export function readPart(plan: Plan): string {
  return plan.words
    .filter((w) => w.sense && w.sense.tag !== "gap")
    .map((w) => w.fixed ?? w.w)
    .join(" ")
    .replace(
      /^(?:(?:in|near|of|for|on|at|the|a|an|and|is|are|my|from)\s+)+|(?:\s+(?:in|near|of|for|on|at|the|a|an|and|is|are|my|from))+$/g,
      "",
    )
    .trim();
}
