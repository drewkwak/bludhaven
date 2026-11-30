// The place a parking question names (lib/parkAsk): a corner, an address or a named place, read
// only once a question is about parking.
import { cornerKey } from "@bludhaven/schema/asp";

/** Words that put a place after them in a parking question. */
const PLACE_RE = /\b(?:on|at|near|by|around|outside|in front of|off)\s+(.+)/gi;
/** Times and other tails that end the place: "near Stuyvesant Town tomorrow morning". */
const TAIL_RE =
  /\s*(?:\b(?:today|tonight|tomorrow|now|right now|this (?:morning|afternoon|evening|week(?:end)?)|morning|afternoon|evening|overnight|until|till|for|before|after|during|on (?:mon|tue|wed|thu|fri|sat|sun)\w*|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b.*|[?!.]+\s*)$/i;
/** A place that's only "the street", "my block", "here": the question names none. */
const GENERIC_RE =
  /^(?:the |this |my |a |our )?(?:street|road|block|curb|side|car|here|it|corner|spot|right side|wrong side|other side)\b/i;

/**
 * The place a parking question is asked at, as typed: "1st Ave & E 17th St", "Stuyvesant Town",
 * "350 5th Ave". Undefined when it names none ("alternate side parking", "is my car ok here").
 */
export function parkPlace(q: string): string | undefined {
  for (const m of q.matchAll(PLACE_RE)) {
    let p = m[1]!;
    // Cut the tail repeatedly: "near X tomorrow morning?".
    for (let i = 0; i < 3; i++) p = p.replace(TAIL_RE, "");
    p = p.replace(/^(?:the street|the road|the block)\s+(?:on|at|near|by)\s+/i, "").trim();
    if (!p || GENERIC_RE.test(p)) continue;
    return p.slice(0, 80);
  }
  return undefined;
}

/** "1st Ave & E 17th St", "1st ave and 17th", "Bedford at N 7th": the two streets, else undefined. */
export function cornerOf(text: string): [string, string] | undefined {
  const t = text.replace(/,\s*(manhattan|brooklyn|queens|bronx|the bronx|staten island|new york|ny|nyc)\b.*$/i, "");
  const m = /^\s*(.+?)\s+(?:&|and|at|\/|x)\s+(.+?)\s*$/i.exec(t) ?? /^\s*(.+?)\s*[&/]\s*(.+?)\s*$/.exec(t);
  if (!m) return undefined;
  // A house number makes it an address: "350 5th Ave at 34th" is the address.
  if (
    /^\d+(-\d+)?\s+\D/.test(m[1]!) &&
    !/^\d+(st|nd|rd|th)?\s+(st|street|ave|avenue|av|rd|road|pl|place|dr|drive)\b/i.test(m[1]!)
  )
    return undefined;
  return [m[1]!, m[2]!];
}

/**
 * The corner keys to try for two streets as typed: as they are, then with "Street" after a bare
 * number ("17th" is a street) and East or West before a numbered street with neither.
 */
export function cornerKeys(a: string, b: string): string[] {
  const variants = (s: string) => {
    const out = [s];
    const bare = /^\s*\d+(st|nd|rd|th)?\s*$/i.test(s);
    const withType = bare ? `${s} Street` : s;
    if (bare) out.push(withType);
    if (/^\s*\d+(st|nd|rd|th)?\s+(st|street)\s*$/i.test(withType)) out.push(`East ${withType}`, `West ${withType}`);
    return out;
  };
  const keys: string[] = [];
  for (const x of variants(a)) for (const y of variants(b)) keys.push(cornerKey(x, y));
  return [...new Set(keys)];
}

const BORO_DIGIT: [RegExp, number][] = [
  [/\b(manhattan|new york, ny)\b/i, 1],
  [/\bbronx\b/i, 2],
  [/\bbrooklyn\b/i, 3],
  [/\bqueens\b/i, 4],
  [/\bstaten island\b/i, 5],
];
/** The borough a text names, as its digit. */
export const boroDigit = (t: string) => BORO_DIGIT.find(([re]) => re.test(t))?.[1];
export const BORO_NAME = ["", "Manhattan", "the Bronx", "Brooklyn", "Queens", "Staten Island"];
