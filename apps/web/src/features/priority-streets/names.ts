// Community board names and keys for the priority streets pages (/priority-streets/{key}), with no
// data, so the pages and the search can read them without carrying the streets.

/** Each borough's key word, name and number of community boards. */
export const BOROUGHS = [
  ["manhattan", "Manhattan", 12],
  ["bronx", "Bronx", 12],
  ["brooklyn", "Brooklyn", 18],
  ["queens", "Queens", 14],
  ["staten-island", "Staten Island", 3],
] as const;

/** A board key's borough name and its number (null for the parks and airports outside every board). */
export function partsOf(key: string): { boro: string; n: number | null } | undefined {
  const m = /^([a-z-]+)-(\d{1,2}|parks)$/.exec(key);
  const b = m && BOROUGHS.find(([slug]) => slug === m[1]);
  if (!m || !b) return undefined;
  if (m[2] === "parks") return { boro: b[1], n: null };
  const n = Number(m[2]);
  return n >= 1 && n <= b[2] && String(n) === m[2] ? { boro: b[1], n } : undefined;
}

const BORO_WORDS: [RegExp, string][] = [
  [/\bmanhattan\b/, "manhattan"],
  [/\bbronx\b|\bbx\b/, "bronx"],
  [/\b(?:brooklyn|bk)\b/, "brooklyn"],
  [/\b(?:queens|qn)\b/, "queens"],
  [/\bstaten island\b/, "staten-island"],
];

/** The board a search names ("brooklyn cb 3", "community board 14 in brooklyn", "junta comunitaria 3 del bronx"), if any. */
export function boardIn(text: string): string | undefined {
  const t = text.toLowerCase();
  const n = /\b(?:cb|community board|community district|cd|junta comunitaria|junta)\s*#?\s*(\d{1,2})\b/.exec(t)?.[1];
  const boro = BORO_WORDS.find(([re]) => re.test(t))?.[1];
  if (!n || !boro) return undefined;
  const key = `${boro}-${Number(n)}`;
  return partsOf(key) ? key : undefined;
}

/** "Streets Plan", "priority corridors", "Vision Zero priority intersections", "plan de calles": the priority streets. */
const ASKED_EN =
  /\b(?:streets? (?:master )?plan|vision zero priorit(?:y|ies)|priority (?:corridors?|intersections?|streets?)|(?:dangerous|deadliest) (?:corridors?|streets) (?:list|plan)|dot priority (?:corridors?|intersections?))\b/i;
const ASKED_ES = /\b(?:plan (?:maestro )?de calles|(?:corredores?|intersecciones?|calles) prioritari[oa]s)\b/i;

/** The search asks for the Streets Plan's priority streets. */
export const priorityAsked = (q: string): boolean => ASKED_EN.test(q) || ASKED_ES.test(q);

/** The page a priority streets search opens: the board's page when one is named, else the list. */
export const priorityHref = (q: string) => {
  const key = boardIn(q);
  return key ? `/priority-streets/${key}` : "/priority-streets";
};
