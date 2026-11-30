// A follow-up asked under an answer ("what sort of crimes?" after "is crime going up in Bed-Stuy"):
// read against the question before it, so the next question carries both what was asked about (the
// topic) and where (the place). Pure: the box (features/ask/FollowUp) runs the question this returns,
// so the words it adds are on screen.
//
// A follow-up is one of four shapes, read in this order:
// - a whole question, with its own topic and place: asked as typed;
// - a place alone ("what about Bushwick", "and Harlem?", "compare to Greenpoint"): the last topic there;
// - a topic alone ("what sort of crimes", "what about rent"): that topic in the last place;
// - a turn of conversation with neither ("why", "where exactly", "last year", "is that normal", "at
//   night", "more"): the last question again, with that turn added.
// Anything else keeps the last question beside it, so a reply never loses what it was about.
import type { Places } from "./data";
import { ALIASES, parseQuestion, trailingPlace, type Parsed } from "./parse";
import { crimeKindsAsked, violenceAsked } from "./crime";
import { addressesIn } from "./addresses";
import { cornerOf, streetShaped } from "./corner";
import { placeList } from "./placeNames";

/** What the last question was about: its place by name, and the question itself. */
export interface Context {
  /** The place the last question was about ("Bedford-Stuyvesant"), if it was about one. */
  place?: string;
  /** The last question as asked. */
  q?: string;
}

/** Leading words that carry no meaning of their own in a reply ("ok so", "and", "but"). */
const LEAD = /^\s*(?:(?:ok(?:ay)?|so|and|but|also|hmm+|well|then|cool|thanks|great|right|wait|oh)\b[\s,.!]*)+/i;
const ABOUT = /^\s*(?:what|how)\s+about\s+/i;
/** "Compare to Greenpoint", "how does it compare with Bushwick", "vs Harlem". */
const COMPARE =
  /^\s*(?:(?:how\s+(?:does|do|would)\s+(?:it|that|this|they|those)\s+)?compare(?:d|s)?\s+(?:it\s+|that\s+|this\s+|them\s+)?(?:to|with|against)|(?:stack(?:ed)?\s+up|compared?)\s+(?:to|with|against)|vs\.?|versus|against|(?:is\s+it\s+)?(?:better|worse|safer|cheaper|quieter|noisier)\s+than)\s+(.+?)\s*[?.!]*$/i;
/** A question answered yes or no ("is Bushwick safe", "does Astoria have rats"). */
const YES_NO = /^\s*(?:is|are|was|were|does|do|did|has|have|will|would|can|could|should)\b/i;
/**
 * Words that point back at the place already asked about ("in these tracts", "there", "in the same
 * neighborhood"): not a new place, so they are read as the last question's place.
 */
const HERE =
  /(?:\s+|^)(?:(?:in|at|for|of|around|across|near|inside|within)\s+)?(?:(?:these|those|this|that|the same|the)\s+(?:census\s+)?(?:tracts?|places?|areas?|neighbou?rhoods?|blocks?|zips?|zip codes?|spots?|ones?)|here|there)\b/gi;
const notHere = (s: string) => s.replace(HERE, " ").replace(/\s+/g, " ").trim();

/** Words that point back at the last answer: they add nothing once the last question is kept. */
const POINT =
  /\b(it|its|it's|that|this|these|those|they|them|there|here|then|the same|one|ones|is|are|was|were|be|so|that's|thats|about|in|of|the|a|an|please|me|us|tell|show|can|you|i|do|does|did)\b/gi;

/**
 * The turns of conversation a follow-up can be, with neither topic nor place. `once` turns belong to
 * one answer ("why" asks about this answer, not the next); the others hold for the questions after
 * them until replaced ("last year" stays until another time is asked).
 */
