// Hate crimes by precinct (the precincts set's `hate` counts, from NYPD's confirmed hate crime
// complaints): counts by precinct, year and bias motive, never a victim, suspect or address. A search
// names a motive in everyday words ("anti-Asian", "antisemitic", "anti-gay"); the set keys motives by
// NYPD's own words ("asian", "jewish", "male-homosexual-gay"), so a group matches every key holding
// one of its words. Pure, so the panel and tests share it.
import type { EntityRef, Query } from "@bludhaven/schema";
import type { PrecinctSet } from "./precincts";

/** Everyday words for a motive, and the words of NYPD's motive keys each one covers. */
export const BIAS: readonly { id: string; re: RegExp; keys: readonly string[] }[] = [
  {
    id: "asian",
    re: /\b(asians?|aapi|chinese|korean|japanese|filipino|vietnamese|asi[aá]tic[oa]s?)\b/i,
    keys: ["asian"],
  },
  { id: "jewish", re: /\b(jew(s|ish)?|anti-?semit\w*|jud[ií]\w*)\b/i, keys: ["jewish"] },
  { id: "black", re: /\b(black|african american|negr[oa]s?)\b/i, keys: ["black"] },
  { id: "hispanic", re: /\b(hispanic|latin[oaex]s?|latine|hispan[oa]s?)\b/i, keys: ["hispanic"] },
  { id: "muslim", re: /\b(muslims?|islam\w*|musulman\w*)\b/i, keys: ["muslim"] },
  { id: "arab", re: /\b(arabs?|[aá]rabes?)\b/i, keys: ["arab"] },
  { id: "white", re: /\b(white|blanc[oa]s?)\b/i, keys: ["white"] },
  {
    id: "lgbtq",
    re: /\b(lgbt\w*|gays?|lesbians?|queer|trans|transgender|homophob\w*|transphob\w*|homosexual\w*)\b/i,
    keys: ["homosexual", "lgbt", "transgender", "gender", "gay", "lesbian", "bisexual"],
  },
  {
    id: "religion",
    re: /\b(religio\w*|catholic\w*|christian\w*|sikhs?|hindus?|buddhists?)\b/i,
    keys: [
      "religious",
      "religion",
      "catholic",
      "protestant",
      "sikh",
      "hindu",
      "buddhist",
      "christian",
      "jehovahs",
      "orthodox",
      "mormon",
    ],
  },
];

/** "Hate crimes", "bias attacks", "anti-Asian attacks", "antisemitic incidents", "crímenes de odio". */
export const HATE_RE =
  /\b(hate[ -]?(crimes?|incidents?|attacks?|violence|cases?|motivated)|bias(ed)?[ -](crimes?|incidents?|attacks?|motivated)|anti-?[a-z]+ (hate|attacks?|crimes?|incidents?|violence|assaults?)|antisemit\w*|anti-?semit\w*|(cr[ií]menes|delitos|ataques|incidentes) de odio|(attacks?|crimes?|violence|incidents?|assaults?) (against|on) (asians?|asian americans|jews|jewish people|black people|muslims|arabs|latinos|hispanics|gay people|lgbtq? people|trans people))\b/i;

