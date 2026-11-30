// Addresses inside a question, kept small so the command line can tell an address question from a
// map question before it loads Ask (lib/askLocal): "compare 350 5th Ave with 1 Stuyvesant Oval",
// "who owns 1 Broadway", "650 W 42nd St heat complaints".

const SUFFIX =
  "st|street|ave|avenue|av|blvd|boulevard|rd|road|pl|place|dr|drive|ln|lane|ct|court|ter|terrace|pkwy|parkway|way|sq|square|plaza|tpke|turnpike|hwy|highway|loop|row|walk|crescent|oval";
/** A house number and a street: "350 5th Ave", "30-12 31st St", "1 Broadway". */
const ADDRESS_RE = new RegExp(
  String.raw`\b(\d+[A-Za-z]?(?:-\d+)?\s+(?:(?:[NSEW]\.?|north|south|east|west)\s+)?(?:broadway|bowery|(?:[A-Za-z0-9.'-]+\s+){1,4}?(?:${SUFFIX})))\b\.?`,
  "gi",
);

/** Up to `max` addresses in a question, in the order asked. */
export function addressesIn(q: string, max = 4): string[] {
  const out: string[] = [];
  for (const m of q.matchAll(ADDRESS_RE)) {
    const a = m[1]!.replace(/\s+/g, " ").trim();
    // "2019 to 2024 rent" or "311 complaints on 5th Ave" is not an address.
    if (/^(19|20)\d\d\s/.test(a) || /^311\s/.test(a)) continue;
    if (!out.some((x) => x.toLowerCase() === a.toLowerCase())) out.push(a);
    if (out.length >= max) break;
  }
  return out;
}

// What may follow an address and still leave it a plain address: a borough or city, a state, a ZIP,
// an apartment.
const PLAIN_TAIL =
  /^(?:[\s,.#-]|\b(?:apt|apartment|unit|fl|floor|ste|suite|\d+[a-z]?|[a-z]\d*|new york|ny|nyc|manhattan|brooklyn|bronx|the bronx|queens|staten island|si|bk|usa|us)\b)*$/i;

/**
 * The text asks something about one or more addresses, which Ask answers from the address index
 * (two or more: the homes side by side at /compare; one with a question: that building's page or
 * the view around it). A bare address ("450 Grand St Brooklyn") is not a question: it stays with
 * the address search.
 */
export function asksAboutAddress(text: string): boolean {
  const a = addressesIn(text);
  if (a.length >= 2) return true;
  if (a.length !== 1) return false;
  const i = text.toLowerCase().indexOf(a[0]!.toLowerCase());
  if (i < 0) return false;
  const before = text.slice(0, i),
    after = text.slice(i + a[0]!.length);
  return /\S/.test(before.replace(/[\s,.:]+/g, "")) || !PLAIN_TAIL.test(after);
}

/**
 * "Is 1 City Point a good building to rent in?": a number and a name that the street-suffix pattern
 * misses (QA-84), read from a judgment about a building. The address points decide if it is one.
 */
const NAMED_RE = /\b(?:is|are)\s+(\d+[a-z]?(?:-\d+)?\s+[a-z][a-z' .-]{1,40}?)\s*,?\s+(?:a|an)\s+(?:good|bad|decent|ok|okay|safe|nice|well[- ]run|reasonable)\s+(?:building|apartment|apt|place|landlord)\b/i;
export const namedBuilding = (text: string): string | undefined => NAMED_RE.exec(text)?.[1]?.trim();

/**
 * "Who is the landlord of Stuyvesant Town", "who owns the Empire State Building": the owner of a
 * building asked by its name (QA-210). The city's geocoder decides whether the name is a building.
 */
const OWNER_OF_RE = /\b(?:who (?:owns|runs|manages)|who is the (?:owner|landlord|manager) (?:of|for|at)|(?:owner|landlord) (?:of|for|at))\s+(?:the\s+)?([a-z][a-z0-9'.&-]*(?:\s+[a-z0-9'.&-]+){0,5}?)\s*(?:[?.!,]|$)/i;
const NOT_A_NAME = /\b(it|this|that|my|our|here|there|me|us|them|most|biggest|worst|which)\b/i;
export function ownerOfName(text: string): string | undefined {
  const name = OWNER_OF_RE.exec(text.trim())?.[1]?.trim();
  return name && !/^\d/.test(name) && !NOT_A_NAME.test(name) ? name : undefined;
}

/** Words after a number that make it a count, a time or a measure, not a house number. */
const NOT_STREET = /^(?:am|pm|a\.m|p\.m|minutes?|mins?|hours?|hrs?|blocks?|miles?|mi|km|feet|ft|meters?|metres?|m|years?|yrs?|months?|weeks?|days?|people|units?|homes?|apartments?|restaurants?|stores?|shops?|percent|the|of|and|or|to|in|that|which|who|with)\b/i;
/** "near 444 Lexington", "at 1 Wall": a house number and a street name with no suffix, after a word of place. */
const NEAR_RE = /\b(?:near|at|by|around|outside|on|close to)\s+(\d+[A-Za-z]?(?:-\d+)?\s+[A-Za-z][A-Za-z0-9'.-]*(?:\s+[A-Z][A-Za-z0-9'.-]*)?)/g;

/**
 * The one address a question is asked at: a full address ("444 Lexington Ave"), else a number and a
 * street name after "near", "at" or "by" ("near 444 Lexington"). The address points decide whether
 * it is one, so a loose read here costs only a lookup that finds nothing.
 */
export function addressAt(q: string): string | undefined {
  const full = addressesIn(q, 2);
  if (full.length) return full.length === 1 ? full[0] : undefined;
  const loose = [...q.matchAll(NEAR_RE)].map((m) => m[1]!.replace(/\s+/g, " ").trim())
    .filter((a) => !/^(19|20)\d\d\s/.test(a) && !/^311\s/.test(a) && !NOT_STREET.test(a.replace(/^\S+\s+/, "")));
  return loose.length === 1 ? loose[0] : undefined;
}

/** Words that put a question around a spot rather than at it: "near", "around", "close to". */
const NEAR_WORDS = String.raw`(?:near|nearby|around|close to|next to|outside|by)`;

/**
 * "Rat complaints near 350 5th Ave": the address a question is asked around, and the question
 * without it ("rat complaints"), so any measure can be read for the place around that address
 * (QA-198). "At" an address stays a question about the building.
 */
export function nearAddress(q: string): { address: string; rest: string } | undefined {
  const address = addressAt(q);
  if (!address) return undefined;
  const esc = address.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(String.raw`\b${NEAR_WORDS}\s+(?:the\s+)?${esc}(?:\s*,?\s*(?:manhattan|brooklyn|queens|the bronx|bronx|staten island|ny|nyc|new york))*`, "i").exec(q);
  if (!m) return undefined;
  const rest = (q.slice(0, m.index) + " " + q.slice(m.index + m[0].length)).replace(/\s+/g, " ").replace(/\s+([?.!,])/g, "$1").trim();
  return /[a-z]{3}/i.test(rest) ? { address, rest } : undefined;
}
