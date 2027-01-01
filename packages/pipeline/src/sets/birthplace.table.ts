// Reading the Census Bureau's table B05006 (place of birth for the foreign-born population) from the
// Data API: which label lines are countries, and summing estimates with their margins. Pure, so the
// birthplace set and its tests share it.
export const TABLE = "B05006";
/** The city as a Census place (state 36, place 51000). */
export const NYC_PLACE = "3651000";

/** Continents and parts of the world as B05006 names them: never a country. */
const REGION_RE =
  /^(Europe|Asia|Africa|Oceania|Americas|Latin America|Northern America|Caribbean|Central America|South America|(Northern|Western|Southern|Eastern|Middle|South Central|South Eastern|Central) (Europe|Asia|Africa)|Australia and New Zealand Subregion|Melanesia|Micronesia|Polynesia)$/i;
/** Countries read as their parts: China as China (excluding Hong Kong and Taiwan), Hong Kong and Taiwan. */
const SPLIT_RE = /^China$/;
/** A remainder line ("Other Caribbean", "Other Eastern Asia, n.e.c."): people the table names no country for. */
const OTHER_RE = /^Other\b|\bn\.e\.c\.?/i;
const LINE_RE = new RegExp(`^${TABLE}_(\\d{3})E$`);

/** "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:" -> ["Asia", "Eastern Asia", "China"]; null when no total. */
export function pathOf(label: string): string[] | null {
  const parts = label.split("!!").map((p) => p.replace(/:$/, "").trim());
  const t = parts.findIndex((p) => /^Total$/i.test(p));
  return t < 0 ? null : parts.slice(t + 1);
}

/** "Bosnia and Herzegovina" -> "bosnia-and-herzegovina"; brackets and accents dropped. */
export const countryKey = (name: string) =>
  name
    .replace(/\([^)]*\)/g, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
/** "United Kingdom (inc. Crown Dependencies)" -> "United Kingdom". */
const cleanName = (name: string) =>
  name
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^China, excluding Hong Kong and Taiwan$/, "China")
    .trim();

export interface Line {
  /** The variable's line number, "001". */
  line: string;
  kind: "total" | "country" | "other";
  key: string;
  name: string;
  /** The continent, or "Latin America" / "Northern America" for the Americas. */
  region: string;
}
export type Labels = Record<string, { label: string }>;
type HasParts = (p: string[], i: number) => boolean;

/** Where a label's country sits in its path: the first part that is not a region, one deeper for a split country with parts. */
function countryAt(p: string[], hasParts: HasParts): number {
  const i = p.findIndex((x) => !REGION_RE.test(x));
  if (i < 0) return i;
  return SPLIT_RE.test(cleanName(p[i] ?? "")) && (p.length > i + 1 || hasParts(p, i)) ? i + 1 : i;
}

function lineOf(line: string, p: string[], hasParts: HasParts): Line | undefined {
  if (!p.length) return { line, kind: "total", key: "total", name: "Total", region: "" };
  const i = countryAt(p, hasParts);
  // A region's own line (Asia, Eastern Asia), a split country's own line, or a country's part (England): not read.
  if (i < 0 || i !== p.length - 1) return undefined;
  const region = p[0] === "Americas" ? (p[1] ?? "Americas") : (p[0] ?? "");
  const name = cleanName(p[i] ?? "");
  if (OTHER_RE.test(name)) return { line, kind: "other", key: `other-${countryKey(p[i - 1] ?? region)}`, name, region };
  return { line, kind: "country", key: countryKey(name), name, region };
}

/**
 * Which lines of the table to read: the total, each country's own line (not its parts), and each
 * region's remainder. Read together they add up to the total. `labels` is the Data API's
 * groups/B05006.json `variables`.
 */
export function linesOf(labels: Labels): Line[] {
  const all = Object.entries(labels).flatMap(([v, { label }]) => {
    const line = LINE_RE.exec(v)?.[1];
    const p = pathOf(label);
    return line !== undefined && p ? [{ line, p }] : [];
  });
  const hasParts: HasParts = (p, i) => all.some((x) => x.p.length > i + 1 && x.p[i] === p[i]);
  return all.flatMap(({ line, p }) => lineOf(line, p, hasParts) ?? []).sort((a, b) => a.line.localeCompare(b.line));
}