/** NYPD's motive as it reads in a list: "Anti-Lgbt (Mixed Group)" is "Anti-LGBT (mixed group)", "60 Yrs And Older" "60 years and older". */
export function motiveLabel(raw: string): string {
  return raw
    .replace(/\b(Lgbt\w*)\b/gi, (w) => w.toUpperCase())
    .replace(/\bYrs\b/gi, "years")
    .replace(/(?<=\S) ([A-Z][a-z]+)/g, (_, w: string) => ` ${w.toLowerCase()}`)
    .replace(/\(([A-Z])/g, (_, c: string) => `(${c.toLowerCase()}`);
}

/** Whether a search asks about hate crimes. */
export const hateAsked = (q: string) => HATE_RE.test(q);

/** The motive asked for ("asian"), or undefined for hate crimes of every kind. */
export function biasAsked(q: string): string | undefined {
  return BIAS.find((b) => b.re.test(q))?.id;
}

/** "Anti-Asian hate crimes", "hate crimes in Flushing": the precincts set's hate counts, for one motive or all, citywide or for a borough or neighborhoods. */
export function hateQuery(q: string, entities: EntityRef[] = []): Query | undefined {
  if (!hateAsked(q)) return undefined;
  const bias = biasAsked(q);
  return {
    op: "rank",
    entities,
    time: { kind: "latest" },
    norm: { kind: "per", denominator: "residents" },
    measures: [{ dataset: "precincts", cat: bias ? `hate_${bias}` : "hate" }],
  };
}

/** The set's motive keys a group covers; every key for no group. */
export function keysOf(set: Pick<PrecinctSet, "counts">, bias: string | undefined): string[] {
  const all = new Set<string>();
  for (const byYear of Object.values(set.counts.hate ?? {}))
    for (const v of Object.values(byYear)) if (typeof v === "object") for (const k of Object.keys(v)) all.add(k);
  if (!bias) return [...all];
  const words = BIAS.find((b) => b.id === bias)?.keys ?? [bias];
  return [...all].filter((k) => k.split("-").some((w) => words.includes(w)));
}

const sum = (v: number | Record<string, number> | undefined, keys: readonly string[]) =>
  v == null || typeof v === "number" ? 0 : keys.reduce((a, k) => a + (v[k] ?? 0), 0);

/** The years on file, oldest first, and the latest one in full (the current year is partial). */
export function hateYears(set: Pick<PrecinctSet, "counts">, now = new Date()): { years: number[]; last?: number } {
  const ys = new Set<number>();
  for (const byYear of Object.values(set.counts.hate ?? {})) for (const y of Object.keys(byYear)) ys.add(Number(y));
  const years = [...ys].sort((a, b) => a - b);
  return { years, last: years.filter((y) => y < now.getFullYear()).at(-1) };
}

/** The city's count each year, for the motive's keys. */
export function cityByYear(
  set: Pick<PrecinctSet, "counts">,
  keys: readonly string[],
  years: readonly number[],
): { year: number; n: number }[] {
  return years.map((year) => ({
    year,
    n: Object.values(set.counts.hate ?? {}).reduce((a, byYear) => a + sum(byYear[String(year)], keys), 0),
  }));
}

/** Every motive's citywide count in a year, most first. */
export function byMotive(set: Pick<PrecinctSet, "counts">, year: number): { key: string; n: number }[] {
  const out = new Map<string, number>();
  for (const byYear of Object.values(set.counts.hate ?? {})) {
    const v = byYear[String(year)];
    if (v && typeof v === "object") for (const [k, n] of Object.entries(v)) out.set(k, (out.get(k) ?? 0) + n);
  }
  return [...out].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n);
}

export interface HateRow {
  id: string;
  n: number;
  residents: number;
  per100k: number;
}
/**
 * Precincts by count over the years given, with the rate per 100,000 residents beside. Counts are
 * small, so the order is by count: a rate on two or three incidents swings on one more, and a
 * precinct with few residents (Midtown, the Financial District) reads high per resident on crimes
 * against people who don't live there. Precincts under `min` incidents aren't listed.
 */
export function rankHate(
  set: Pick<PrecinctSet, "counts" | "tract_pct">,
  residentsOfTract: (geoid: string) => number | null,
  keys: readonly string[],
  years: readonly number[],
  min = 3,
): HateRow[] {
  const res = new Map<string, number>();
  for (const [t, p] of Object.entries(set.tract_pct)) res.set(p, (res.get(p) ?? 0) + (residentsOfTract(t) ?? 0));
  const out: HateRow[] = [];
  for (const [id, byYear] of Object.entries(set.counts.hate ?? {})) {
    const n = years.reduce((a, y) => a + sum(byYear[String(y)], keys), 0);
    if (n < min) continue;
    const r = res.get(id) ?? 0;
    out.push({ id, n, residents: r, per100k: r ? Math.round((n * 1_000_000) / r / years.length) / 10 : 0 });
  }
  return out.sort((a, b) => b.n - a.n || b.per100k - a.per100k);
}

/** The precincts holding a place's tracts, by how many of its tracts each holds. */
export function precinctsOf(set: Pick<PrecinctSet, "tract_pct">, tracts: readonly string[]): string[] {
  const n = new Map<string, number>();
  for (const t of tracts) {
    const p = set.tract_pct[t];
    if (p) n.set(p, (n.get(p) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([p]) => p);
}
