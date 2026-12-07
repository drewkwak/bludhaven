// The reader: marks every word of a search with what it is (a place, a subject, an ask, a time, a
// word that carries nothing) from the typed map in ./lexicon, and says which words it could not read.
// A search is read when no word that carries meaning is left unread; only then may it be answered
// as read. Typos of a place or a known word are read as that word when exactly one is near.
import type { KindEntry } from "@bludhaven/schema/businesses";
import type { Places } from "../data";
import { ALIASES } from "../parse";
import { KIND_WORDS } from "../kinds";
import { normName, type NameIndex } from "../namedPlaces";
import {
  ASKS,
  BUILDING,
  FILLER,
  FOOD,
  GAPS,
  GREETS,
  HEADS,
  PEOPLE,
  RELS,
  TIME,
  helpLines,
  measureLines,
  type AskId,
  type Line,
  type Sense,
} from "./lexicon";
import { nearest, norm, slip, stem, tokens, type Token } from "./words";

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
const GENERAL = new Set([
  "street",
  "avenue",
  "place",
  "square",
  "dealer",
  "retail",
  "business",
  "license",
  "service",
  "general",
  "vendor",
  "store",
  "shop",
  "other",
  "industry",
  "contractor",
  "company",
  "individual",
  "provider",
  "misc",
  "products",
  "home",
  "agency",
  "and",
  "the",
  "for",
  "with",
  "electronic",
  "electronics",
  "new",
  "permit",
  "temporary",
  "center",
  "centre",
  "station",
  "complaint",
  "complaints",
  "law",
  "internet",
  "lot",
  "sales",
  "service",
  "services",
]);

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
