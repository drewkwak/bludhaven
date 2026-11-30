// Turns what people type into the forms NYC's address points use ("5th Avenue" -> "5 AVE"),
// then into an FTS5 query: every token required, the last one as a prefix so typing works.
const WORDS: Record<string, string> = {
  AVENUE: "AVE", AV: "AVE", AVE: "AVE", STREET: "ST", STR: "ST", ROAD: "RD", BOULEVARD: "BLVD", BLV: "BLVD",
  PLACE: "PL", PARKWAY: "PKWY", PKY: "PKWY", DRIVE: "DR", LANE: "LN", COURT: "CT", TERRACE: "TER",
  HIGHWAY: "HWY", EXPRESSWAY: "EXPY", PLAZA: "PLZ", SQUARE: "SQ", CONCOURSE: "CONC",
  EAST: "E", WEST: "W", NORTH: "N", SOUTH: "S",
  MANHATTAN: "MANHATTAN", BROOKLYN: "BROOKLYN", QUEENS: "QUEENS", BRONX: "BRONX", NYC: "", NY: "", NEW: "NEW", YORK: "YORK",
};
const DROP = new Set(["", "THE", "APT", "UNIT", "FL", "FLOOR", "NYC", "NY", "USA"]);

export function normalizeTokens(q: string): string[] {
  const raw = q.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9\- ]+/g, " ")
    .replace(/\bNEW YORK( CITY)?\b/g, " ").split(/[\s]+/);
  const out: string[] = [];
  for (let t of raw) {
    t = t.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1");
    const m = WORDS[t];
    t = m === undefined ? t : m;
    if (DROP.has(t)) continue;
    // Queens house numbers ("10-38") are two tokens in the index.
    out.push(...t.split("-").filter(Boolean));
  }
  return out.slice(0, 8);
}

export function ftsQuery(q: string): string | null {
  const toks = normalizeTokens(q);
  if (!toks.length) return null;
  return toks.map((t, i) => `"${t}"${i === toks.length - 1 && /[A-Z]/.test(t) ? "*" : ""}`).join(" ");
}

// Short borough names people type ("bklyn", "bx"), as the index spells them.
const BORO_ALIAS: Record<string, string> = { BKLYN: "BROOKLYN", BK: "BROOKLYN", BKN: "BROOKLYN", BX: "BRONX", MN: "MANHATTAN", MANH: "MANHATTAN", QNS: "QUEENS", QN: "QUEENS" };
const TYPES = new Set(Object.values(WORDS).filter((w) => w.length <= 4 && !["E", "W", "N", "S", "NEW"].includes(w)));

/**
 * A forgiving query for "did you mean": the house number exact, borough nicknames spelled out, the
 * street type left out (St for Ave is a common slip), and each word of the street name matched by
 * its first letters ("lexin" finds LEXINGTON, "stuyvsnt" finds STUYVESANT). Only for suggestions the
 * person picks from; never to answer as if the address were found.
 */
export function fuzzyQuery(q: string): string | null {
  const toks = normalizeTokens(q).map((t) => BORO_ALIAS[t] ?? t);
  const house = toks.filter((t) => /^\d+$/.test(t));
  const words = toks.filter((t) => /[A-Z]/.test(t) && !TYPES.has(t));
  if (!house.length || !words.length) return null;
  const stem = (t: string) => (t.length >= 5 ? t.slice(0, Math.max(3, Math.ceil(t.length * 0.6))) : t.length >= 3 ? t.slice(0, 3) : t);
  const BOROS = new Set(["BROOKLYN", "BRONX", "MANHATTAN", "QUEENS"]);
  return [...house.map((t) => `"${t}"`), ...words.map((t) => (BOROS.has(t) ? `"${t}"` : `"${stem(t)}"*`))].join(" ");
}
