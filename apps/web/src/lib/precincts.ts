// Ranks of NYPD precincts (usefulness Q29): the precincts set counts complaints, arrests and
// shootings by the precinct NYPD records, and maps each 2020 tract to a precinct, so residents (ACS)
// sum to a precinct. Pure, so the panel and tests share it.

export interface PrecinctSet {
  precincts: Record<string, [lon: number, lat: number, bbox: number[]]>;
  counts: Record<string, Record<string, Record<string, number | Record<string, number>>>>;
  tract_pct: Record<string, string>;
  /** hate: motive key -> NYPD's words ("asian" -> "Anti-Asian"). */
  cat_labels?: Record<string, Record<string, string>>;
}
export interface PrecinctRow { id: string; n: number; residents: number; per1000: number }

const total = (v: number | Record<string, number> | undefined, cat?: string) =>
  v == null ? 0 : typeof v === "number" ? v : cat ? (v[cat] ?? 0) : Object.values(v).reduce((a, b) => a + b, 0);

/** The latest full year a measure has (the current year is partial). */
export function latestYear(set: PrecinctSet, measure: string, now = new Date()): number | undefined {
  const ys = new Set<number>();
  for (const byYear of Object.values(set.counts[measure] ?? {})) for (const y of Object.keys(byYear)) ys.add(Number(y));
  return [...ys].filter((y) => y < now.getFullYear()).sort((a, b) => b - a)[0];
}

/** Each precinct's count and rate per 1,000 residents, highest first (weighed toward the city's rate); tiny precincts (Central Park) left out. */
export function rankPrecincts(set: PrecinctSet, residentsOfTract: (geoid: string) => number | null, measure: string, year: number, cat?: string, minResidents = 5000): PrecinctRow[] {
  const res = new Map<string, number>();
  for (const [t, p] of Object.entries(set.tract_pct)) res.set(p, (res.get(p) ?? 0) + (residentsOfTract(t) ?? 0));
  const out: PrecinctRow[] = [];
  for (const [id, byYear] of Object.entries(set.counts[measure] ?? {})) {
    const n = total(byYear[String(year)], cat), r = res.get(id) ?? 0;
    if (r < minResidents) continue;
    out.push({ id, n, residents: r, per1000: Math.round((n * 10000) / r) / 10 });
  }
  // Ordered by the rate the list shows, so the order reads as sorted (Ask audit); tiny precincts are out above.
  return out.sort((a, b) => b.per1000 - a.per1000 || b.n - a.n);
}

/** "75th Precinct". */
export function precinctName(id: string): string {
  const n = Number(id), t = n % 100;
  const suf = t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${suf} Precinct`;
}

/**
 * Precincts where jobs outnumber residents by `ratio` or more (Midtown South, the Financial District)
 * set apart from a per-resident rank: their rate counts workers and visitors, not the risk to the
 * people who live there (QA, Re-test 63). Jobs are summed from the tracts in each precinct.
 */
export function setApartBusy<T extends PrecinctRow>(
  rows: readonly T[], set: PrecinctSet, jobsOfTract: (geoid: string) => number | null | undefined, ratio: number,
): { kept: T[]; busy: (T & { jobs: number })[] } {
  const jobs = new Map<string, number>();
  for (const [t, p] of Object.entries(set.tract_pct)) jobs.set(p, (jobs.get(p) ?? 0) + (jobsOfTract(t) ?? 0));
  const kept: T[] = [], busy: (T & { jobs: number })[] = [];
  for (const r of rows) {
    const j = (jobs.get(r.id) ?? 0) / r.residents;
    if (j >= ratio) busy.push({ ...r, jobs: j });
    else kept.push(r);
  }
  return { kept, busy };
}

/** Each tract colored by its precinct's rate, for the precincts listed. */
export function tractValues(set: PrecinctSet, rows: readonly PrecinctRow[]): Record<string, number> {
  const by = new Map(rows.map((r) => [r.id, r.per1000]));
  const out: Record<string, number> = {};
  for (const [t, p] of Object.entries(set.tract_pct)) {
    const v = by.get(p);
    if (v != null) out[t] = v;
  }
  return out;
}