/** Estimate and margin; null where the Bureau publishes an annotation (negative sentinel) instead. */
export type EM = [number | null, number | null];
const num = (s: string | null | undefined): number | null => {
  if (s === undefined || s === null || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/** One geography's read of the table: each line's [E, M], keyed like Line.key. */
export type Read = Map<string, EM>;
export type Cell = string | null;
export type Rows = Cell[][];

/** A geography's id from a Data API row: the 7-digit place, 11-digit tract or 5-digit county GEOID. */
function geoIdOf(head: Cell[]): (r: Cell[]) => string {
  const st = head.indexOf("state"),
    co = head.indexOf("county"),
    tr = head.indexOf("tract"),
    pl = head.indexOf("place");
  if (st < 0 || (co < 0 && pl < 0)) throw new Error(`${TABLE}: no state, county or place column`);
  const cell = (r: Cell[], i: number) => r[i] ?? "";
  if (pl >= 0) return (r) => cell(r, st) + cell(r, pl);
  if (tr >= 0) return (r) => cell(r, st) + cell(r, co) + cell(r, tr);
  return (r) => cell(r, st) + cell(r, co);
}

/** A Data API answer (header row, then rows) to geo id -> line key -> [E, M]. */
export function parseApi(json: Rows, lines: Line[]): Map<string, Read> {
  const [head = [], ...rows] = json;
  const idOf = geoIdOf(head);
  const cols = lines.map((l) => ({
    key: l.key,
    e: head.indexOf(`${TABLE}_${l.line}E`),
    m: head.indexOf(`${TABLE}_${l.line}M`),
  }));
  const miss = cols.find((c) => c.e < 0);
  if (miss) throw new Error(`${TABLE}: no column for ${miss.key}`);
  const out = new Map<string, Read>();
  for (const r of rows) {
    const read: Read = new Map();
    for (const c of cols) {
      const v: EM = [num(r[c.e]), c.m >= 0 ? num(r[c.m]) : null];
      const prev = read.get(c.key);
      // Two remainder lines can share a key; they add.
      read.set(c.key, prev ? addEM([prev, v]) : v);
    }
    out.set(idOf(r), read);
  }
  return out;
}

/** Population (B01003) per geography from a Data API answer. */
export function parsePop(json: Rows): Map<string, EM> {
  const [head = [], ...rows] = json;
  const idOf = geoIdOf(head);
  const e = head.indexOf("B01003_001E"),
    m = head.indexOf("B01003_001M");
  return new Map(rows.map((r): [string, EM] => [idOf(r), [num(r[e]), m >= 0 ? num(r[m]) : null]]));
}

/** Sum estimates; the margin is the root of the summed squares (the Bureau's approximation). */
export function addEM(parts: EM[]): EM {
  let e: number | null = 0,
    m2: number | null = 0;
  for (const [pe, pm] of parts) {
    e = e === null || pe === null ? null : e + pe;
    m2 = m2 === null || pm === null ? null : m2 + pm ** 2;
  }
  return [e, m2 === null ? null : Math.round(Math.sqrt(m2))];
}

interface Acc {
  e: number;
  m2: number;
  nullE: boolean;
  nullM: boolean;
}
function accumulate(a: Map<string, Acc>, read: Read, w: number) {
  for (const [k, [e, m]] of read) {
    const x = a.get(k) ?? { e: 0, m2: 0, nullE: false, nullM: false };
    if (e === null) x.nullE = true;
    else x.e += e * w;
    if (m === null) x.nullM = true;
    else x.m2 += (m * w) ** 2;
    a.set(k, x);
  }
}

/** Sum reads into parents (tracts into NTAs, counties into the city), each weighted (a share of a tract). */
export function rollUp(
  rows: Map<string, Read>,
  parentOf: (id: string) => [string, number][] | undefined,
): Map<string, Read> {
  const acc = new Map<string, Map<string, Acc>>();
  for (const [id, read] of rows)
    for (const [p, w] of parentOf(id) ?? []) {
      const a = acc.get(p) ?? new Map<string, Acc>();
      acc.set(p, a);
      accumulate(a, read, w);
    }
  const out = new Map<string, Read>();
  for (const [p, a] of acc)
    out.set(
      p,
      new Map(
        [...a].map(([k, x]): [string, EM] => [
          k,
          [x.nullE ? null : Math.round(x.e), x.nullM ? null : Math.round(Math.sqrt(x.m2))],
        ]),
      ),
    );
  return out;
}

/** How far the countries and remainders fall short of (or over) the total, as a share of it. */
export function closure(read: Read, lines: Line[]): number {
  const total = read.get("total")?.[0] ?? 0;
  if (total <= 0) return 0;
  const keys = new Set(lines.filter((l) => l.kind !== "total").map((l) => l.key));
  const parts = [...keys].reduce((a, k) => a + (read.get(k)?.[0] ?? 0), 0);
  return Math.abs(parts - total) / total;
}

/** A place in the set file: population and foreign-born [E, M], and each country with anyone: index -> [E, M]. */
export interface PlaceRow {
  pop: EM;
  fb: EM;
  c: Record<string, EM>;
}

export function placeRow(
  read: Read | undefined,
  pop: EM | undefined,
  index: Map<string, number>,
): PlaceRow | undefined {
  if (!read) return undefined;
  const c: Record<string, EM> = {};
  for (const [k, v] of read) {
    const i = index.get(k);
    if (i !== undefined && v[0] !== null && v[0] > 0) c[i] = v;
  }
  return { pop: pop ?? [null, null], fb: read.get("total") ?? [null, null], c };
}

export const isRows = (u: unknown): u is Rows =>
  Array.isArray(u) && u.every((r) => Array.isArray(r) && r.every((c) => c === null || typeof c === "string"));
export const isLabels = (u: unknown): u is { variables: Labels } =>
  typeof u === "object" && u !== null && "variables" in u && typeof u.variables === "object" && u.variables !== null;