const TURNS: { kind: string; once: boolean; re: RegExp }[] = [
  {
    kind: "why",
    once: true,
    re: /^(?:why|how come|what (?:makes|explains|causes)|what's (?:behind|causing)|what is (?:behind|causing)|reason)\b/i,
  },
  {
    kind: "where",
    once: true,
    re: /^(?:where(?: exactly| specifically| are they| is (?:it|that|this)| did (?:it|they|that|those) happen| do (?:they|those) happen)?|which (?:streets?|blocks?|parts?|areas?|spots?|corners?)|(?:show(?: me)?(?: it| them| that| where)? )?on (?:a |the )?map|map(?: it| them| that)?|show (?:it|them|that|where|me where))$/i,
  },
  {
    kind: "normal",
    once: true,
    re: /^(?:normal|common|typical|usual|unusual|bad|a lot|high|low|good|much|many|how (?:bad|common|normal|typical|high|low|much|many)|compared? to (?:other|most) (?:places|neighbou?rhoods|areas))\b/i,
  },
  {
    kind: "more",
    once: true,
    re: /^(?:more|more details?|details?|go on|what else|anything else|explain|break (?:it|that) down|elaborate|and)$/i,
  },
  {
    kind: "trend",
    once: false,
    re: /^(?:getting (?:worse|better|safer)|going (?:up|down)|rising|falling|improving|worsening|over (?:time|the years)|trend\w*|since when|up or down|changing|changed)$/i,
  },
  {
    kind: "time",
    once: false,
    re: /^(?:(?:last|this|past|previous) (?:year|month|summer|winter|spring|fall)|(?:in|since|from|during|for) (?:19|20)\d\d|(?:19|20)\d\d|(?:a|one|two|three|five|ten) years? ago|before (?:covid|the pandemic)|recently|lately|now|today)$/i,
  },
  {
    kind: "hour",
    once: false,
    re: /^(?:at night|late at night|overnight|after dark|during the day|in the (?:morning|afternoon|evening)|on (?:weekends?|weekdays?)|at rush hour|in (?:summer|winter))$/i,
  },
];

/** The turn a reply is, when it is one ("why is that?" is "why"), with the words it was said in. */
export function turnOf(text: string): { kind: string; once: boolean; said: string } | undefined {
  const said = text
    .replace(LEAD, "")
    .replace(ABOUT, "")
    .replace(/[?.!\s]+$/, "")
    .trim();
  if (!said) return undefined;
  const bare = said.replace(POINT, " ").replace(/\s+/g, " ").trim();
  for (const t of TURNS) if (t.re.test(said) || (bare && t.re.test(bare))) return { kind: t.kind, once: t.once, said };
  return undefined;
}

/** The place a question was asked about, by the name a question can name it by. */
export function placeOf(q: string, places: Places | undefined): string | undefined {
  // A corner ("Broadway & Wall St") is the place, not a neighborhood that shares a street's name (QA-277).
  const corner = cornerOf(q);
  if (corner && streetShaped(corner)) return `${corner[0].trim()} & ${corner[1].trim()}`;
  q = notHere(q) || q;
  const parsed = parseQuestion(q, places);
  // A comparison is about all its places ("Williamsburg vs Bushwick"), so a follow-up asks of both.
  if (parsed.compare && parsed.compare.length > 1) {
    const both = placeList(parsed.compare.map((x) => x.name));
    if (both.includes(" vs ")) return both;
  }
  const p = parsed.place;
  // A written address is the place over a loose guess from one of its words ("1 Stuyvesant Oval", not "Stuyvesant").
  const written = addressesIn(q, 1)[0];
  const inside = (name: string) => written!.toLowerCase().includes(name.toLowerCase().split(/[\s(]+/)[0]!);
  if (written && (!p || p.loose || p.kind === "address" || inside(p.name))) return written;
  // A loose guess from one word ("Washington" of "Washington Square") is named as the person typed it.
  if (p?.loose && p.kind !== "address") {
    const word = p.name.toLowerCase();
    const said = trailingPlace(q)?.name ?? (Object.keys(parsed.patch).length ? undefined : q.trim().replace(/[?.!]+$/, ""));
    if (said && said.toLowerCase().split(/\s+/).includes(word) && said.length > p.name.length) return said;
  }
  if (p && p.kind !== "address") return p.name.replace(/\s*\(around .*\)$/, "");
  return trailingPlace(q)?.name;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Spellings a place goes by in a question: its name, its parts, and the short names that stand for it. */
function spellings(place: string): string[] {
  const n = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const bare = place.replace(/\s*\([^)]*\)/g, "").trim();
  const out = new Set([place, bare, ...bare.split(/-(?=[A-Z])/)]);
  for (const [a, b] of Object.entries(ALIASES)) if (n(b) === n(bare)) out.add(a);
  return [...out].filter((x) => x.length > 1).sort((a, b) => b.length - a.length);
}
/** A question with its place taken out ("is crime going up in bed stuy" is "is crime going up"). */
export function withoutPlace(q: string, place: string | undefined): string {
  const tail = trailingPlace(q);
  if (tail && (!place || spellings(place).some((s) => tail.name.toLowerCase().includes(s.toLowerCase()))))
    return tail.rest;
  if (place)
    for (const s of spellings(place)) {
      const words = esc(s).replace(/[-\s]+/g, "[-\\s]+");
      const re = new RegExp(`(?:\\s+(?:in|at|near|around|for|of)\\s+(?:the\\s+)?)?\\b${words}\\b`, "i");
      if (re.test(q))
        return q
          .replace(re, "")
          .replace(/\s{2,}/g, " ")
          .trim();
    }
  return tail?.rest ?? q;
}

/** The last question split into what lasts (its question, with any lasting turns) and the turns said only once. */
function lastParts(q: string): { base: string; kept: { kind: string; said: string }[] } {
  let base = q.trim().replace(/[?.!\s]+$/, "");
  // "why …" asked of the answer before: the next follow-up is about that answer, not its why.
  base = base.replace(/^\s*(?:why|how come)\s+(?=\S)/i, "");
  const kept: { kind: string; said: string }[] = [];
  for (;;) {
    const i = base.lastIndexOf(", ");
    if (i < 0) break;
    const t = turnOf(base.slice(i + 2));
    if (!t) break;
    if (!t.once && !kept.some((k) => k.kind === t.kind)) kept.unshift({ kind: t.kind, said: t.said });
    base = base.slice(0, i);
  }
  return { base, kept };
}
const join = (q: string, turns: readonly { said: string }[]) => [q, ...turns.map((t) => t.said)].join(", ");

/**
 * The question a follow-up asks, and the place it was read for when that place came from the
 * question before ("about Bedford-Stuyvesant"). A follow-up that names its own topic and place is
 * left as typed.
 */
export function followUp(text: string, ctx: Context, places: Places | undefined): { q: string; about?: string } {
  const typed = text.trim();
  if (!ctx.q) return { q: typed };
  const said = typed.replace(LEAD, "").trim() || typed;
  const { base, kept } = lastParts(ctx.q);

  // "Compare to Greenpoint": the last question, for both places.
  const versus = COMPARE.exec(said)?.[1];
  if (versus && ctx.place) {
    const other = versus.replace(/^the\s+(?=city\b)/i, "").trim();
    const city = /^(?:the )?(?:city|nyc|new york(?: city)?|citywide|average|rest of (?:the )?city)$/i.test(other);
    return { q: join(city ? base : swapPlace(base, ctx.place, `${ctx.place} vs ${other}`), kept) };
  }

  const bare =
    notHere(
      said
        .replace(ABOUT, "")
        .replace(/[?.!\s]+$/, "")
        .trim(),
    ) || said.replace(/[?.!\s]+$/, "");
  const p = parseQuestion(bare, places);
  const named = !!p.place || !!p.compare || addressesIn(bare, 1).length > 0 || !!trailingPlace(bare);
  const topical = topicNamed(bare, p);
  // A place and nothing else ("what about Bushwick", "and Harlem?", "Bushwick?"): the last topic there.
  if (named && !topical && placeAlone(bare, p.place?.name)) {
    const to = bare.replace(/^(?:in|at|near|around|for)\s+/i, "");
    // After a comparison, a place named alone ("and Greenpoint?") joins it, up to four places.
    const among = ctx.place?.split(" vs ") ?? [];
    const add = among.length > 1 && among.length < 4 ? `${ctx.place} vs ${to}` : to;
    return { q: join(swapPlace(base, ctx.place, add), kept) };
  }
  // A whole question of its own.
  if (named) return { q: typed };

  // A turn of conversation: the last question again, with this turn.
  const turn = topical ? undefined : turnOf(said);
  const about = ctx.place ? { about: ctx.place } : {};
  // "Why" of a yes-or-no question ("is Bushwick safe") asks why the answer is what it is, so it is
  // added after the question: "why is Bushwick safe" would assume the answer was yes.
  if (turn?.kind === "why")
    return { q: YES_NO.test(base) ? join(base, [...kept, turn]) : `why ${join(base, kept)}`, ...about };
  if (turn) return { q: join(base, [...kept.filter((k) => k.kind !== turn.kind), turn]), ...about };
  // A topic, in the last place, with any time or hour asked before.
  if (topical) return ctx.place ? { q: join(`${bare} in ${ctx.place}`, kept), ...about } : { q: typed };
  // Words that add to the last question ("which buildings are worst", "for someone walking alone"):
  // asked with it, so whatever answers knows what they add to.
  return { q: join(base, [...kept, { said: bare }]), ...about };
}

/** A reply that names what it asks about: a measure ("noise", "rats", "murders") or rent. */
function topicNamed(text: string, p: Parsed): boolean {
  return (
    !!p.patch.layers?.length ||
    !!p.measures?.length ||
    /\b(rents?|rental|rent prices?)\b/i.test(text) ||
    !!violenceAsked(text) ||
    crimeKindsAsked(text)
  );
}

/** The last question asked of another place: the place swapped where it was said, else added. */
function swapPlace(base: string, from: string | undefined, to: string): string {
  if (from)
    for (const s of spellings(from)) {
      const re = new RegExp(`\\b${esc(s).replace(/[-\s]+/g, "[-\\s]+")}\\b`, "i");
      if (re.test(base)) return base.replace(re, to);
    }
  const tail = trailingPlace(base);
  return `${(tail?.rest ?? base).replace(/[?.!,\s]+$/, "")} in ${to}`;
}

/** A reply that names a place and asks nothing else of its own ("what about Bushwick?", "Bushwick"). */
function placeAlone(text: string, name: string | undefined): boolean {
  const t = text.replace(/^(?:in|at|near|around|for)\s+/i, "").replace(/[?.!\s]+$/, "");
  if (!name) return t.split(/\s+/).length <= 5;
  // Words beyond the place's own name are a question of their own ("is Bushwick safe").
  const left = withoutPlace(t, name)
    .replace(/^(?:the|and|or|vs\.?)\s+/i, "")
    .trim();
  return !left || !/[a-z]{3}/i.test(left) || (left.toLowerCase() === t.toLowerCase() && t.split(/\s+/).length <= 3);
}
