// Restaurants by cuisine, per ZIP, neighborhood (NTA) and borough: one per restaurant, by the
// cuisine DOHMH lists on its latest inspection. Only restaurants inspected within OPEN_MONTHS of the
// source's date are counted: the source keeps about three years of inspections, so a restaurant that
// closed two years ago is still in it, while every open one is inspected at least once a year.
// Written beside the restaurant lists as cuisines.json (apps/web/src/lib/cuisines reads it).

/** How recent a restaurant's latest inspection must be for it to count as open. */
export const OPEN_MONTHS = 18;
/** DOHMH's catch-alls, not cuisines. */
const NOT_A_CUISINE = /^(not listed|n\/a|other)/i;

export interface CuisineRow {
  cuisine: unknown;
  zip: unknown;
  nta: unknown;
  inspected: string;
}

/** The counts file: cuisine labels most common first, and per place a count for each (trailing zeros cut). */
export interface CuisinesFile {
  v: 1;
  as_of: string;
  since: string;
  cuisines: string[];
  city: number[];
  borough: Record<string, number[]>;
  nta: Record<string, number[]>;
  zip: Record<string, number[]>;
  /** ZIP -> the borough (county FIPS) most of its restaurants are in. */
  zip_boro: Record<string, string>;
  /** ZIP -> the neighborhood (NTA) most of its restaurants are in, to name it by. */
  zip_nta: Record<string, string>;
}

/** NTA code prefix -> county FIPS. */
const BORO_OF_NTA: Record<string, string> = { MN: "36061", BX: "36005", BK: "36047", QN: "36081", SI: "36085" };

/** The date OPEN_MONTHS before `asOf` (YYYY-MM-DD). */
export function openSince(asOf: string, months = OPEN_MONTHS): string {
  const d = new Date(`${asOf}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

const bump = (m: Map<string, Map<string, number>>, k: string, v: string) => {
  const c = m.get(k) ?? new Map<string, number>();
  c.set(v, (c.get(v) ?? 0) + 1);
  m.set(k, c);
};
const most = (c: Map<string, number>) => [...c].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "";
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function cuisineCounts(rows: readonly CuisineRow[], asOf: string): CuisinesFile {
  const since = openSince(asOf);
  const open = rows.filter(
    (r) => r.inspected >= since && str(r.cuisine) !== null && !NOT_A_CUISINE.test(String(r.cuisine)),
  );
  const total = new Map<string, number>();
  for (const r of open) total.set(String(r.cuisine).trim(), (total.get(String(r.cuisine).trim()) ?? 0) + 1);
  const cuisines = [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
  const at = new Map(cuisines.map((c, i) => [c, i]));
  const tally = (m: Record<string, number[]>, k: string | null, i: number) => {
    if (!k) return;
    const a = (m[k] ??= []);
    while (a.length <= i) a.push(0);
    a[i] = (a[i] ?? 0) + 1;
  };
  const out: CuisinesFile = {
    v: 1,
    as_of: asOf,
    since,
    cuisines,
    city: cuisines.map((c) => total.get(c) ?? 0),
    borough: {},
    nta: {},
    zip: {},
    zip_boro: {},
    zip_nta: {},
  };
  const zipBoros = new Map<string, Map<string, number>>();
  const zipNtas = new Map<string, Map<string, number>>();
  for (const r of open) {
    const i = at.get(String(r.cuisine).trim()) ?? 0;
    const nta = str(r.nta);
    const zip = str(r.zip);
    const boro = nta ? (BORO_OF_NTA[nta.slice(0, 2)] ?? null) : null;
    tally(out.nta, nta, i);
    tally(out.zip, zip, i);
    tally(out.borough, boro, i);
    if (zip && boro && nta) {
      bump(zipBoros, zip, boro);
      bump(zipNtas, zip, nta);
    }
  }
  for (const [zip, b] of zipBoros) out.zip_boro[zip] = most(b);
  for (const [zip, n] of zipNtas) out.zip_nta[zip] = most(n);
  return out;
}
