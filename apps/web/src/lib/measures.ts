// Several measures in one place (ADR 0025): "pull up Bed-Stuy, add bedbugs, rats and HPD
// violations, and see whether they show up in the same spots". Each measure is a rate per 1,000
// homes or residents in each of the place's tracts over the last full years; each pair is compared
// tract by tract (Spearman, with its interval) and said in plain words that never claim a cause.
// Pure, so the maps, the line chart, the cards and the tests always agree.
import { domainOfId, LAYER_INFO } from "@bludhaven/catalog";
import type { Preset, PresetMeasure } from "@bludhaven/catalog/presets";
import type { LayerId, MeasureRef, Query } from "@bludhaven/schema";
import { corrWords, rhoInterval, spearman } from "./join";

/** Years pooled for the tract rates: one year of a rare record is mostly noise. */
export const SPAN_YEARS = 3;
/** Fewer records than this in the place, over the span, and a measure is too thin to line up. */
export const MIN_RECORDS = 30;
/** More than this share of tracts with none, and ranks are mostly ties at zero. */
export const MAX_ZERO_SHARE = 0.5;
/** At most this many measures side by side (C11 relate). */
export const MAX_MEASURES = 4;

export interface MeasureDef {
  ref: MeasureRef;
  /** "Failed rat inspections". */
  label: string;
  per: "homes" | "residents";
  note?: string;
}

/** The measures a person can add: the "Choosing a home" preset's area counts with a rate. */
export const pickableOf = (presets: Record<string, Preset>): MeasureDef[] =>
  (presets.home?.groups ?? []).flatMap((g) =>
    g.measures.flatMap((m: PresetMeasure) =>
      m.dataset && m.denominator !== "none"
        ? [
            {
              ref: m.cat ? { dataset: m.dataset, cat: m.cat } : { dataset: m.dataset },
              label: m.label,
              per: m.denominator,
              ...(m.note ? { note: m.note } : {}),
            },
          ]
        : [],
    ),
  );

let pickable: Promise<MeasureDef[]> | undefined;
/**
 * The pickable measures, read on demand. A static import of the presets from this lazy chunk makes
 * the bundler split the first view into many small chunks (about 4 KB more gzip on every route),
 * because the /compare route reads them too.
 */
export const loadPickable = () =>
  (pickable ??= import("@bludhaven/catalog/presets").then((m) => pickableOf(m.PRESETS)));

export const refKey = (r: MeasureRef) => (r.cat ? `${r.dataset}.${r.cat}` : r.dataset);

/** A measure's words and denominator: the preset's, else the dataset's name per 1,000 residents. */
export function defOf(ref: MeasureRef, pickable: readonly MeasureDef[] = []): MeasureDef {
  const k = refKey(ref);
  const hit = pickable.find((m) => refKey(m.ref) === k);
  if (hit) return hit;
  const info = LAYER_INFO[ref.dataset as LayerId];
  const d = domainOfId(ref.dataset);
  const housing = d === "housing" || d === "buildings";
  return {
    ref,
    label: `${info?.name ?? ref.dataset}${ref.cat ? ` (${ref.cat.replace(/[-_.]/g, " ")})` : ""}`,
    per: housing ? "homes" : "residents",
  };
}

/** The query for a place's measures: per its own denominators, the last full years. */
export const relateQuery = (refs: readonly MeasureRef[]): Query => ({
  op: "relate",
  entities: [],
  measures: refs.slice(0, MAX_MEASURES).map((r) => ({ ...r })),
  time: { kind: "latest" },
  norm: { kind: "per", denominator: "homes" },
});

export interface TractValue {
  id: string;
  count: number;
  rate: number | null;
}
export interface MeasureSeries {
  def: MeasureDef;
  /** Each of the place's tracts: records over the span and the yearly rate per 1,000. */
  tracts: TractValue[];
  /** The place's yearly rate per 1,000 and the city's, every full year. */
  years: number[];
  here: (number | null)[];
  city: (number | null)[];
  /** The span the tract rates pool. */
  from: number;
  to: number;
  /** Records in the place over the span, and how many tracts had none. */
  total: number;
  zeros: number;
  /** Too thin to compare: say so instead of ranking ties at zero. */
  few: boolean;
  /** Counts are stored rounded (a cube scale above 1), so a zero means "almost none". */
  coarse?: boolean;
  /** The same rates over every tract in the place's borough, for "across Brooklyn". */
  wide?: { name: string; tracts: TractValue[] };
}

