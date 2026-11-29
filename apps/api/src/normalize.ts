// Turns what people type into the forms NYC's address points use ("5th Avenue" -> "5 AVE"),
// then into an FTS5 query: every token required, the last one as a prefix so typing works.
const WORDS: Record<string, string> = {
  AVENUE: "AVE",
  AV: "AVE",
  AVE: "AVE",
  STREET: "ST",
  STR: "ST",
  ROAD: "RD",
  BOULEVARD: "BLVD",
  BLV: "BLVD",
  PLACE: "PL",
  PARKWAY: "PKWY",
  PKY: "PKWY",
  DRIVE: "DR",
  LANE: "LN",
  COURT: "CT",
  TERRACE: "TER",
  HIGHWAY: "HWY",
  EXPRESSWAY: "EXPY",
  PLAZA: "PLZ",
  SQUARE: "SQ",
  CONCOURSE: "CONC",
  EAST: "E",
  WEST: "W",
  NORTH: "N",
  SOUTH: "S",
  MANHATTAN: "MANHATTAN",
  BROOKLYN: "BROOKLYN",
  QUEENS: "QUEENS",
  BRONX: "BRONX",
  NYC: "",
  NY: "",
  NEW: "NEW",
  YORK: "YORK",
};
const DROP = new Set([
  "",
  "THE",
  "APT",
  "UNIT",
  "FL",
  "FLOOR",
  "NYC",
  "NY",
  "USA",
]);

export function normalizeTokens(q: string): string[] {
  const raw = q
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9\- ]+/g, " ")
    .replace(/\bNEW YORK( CITY)?\b/g, " ")
    .split(/[\s]+/);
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
  return toks
    .map(
      (t, i) => `"${t}"${i === toks.length - 1 && /[A-Z]/.test(t) ? "*" : ""}`,
    )
    .join(" ");
}
