// Shared field coercion, NYC geography codes, SQL fragments, text formatting, and CSV parsing.

/** A Socrata/raw cell as text: strings, numbers and booleans as written, anything else as "". */
export function str(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
  return "";
}

/** Parse a number from a cell, stripping currency symbols and commas; null when blank or non-finite. */
export const num = (v: unknown): number | null => {
  const s = str(v).replace(/[$,]/g, "").trim();
  const n = Number(s);
  return s !== "" && Number.isFinite(n) ? n : null;
};

/** Collapse whitespace and trim; null when empty (or matching an optional sentinel). */
export const text = (v: unknown, max = 200): string | null => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

/** Clean text, dropping "undefined" / "null" / "0" placeholders when specified. */
export const clean = (v: unknown, max = 200, drop?: RegExp): string | null => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s && !(drop && drop.test(s)) ? s.slice(0, max) : null;
};

/** Round `v` to `d` decimal places. */
export const round = (v: number, d = 5): number => {
  const f = 10 ** d;
  return Math.round(v * f) / f;
};

/** Five NYC borough counties (Bronx, Kings, New York, Queens, Richmond). */
export const NYC_COUNTIES = ["36005", "36047", "36061", "36081", "36085"] as const;

export const COUNTY_NAME: Record<string, string> = {
  "36005": "Bronx",
  "36047": "Brooklyn",
  "36061": "Manhattan",
  "36081": "Queens",
  "36085": "Staten Island",
};

export const BORO_COUNTY: Record<string, string> = {
  "1": "36061",
  "2": "36005",
  "3": "36047",
  "4": "36081",
  "5": "36085",
};

export const BORO_NAME: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};

export const NTA_COUNTY: Record<string, string> = {
  MN: "36061",
  BX: "36005",
  BK: "36047",
  QN: "36081",
  SI: "36085",
};

const BORO_DIGIT: Record<string, string> = {
  MANHATTAN: "1",
  "NEW YORK": "1",
  MN: "1",
  "1": "1",
  BRONX: "2",
  "THE BRONX": "2",
  BX: "2",
  "2": "2",
  BROOKLYN: "3",
  KINGS: "3",
  BK: "3",
  "3": "3",
  QUEENS: "4",
  QN: "4",
  "4": "4",
  "STATEN ISLAND": "5",
  RICHMOND: "5",
  SI: "5",
  "5": "5",
};

/** Map any borough spelling or digit to its borough digit "1".."5", or null. */
export const boroDigit = (v: unknown): string | null => BORO_DIGIT[str(v).trim().toUpperCase()] ?? null;

/** Map any borough spelling or digit to its display name, or null. */
export const boroName = (v: unknown): string | null => {
  const d = boroDigit(v);
  return d ? (BORO_NAME[d] ?? null) : null;
};

/** DuckDB SQL: borough code/name/abbrev -> borough digit ('1'..'5'). */
export const BORO_SQL = (c: string) =>
  `CASE upper(trim(${c})) WHEN '1' THEN '1' WHEN 'MANHATTAN' THEN '1' WHEN 'MN' THEN '1' WHEN '2' THEN '2' WHEN 'BRONX' THEN '2' WHEN 'BX' THEN '2' WHEN '3' THEN '3' WHEN 'BROOKLYN' THEN '3' WHEN 'BK' THEN '3' WHEN '4' THEN '4' WHEN 'QUEENS' THEN '4' WHEN 'QN' THEN '4' WHEN '5' THEN '5' WHEN 'STATEN ISLAND' THEN '5' WHEN 'SI' THEN '5' END`;

/** DuckDB SQL: borough code/name -> 5-digit county FIPS ('36061'..). */
export const BORO_COUNTY_SQL = (c: string) =>
  `CASE upper(trim(${c})) WHEN '1' THEN '36061' WHEN 'MANHATTAN' THEN '36061' WHEN '2' THEN '36005' WHEN 'BRONX' THEN '36005' WHEN '3' THEN '36047' WHEN 'BROOKLYN' THEN '36047' WHEN '4' THEN '36081' WHEN 'QUEENS' THEN '36081' WHEN '5' THEN '36085' WHEN 'STATEN ISLAND' THEN '36085' END`;

/** DuckDB SQL: numeric/float BBL column -> 10-digit string. */
export const SQL_BBL10 = (c: string) => `CAST(TRY_CAST(TRY_CAST(${c} AS DOUBLE) AS BIGINT) AS VARCHAR)`;

/** Normalize a ten-digit NYC BBL; null when invalid (or block is all zeros if `nonZeroBlock`). */
export function bbl10(v: unknown, nonZeroBlock = false): string | null {
  const s = str(v).replace(/\.0+$/, "").trim();
  if (!/^[1-5]\d{9}$/.test(s)) return null;
  if (nonZeroBlock && /^[1-5]0{5}/.test(s)) return null;
  return s;
}

/** A ten-digit BBL from borough (name or code), block and lot; null when any part is missing. */
export function bblOf(borough: unknown, block: unknown, lot: unknown): string | null {
  const b = boroDigit(borough);
  const bl = Number.parseInt(str(block), 10);
  const lt = Number.parseInt(str(lot), 10);
  if (!b || !Number.isFinite(bl) || !Number.isFinite(lt) || bl <= 0) return null;
  return `${b}${String(bl).padStart(5, "0")}${String(lt).padStart(4, "0")}`;
}

/** "2024-03-07T00:00:00.000" or "03/07/2024" as "2024-03-07". */
export function isoDay(v: unknown): string | null {
  const s = str(v).trim();
  const m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const u = s.match(/^(\d\d?)\/(\d\d?)\/(\d{4})/);
  return u ? `${u[3]}-${(u[1] ?? "").padStart(2, "0")}-${(u[2] ?? "").padStart(2, "0")}` : null;
}

/** Whether (lon, lat) lies within New York City's bounding box. */
export const inCity = (lon: number, lat: number): boolean =>
  Number.isFinite(lon) && Number.isFinite(lat) && lon > -74.3 && lon < -73.6 && lat > 40.45 && lat < 40.95;

const KEEP_UPPER = new Set(
  "JFK LGA NYC NYCHA NY PS IS MS HS JHS CUNY SUNY YMCA YWCA MTA USPS FDNY NYPD II III IV WTC LIU NYU NYPL HRA SNAP".split(
    " ",
  ),
);
const KEEP_LOWER = new Set("of the and at on in for de la".split(" "));

/** Title-case an all-caps label, preserving NYC acronyms; mixed-case names are left alone. */
export function titleCase(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (/[a-z]/.test(t)) return t;
  return t
    .split(" ")
    .map((w, i) => {
      const bare = w.replace(/[^A-Z0-9]/g, "");
      if (KEEP_UPPER.has(bare)) return w;
      const lw = w.toLowerCase();
      if (i > 0 && KEEP_LOWER.has(lw)) return lw;
      return lw.replace(/(^|[-'(/])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
    })
    .join(" ");
}

/** Split one CSV line (quoted fields and doubled quotes supported; no embedded newlines). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Stream CSV rows as header-keyed records (handles BOM and quoted fields). */
export function* csvRows(text: string): Generator<Record<string, string>> {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const head = splitCsvLine(lines[0] ?? "");
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const v = splitCsvLine(line);
    yield Object.fromEntries(head.map((h, j) => [h, v[j] ?? ""]));
  }
}

/** Parse a CSV text into an array of header-keyed records. */
export const parseCsv = (text: string): Record<string, string>[] => [...csvRows(text)];
