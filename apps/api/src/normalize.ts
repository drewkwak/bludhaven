// Turns what people type into the forms NYC's address points use ("5th Avenue" -> "5 AVE"),
// then into an FTS5 query: every token required, the last one as a prefix so typing works.
// Answers are cached a day by URL, so a change here that changes answers bumps the v= the web app
// sends with every /api/v1/search call (QA-236: "1 center st" kept its old Staten Island answer).
const WORDS: Record<string, string> = {
  AVENUE: "AVE", AV: "AVE", AVE: "AVE", STREET: "ST", STR: "ST", ROAD: "RD", BOULEVARD: "BLVD", BLV: "BLVD",
  PLACE: "PL", PARKWAY: "PKWY", PKY: "PKWY", DRIVE: "DR", LANE: "LN", COURT: "CT", TERRACE: "TER",
  HIGHWAY: "HWY", EXPRESSWAY: "EXPY", PLAZA: "PLZ", SQUARE: "SQ", CONCOURSE: "CONC",
  EAST: "E", WEST: "W", NORTH: "N", SOUTH: "S",
  MANHATTAN: "MANHATTAN", BROOKLYN: "BROOKLYN", QUEENS: "QUEENS", BRONX: "BRONX", NYC: "", NY: "", NEW: "NEW", YORK: "YORK",
};
const DROP = new Set(["", "THE", "APT", "UNIT", "FL", "FLOOR", "NYC", "NY", "USA"]);
/** Street numbers spelled out ("Fifth Avenue"), as the index writes them ("5 AVE"). */
const ORDINALS: Record<string, string> = {
  FIRST: "1", SECOND: "2", THIRD: "3", FOURTH: "4", FIFTH: "5", SIXTH: "6", SEVENTH: "7", EIGHTH: "8", NINTH: "9",
  TENTH: "10", ELEVENTH: "11", TWELFTH: "12",
};
// Short borough names people type ("bklyn", "bx"), as the index spells them.
const BORO_ALIAS: Record<string, string> = { BKLYN: "BROOKLYN", BK: "BROOKLYN", BKN: "BROOKLYN", BX: "BRONX", MN: "MANHATTAN", MANH: "MANHATTAN", QNS: "QUEENS", QN: "QUEENS" };

export function normalizeTokens(q: string): string[] {
  const raw = q.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9\- ]+/g, " ")
    .replace(/\bNEW YORK( CITY)?\b/g, " ").split(/[\s]+/);
  const out: string[] = [];
  for (let t of raw) {
    t = t.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1");
    const m = WORDS[t] ?? ORDINALS[t] ?? BORO_ALIAS[t];
    t = m === undefined ? t : m;
    if (DROP.has(t)) continue;
    // Queens house numbers ("10-38") are two tokens in the index.
    out.push(...t.split("-").filter(Boolean));
  }
  return out.slice(0, 8);
}

const TYPES = new Set(Object.values(WORDS).filter((w) => w.length <= 4 && !["E", "W", "N", "S", "NEW"].includes(w)));

export function ftsQuery(q: string): string | null {
  const toks = normalizeTokens(q);
  if (!toks.length) return null;
  // The last word is a prefix so typing works, unless it is a whole kind of street: "1 center st"
  // means a street, not any word starting with ST ("1 Center Pl, Staten Island").
  return toks.map((t, i) => `"${t}"${i === toks.length - 1 && /[A-Z]/.test(t) && !TYPES.has(t) ? "*" : ""}`).join(" ");
}

/** One letter added, dropped or changed: "fith" for FIFTH. */
const nearWord = (a: string, b: string) => {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + (a.length >= b.length ? 1 : 0)) === b.slice(i + (b.length >= a.length ? 1 : 0));
};
/** A misspelled street number ("Fith Ave", "Secnd Ave") as its number, for did-you-mean only. */
const ordinalNear = (t: string) =>
  t.length >= 4 ? Object.entries(ORDINALS).find(([w]) => nearWord(t, w))?.[1] : undefined;

/**
 * A forgiving query for "did you mean": the house number exact, borough nicknames spelled out, the
 * street type left out (St for Ave is a common slip), and each word of the street name matched by
 * its first letters ("lexin" finds LEXINGTON, "stuyvsnt" finds STUYVESANT). Only for suggestions the
 * person picks from; never to answer as if the address were found.
 */
export function fuzzyQuery(q: string): string | null {
  const toks = normalizeTokens(q).map((t) => BORO_ALIAS[t] ?? ordinalNear(t) ?? t);
  const house = toks.filter((t) => /^\d+$/.test(t));
  const words = toks.filter((t) => /[A-Z]/.test(t) && !TYPES.has(t));
  // A numbered street ("350 5 Ave" from "350 Fith Ave") is a house number and a street number.
  if (!house.length || (!words.length && house.length < 2)) return null;
  const stem = (t: string) => (t.length >= 5 ? t.slice(0, Math.max(3, Math.ceil(t.length * 0.6))) : t.length >= 3 ? t.slice(0, 3) : t);
  const BOROS = new Set(["BROOKLYN", "BRONX", "MANHATTAN", "QUEENS"]);
  return [...house.map((t) => `"${t}"`), ...words.map((t) => (BOROS.has(t) ? `"${t}"` : `"${stem(t)}"*`))].join(" ");
}

/**
 * How many of the typed words, from the start, a found address spells in the same order. The index
 * matches words in any order, so "43-31 57 St" also finds "31-57 43 St" (the same three numbers);
 * the address read as typed goes first.
 */
export function typedOrder(typed: string[], house: string, street: string): number {
  const own = normalizeTokens(`${house} ${street}`);
  let i = 0;
  while (i < own.length && i < typed.length && own[i] === typed[i]) i++;
  return i;
}