/** Rate per 1,000 a year over `years` years; null when the denominator is too small to carry one. */
export const ratePer = (count: number, den: number | null | undefined, years: number, min: number) =>
  den == null || den < min ? null : (count * 1000) / den / years;

/** Whether a measure's records in the place are too few to line up against another. */
export function tooFew(tracts: readonly TractValue[]): { total: number; zeros: number; few: boolean } {
  const total = tracts.reduce((s, t) => s + t.count, 0);
  const zeros = tracts.filter((t) => t.count === 0).length;
  return { total, zeros, few: total < MIN_RECORDS || (tracts.length > 0 && zeros / tracts.length > MAX_ZERO_SHARE) };
}

export type PairKind = "few" | "link" | "maybe" | "none";
export interface Pair {
  a: MeasureSeries;
  b: MeasureSeries;
  kind: PairKind;
  rho: number | null;
  interval?: [number, number];
  n: number;
  /** "Maybe a slight link" */
  tag: string;
  /** One or two plain sentences. */
  words: string;
  points: { id: string; x: number; y: number }[];
}

const strength = (r: number) => {
  const a = Math.abs(r);
  return a < 0.3 ? "slight" : a < 0.5 ? "moderate" : a < 0.7 ? "strong" : "very strong";
};

/** Two measures compared tract by tract, in words a first-time visitor can read. */
export function comparePair(a: MeasureSeries, b: MeasureSeries, place: string): Pair {
  const points = a.tracts.flatMap((t, i) => {
    const u = b.tracts[i];
    return t.rate != null && u && u.id === t.id && u.rate != null ? [{ id: t.id, x: t.rate, y: u.rate }] : [];
  });
  const n = points.length;
  const A = lower(a.def.label),
    B = lower(b.def.label);
  const thin = a.few ? a : b.few ? b : undefined;
  if (thin) {
    const other = thin === a ? B : A;
    const yrs = `${thin.to - thin.from + 1} years`;
    const words =
      thin.total < MIN_RECORDS
        ? `${thin.def.label}: only ${thin.total.toLocaleString("en-US")} in ${place} over ${yrs}. That is too few to line up against ${other}.`
        : `${thin.def.label} are spread too thin here: ${thin.zeros} of ${place}'s ${thin.tracts.length} tracts had ${thin.coarse ? "almost none" : "none"} over ${yrs} (${thin.total.toLocaleString("en-US")} in all). That is too few to line up tract by tract against ${other}.`;
    return { a, b, kind: "few", rho: null, n, points, tag: "Too few to tell", words };
  }
  const rho = spearman(
    points.map((p) => p.x),
    points.map((p) => p.y),
  );
  if (rho == null)
    return {
      a,
      b,
      kind: "few",
      rho: null,
      n,
      points,
      tag: "Too few to tell",
      words: `${place} has too few tracts with both numbers to compare them.`,
    };
  const interval = rhoInterval(rho, n);
  // Clear only when the interval stays off zero by a margin: an edge case reads as "maybe".
  const clear = !!interval && (interval[0] > CLEAR_MARGIN || interval[1] < -CLEAR_MARGIN);
  const up = rho > 0;
  const tend = `Tracts with more ${A} ${up ? "also tend to have more" : "tend to have fewer"} ${B}`;
  const wide = wider(a, b);
  const also = wide
    ? ` Across all of ${wide.name} (${wide.n.toLocaleString("en-US")} tracts) the link is ${Math.abs(wide.rho) < 0.1 ? "unclear" : strength(wide.rho)} (${wide.rho.toFixed(2)}).`
    : "";
  if (clear)
    return {
      a,
      b,
      kind: "link",
      rho,
      interval,
      n,
      points,
      tag: `${cap(strength(rho))} link`,
      words: `${tend}, ${strength(rho) === "slight" ? "slightly" : strength(rho) === "moderate" ? "moderately" : "strongly"} (${corrWords(rho)}, over ${n} tracts).${also}`,
    };
  if (Math.abs(rho) >= 0.1)
    return {
      a,
      b,
      kind: "maybe",
      rho,
      interval,
      n,
      points,
      tag: "Maybe a link",
      words: `${tend}, but with ${n} tracts this could still be chance (${rho.toFixed(2)}).${also}`,
    };
  return {
    a,
    b,
    kind: "none",
    rho,
    interval,
    n,
    points,
    tag: "No clear pattern",
    words: `Tracts with more ${A} don't have clearly more or fewer ${B} (${rho.toFixed(2)} over ${n} tracts).${also}`,
  };
}

/** How far off zero a rank interval must stay to call the link clear. */
export const CLEAR_MARGIN = 0.05;
const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

/** The pair over the whole borough, when both measures carry it. */
function wider(a: MeasureSeries, b: MeasureSeries): { name: string; n: number; rho: number } | undefined {
  if (!a.wide || !b.wide || a.wide.name !== b.wide.name) return undefined;
  const by = new Map(b.wide.tracts.map((t) => [t.id, t.rate]));
  const xs: number[] = [],
    ys: number[] = [];
  for (const t of a.wide.tracts) {
    const y = by.get(t.id);
    if (t.rate != null && y != null) {
      xs.push(t.rate);
      ys.push(y);
    }
  }
  const rho = spearman(xs, ys);
  return rho == null ? undefined : { name: a.wide.name, n: xs.length, rho };
}

/** A measure's name inside a sentence: "failed rat inspections", but "HPD violations". */
export const lower = (s: string) => (/^[A-Z]{2,}/.test(s) ? s : s[0]!.toLowerCase() + s.slice(1));

/** Every pair of measures, in the order they were added. */
export function pairsOf(ms: readonly MeasureSeries[], place: string): Pair[] {
  const out: Pair[] = [];
  for (let i = 0; i < ms.length; i++)
    for (let j = i + 1; j < ms.length; j++) out.push(comparePair(ms[i]!, ms[j]!, place));
  return out;
}

/**
 * Each measure's place line as an index (its first year with a fair base = 100), on shared years,
 * so counts of very different sizes share one chart. A measure too thin to read gets no line.
 */
export function indexed(ms: readonly MeasureSeries[]): {
  years: number[];
  lines: { def: MeasureDef; values: (number | null)[]; base: number }[];
} {
  const first = Math.max(...ms.map((m) => m.years[0] ?? Infinity));
  const last = Math.min(...ms.map((m) => m.years[m.years.length - 1] ?? -Infinity));
  if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first) return { years: [], lines: [] };
  const years: number[] = [];
  for (let y = first; y <= last; y++) years.push(y);
  // A line needs enough records to be more than noise; its base is its first year with a fair share
  // of its typical level (bedbug filings began late in 2018, so 2018 would make every later year huge).
  const lines = ms
    .filter((m) => m.total >= MIN_RECORDS)
    .flatMap((m) => {
      const at = (y: number) => m.here[m.years.indexOf(y)] ?? null;
      const vals = years.map(at);
      const sorted = vals.filter((v): v is number => v != null).sort((a, b) => a - b);
      const typical = sorted[sorted.length >> 1] ?? 0;
      const bi = vals.findIndex((v) => v != null && v > 0 && v >= typical / 4);
      if (bi < 0) return [];
      const base = vals[bi]!;
      return [
        { def: m.def, base: years[bi]!, values: vals.map((v, i) => (v == null || i < bi ? null : (v / base) * 100)) },
      ];
    });
  return { years, lines };
}

/** How a line moved from its base year to the last: "rose about 1.4 times", "about level". */
export function moved(values: readonly (number | null)[]): string {
  const xs = values.filter((v): v is number => v != null);
  if (xs.length < 2) return "too few years to say";
  const r = xs[xs.length - 1]! / 100;
  if (r >= 1.25) return `rose about ${r >= 2 ? `${Math.round(r * 10) / 10} times` : `${Math.round((r - 1) * 100)}%`}`;
  if (r <= 0.8) return `fell about ${Math.round((1 - r) * 100)}%`;
  return "stayed about level";
}
