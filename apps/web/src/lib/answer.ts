// Generative answers (Ask plan, "How answers render"): every answer is laid out from a small typed
// set of components, chosen from the view the answer opens, never from free text. A model only
// fills a checked form; the shape of the answer follows that form, and every number here is
// computed in the browser from the data the map draws.
import { count, pct, usd, parseSearch, serializeSearch, type AskAnswer, type ViewSearch } from "@bludhaven/schema";
import type { Places } from "./data";
import type { EventFrame } from "./eventFrame";
import { countWords } from "./lowerName";

export { countWords };
import { median, metricOf, quantile } from "./stats";
import type { Frame, Resolved } from "./view";

/**
 * figure: one key number set against the city (and the borough, for a neighborhood).
 * podium: the leaders of a superlative question, linked to the outlined tracts on the map.
 * delta: a change over time, then against now, for the place and the city.
 * split: two groups of tracts side by side (near and away from NYCHA, inside and outside).
 * trend: a dataset's count year by year for the place, the city's shape beside it, and a lasting
 *   change in level marked only when it is larger than the year-to-year noise.
 * scatter: two measures area by area ("evictions vs rent change"), placed by rank, with the rank
 *   correlation in words.
 * compare: two to four places side by side, with the gap between the highest and lowest and
 *   whether it is larger than the margin of error (rent) or counting noise (counts).
 * closest: no view; the nearest data we have, as views that open at once.
 */
export const LAYOUTS = ["figure", "podium", "delta", "trend", "compare", "split", "scatter", "closest"] as const;
export type Layout = (typeof LAYOUTS)[number];

export function layoutOf(a: Pick<AskAnswer, "search" | "refusal">): Layout {
  if (a.refusal || !Object.keys(a.search).length) return "closest";
  const s = parseSearch(a.search);
  if (s.steps.some((x) => x.kind === "where" && x.cmp === "vs")) return "scatter";
  if (s.steps.some((x) => x.kind === "measure" || x.kind === "where")) return "split";
  if (s.sel.filter((x) => !x.startsWith("nycha:")).length >= 2) return "compare";
  if (s.rank) return "podium";
  if (s.layers.includes("rent") && s.lens === "change") return "delta";
  // A dataset asked over time ("evictions in Bushwick since 2019") reads year by year.
  if (!s.layers.includes("rent") && s.from != null) return "trend";
  return "figure";
}

export interface Ref {
  label: string;
  value: number;
}

export interface FigureData {
  kind: "figure";
  /** The answer's own number: the typical tract (rent) or the total (a count). */
  value: number;
  unit: "usd" | "pct" | "count";
  label: string;
  refs: Ref[];
  /** The city's spread (5th to 95th percentile tract) and where this answer sits in it. */
  range?: { lo: number; hi: number; mid: number; mine?: [number, number] };
  /** A count's share of the city's total, 0 to 1. */
  share?: number;
  areas: number;
  /** What `areas` counts: "Tracts", "Neighborhoods" or "ZIPs". */
  areaWord: string;
}

export interface PodiumData {
  kind: "podium";
  unit: "usd" | "pct" | "count" | "rate";
  rows: { id: string; name: string; sub: string; value: number; n?: number; capped?: boolean }[];
  /** How many of the ranked areas are tied at the source's cap (a top-coded median): none outranks another. */
  capped?: number;
  /** For a rate: per 1,000 of what, and what the count beside it counts. */
  per?: { of: "residents" | "homes"; unit: string };
  /** Places left out of the ranking because their rate dwarfs every other's: likely repeat reports from one spot. */
  apart?: { id: string; name: string; value: number; n: number }[];
  /** Each row's census mix in one line, when the question asked about the people there. */
  mix?: Record<string, string>;
  more: number;
  dir: "top" | "bottom";
}

export interface DeltaData {
  kind: "delta";
  from: string;
  to: string;
  /** Typical tract then and now, and its median change; the city's change to read it against. */
  place: { name: string; before: number; now: number; change: number };
  city?: { before: number; now: number; change: number };
  /** Share of tracts whose change is larger than its margin of error. */
  clear: number;
  areas: number;
  /** The typical tract each year here and in the city, for the line between the two ends. */
  series?: { years: number[]; place: (number | null)[]; city: (number | null)[]; from: number; to: number };
}

export interface SplitData {
  kind: "split";
  unit: "usd" | "pct";
  groups: { label: string; value: number; n: number }[];
}

export interface ScatterData {
  kind: "scatter";
  /** Each area placed by its percentile rank on both measures (0 to 1), with its raw values. */
  points: { id: string; name: string; x: number; y: number; a: number; b: number }[];
  /** y is the primary (it colors the map), x the second dataset. */
  yLabel: string;
  xLabel: string;
  yUnit: "usd" | "pct" | "count";
  xUnit: "usd" | "pct" | "count";
  rho: number | null;
  level: "tract" | "nta" | "zip";
}

export interface Shift {
  /** The first year of the new level. */
  year: number;
  before: number;
  after: number;
  ratio: number;
  /** The city's own ratio across the same years, when the answer is about a place. */
  cityRatio?: number;
}

export interface TrendData {
  kind: "trend";
  label: string;
  name: string;
  years: number[];
  place: (number | null)[];
  /** The city's totals, only when the answer is about a place. */
  city?: (number | null)[];
  /** The current year, counted to date: drawn hollow, never part of a change or a shift. */
  partial?: number;
  from: { year: number; value: number };
  to: { year: number; value: number };
  change: { pct: number; clear: boolean };
  cityChange?: number;
  shift?: Shift;
}

export interface CompareData {
  kind: "compare";
  unit: "usd" | "pct" | "count";
  /** In the order asked. `n` is how many areas of the map's level the value comes from. */
  rows: { id: string; name: string; value: number; n: number }[];
  /** The city's typical area (rent) or total (counts), for scale. */
  city?: number;
  /** The highest against the lowest. `clear` is null when no margin is known (a median of many tracts). */
  gap?: { hi: string; lo: string; by: number; clear: boolean | null };
  /** Places asked about with no estimate here (a withheld or capped median): named, never a blank bar (QA-168). */
  missing?: string[];
  areaWord: string;
}

export type BodyData = FigureData | PodiumData | DeltaData | TrendData | CompareData | SplitData | ScatterData;

/** Each year's total for the areas in `within` (every area when undefined) and for the city. */
export function yearlyTotals(
  cube: { years: { year: number; value: ArrayLike<number> }[] },
  ids: string[],
  within: Set<string> | undefined,
  scale: number,
  none: number,
) {
  const years: number[] = [],
    place: (number | null)[] = [],
    city: (number | null)[] = [];
  for (const y of cube.years) {
    let p = 0,
      c = 0,
      n = 0;
    for (let i = 0; i < ids.length; i++) {
      const v = y.value[i]!;
      if (v === none) continue;
      n++;
      c += v;
      if (!within || within.has(ids[i]!)) p += v;
    }
    years.push(y.year);
    place.push(n ? p * scale : null);
    city.push(n ? c * scale : null);
  }
  return { years, place, city };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs: number[], m: number) => xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, xs.length - 1);

/**
 * The one split of a yearly count series into "before" and "after" (three years or more on each
 * side) that best separates the two levels. It is kept only when the gap is at least 3 standard
 * errors, using each side's own year-to-year spread and never less than counting noise (a count's
 * variance is at least its mean), and when the new level is at least 1.3 times the old, or under
 * 1 / 1.3. With ten or so candidate splits a lower bar would mark chance; most series get nothing.
 */
export function levelShift(years: number[], values: (number | null)[]): Omit<Shift, "cityRatio"> | undefined {
  const pts = years.map((y, i) => [y, values[i]] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 6) return undefined;
  let best: { k: number; t: number } | undefined;
  for (let k = 3; k <= pts.length - 3; k++) {
    const a = pts.slice(0, k).map((p) => p[1]),
      b = pts.slice(k).map((p) => p[1]);
    const ma = mean(a),
      mb = mean(b);
    const se = Math.sqrt(Math.max(variance(a, ma), ma) / a.length + Math.max(variance(b, mb), mb) / b.length);
    const t = se > 0 ? Math.abs(mb - ma) / se : 0;
    if (!best || t > best.t) best = { k, t };
  }
  if (!best || best.t < 3) return undefined;
  const before = mean(pts.slice(0, best.k).map((p) => p[1])),
    after = mean(pts.slice(best.k).map((p) => p[1]));
  if (before <= 0) return undefined;
  // A dip that came back (or a spike that faded) is not a new level: the ends must sit on their sides.
  const first = pts[0]![1],
    last = pts[pts.length - 1]![1];
  if (Math.abs(last - after) >= Math.abs(last - before) || Math.abs(first - before) >= Math.abs(first - after))
    return undefined;
  const ratio = after / before;
  if (ratio < 1.3 && ratio > 1 / 1.3) return undefined;
  return { year: pts[best.k]![0], before, after, ratio };
}

/** A level against the one before it: "2.4 times", or "38% lower" when it fell. */
const times = (r: number) => (r >= 1 ? `${r.toFixed(1)} times` : `${Math.round((1 - r) * 100)}% below`);

/** In words, what the shift says, what the city did over the same years, and what it may not mean. */
export function shiftWords(d: TrendData): string {
  const sh = d.shift;
  if (!sh) {
    // A swing that came back: say where it went and that it returned, not that nothing happened.
    const full = d.years
      .map((y, i) => [y, d.place[i]] as const)
      .filter((p): p is readonly [number, number] => p[0] !== d.partial && p[1] != null);
    const first = full[0]?.[1] ?? 0,
      last = full[full.length - 1]?.[1] ?? 0;
    const lo = full.reduce((a, b) => (b[1] < a[1] ? b : a), full[0]!),
      hi = full.reduce((a, b) => (b[1] > a[1] ? b : a), full[0]!);
    const back = first > 0 && Math.abs(last / first - 1) < 0.25;
    if (back && lo[1] < first * 0.7)
      return `No lasting change in level: it fell to ${count(lo[1])} in ${lo[0]}, then came back near where it started.`;
    if (back && hi[1] > first * 1.4)
      return `No lasting change in level: it rose to ${count(hi[1])} in ${hi[0]}, then came back near where it started.`;
    return "No lasting change in level beyond the usual swings from year to year.";
  }
  let out = `From ${sh.year} on, ${count(sh.after)} a year on average, ${times(sh.ratio)} the ${count(sh.before)} a year before.`;
  if (sh.cityRatio != null) {
    out +=
      Math.abs(Math.log(sh.ratio / sh.cityRatio)) < Math.log(1.15)
        ? " The city moved about as much, so this may be citywide, or a change in how the data is recorded."
        : ` The city over the same years: ${times(sh.cityRatio)}.`;
  } else out += " A jump across a whole dataset can also be a change in how it is recorded.";
  return out;
}

/** What the gap between the highest and the lowest place says, and how sure it is. */
export function gapWords(d: CompareData): string {
  const g = d.gap;
  if (!g || g.by === 0) return "";
  const by =
    d.unit === "count"
      ? count(g.by)
      : d.unit === "usd"
        ? usd(g.by)
        : `${pct(g.by).replace(/^\+/, "").replace("%", "")} points`;
  const lead = d.unit === "count" ? `${g.hi} has ${by} more than ${g.lo}` : `${g.hi} is ${by} higher than ${g.lo}`;
  const sure =
    g.clear === true
      ? d.unit === "count"
        ? ", well beyond counting noise."
        : ", more than the combined margin of error."
      : g.clear === false
        ? d.unit === "count"
          ? ", within counting noise, so no clear difference."
          : ", within the combined margin of error, so no clear difference."
        : ".";
  return `${lead}${sure}${d.unit === "count" ? " These are totals, not rates: a bigger place has more of most things." : ""}`;
}

/** The trend body from the yearly totals: from the baseline to the latest full year, and any shift. */
export function trendData(
  t: { years: number[]; place: (number | null)[]; city?: (number | null)[] },
  o: { from: number; partial?: number; label: string; name: string },
): TrendData | undefined {
  const full = t.years.map((y, i) => [y, i] as const).filter(([y, i]) => y !== o.partial && t.place[i] != null);
  if (full.length < 2) return undefined;
  const at = (y: number) => full.find((p) => p[0] === y);
  const f = at(o.from) ?? full.find((p) => p[0] >= o.from) ?? full[0]!;
  const l = full[full.length - 1]!;
  if (f[0] >= l[0]) return undefined;
  const a = t.place[f[1]]!,
    b = t.place[l[1]]!;
  const noise = 1.645 * Math.sqrt(a + b);
  const fullYears = full.map((p) => p[0]),
    fullVals = full.map((p) => t.place[p[1]]!);
  const sh = levelShift(fullYears, fullVals);
  let cityRatio: number | undefined, cityChange: number | undefined;
  if (t.city) {
    const ca = t.city[f[1]],
      cb = t.city[l[1]];
    if (ca && cb != null) cityChange = (cb / ca - 1) * 100;
    if (sh) {
      const before: number[] = [],
        after: number[] = [];
      full.forEach(([y, i]) => {
        const v = t.city![i];
        if (v != null) (y < sh.year ? before : after).push(v);
      });
      if (before.length && after.length && mean(before) > 0) cityRatio = mean(after) / mean(before);
    }
  }
  return {
    kind: "trend",
    label: o.label,
    name: o.name,
    years: t.years,
    place: t.place,
    ...(t.city ? { city: t.city } : {}),
    ...(o.partial != null ? { partial: o.partial } : {}),
    from: { year: f[0], value: a },
    to: { year: l[0], value: b },
    change: { pct: a > 0 ? (b / a - 1) * 100 : 0, clear: Math.abs(b - a) > noise },
    ...(cityChange != null ? { cityChange } : {}),
    ...(sh ? { shift: { ...sh, ...(cityRatio != null ? { cityRatio } : {}) } } : {}),
  };
}

/**
 * Positions for plotting ranks: areas that tie (common for small counts) are spread evenly across
 * the ranks they share, in a fixed order by id, so a tie reads as a band of dots, not one line.
 */
export function spreadRanks(xs: number[], ids: string[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0] || (ids[p[1]]! < ids[q[1]]! ? -1 : 1));
  const out: number[] = Array.from({ length: xs.length }, () => 0);
  const n = Math.max(1, xs.length - 1);
  idx.forEach(([, i], k) => {
    out[i] = k / n;
  });
  return out;
}

const words = (label: string) => label.replace(/[._-]+/g, " ");

const unitOf = (s: { kind: "rent" | "count"; label: string }): "usd" | "pct" | "count" =>
  s.kind === "count" ? "count" : /change/.test(s.label) ? "pct" : "usd";

const BORO_FIPS: Record<string, string> = {
  Manhattan: "36061",
  Bronx: "36005",
  Brooklyn: "36047",
  Queens: "36081",
  "Staten Island": "36085",
};

export const areaName = (places: Places | undefined, id: string): { name: string; sub: string } => {
  const t = places?.tract[id];
  if (t) return { name: t[0].replace("Census tract", "Tract"), sub: places?.nta[t[1]]?.[0] ?? t[2] };
  const n = places?.nta[id];
  if (n) return { name: n[0], sub: n[1] };
  return { name: /^\d{5}$/.test(id) ? `ZIP ${id}` : id, sub: "" };
};

/** Values of a frame on the current lens, for the tracts in `ids` (all of them when undefined). */
function rentValues(r: Resolved, fr: Frame, ids?: Set<string>, clearOnly = false): number[] {
  const out: number[] = [];
  for (let i = 0; i < fr.ids.length; i++) {
    if (ids && !ids.has(fr.ids[i]!)) continue;
    const v = metricOf(r, fr, i);
    if (v != null && (!clearOnly || fr.areas[i]!.clear)) out.push(v);
  }
  return out;
}

export interface AnswerInput {
  search: ViewSearch;
  r: Resolved;
  fr?: Frame;
  ev?: EventFrame;
  /** The tracts the question is about (a focus or a set relation); undefined is the whole city. */
  working?: Set<string>;
  placeName?: string;
  places?: Places;
  ranked?: { id: string; v: number | null; n?: number; capped?: boolean }[];
  /** Places set apart from a per-resident ranking: a rate more than five times any other's (lib/rates setApart). */
  rankApart?: { id: string; v: number; n: number }[];
  /** Ranked counts are rates per 1,000 of these (lib/rates). */
  rankPer?: "residents" | "homes";
  /** For split: the groups' tracts, from the set the question builds on. */
  groups?: { label: string; ids: Set<string> }[];
  /** For a neighborhood: its borough's tracts, for a second reference. */
  borough?: { name: string; ids: Set<string> };
  /** For delta: the typical tract each year for the focused place and the city (lib/stats trend). */
  rentTrend?: { years: number[]; area: (number | null)[]; city: (number | null)[] };
  /** For trend: each year's total for the place and the city (lib/answer yearlyTotals). */
  trend?: { years: number[]; place: (number | null)[]; city: (number | null)[] };
  /** For compare: each place's areas, at the level the map draws (tracts, neighborhoods or ZIP codes). */
  compare?: { id: string; name: string; ids: Set<string> }[];
  /** For scatter: the joined pairs and the two measures' descriptions. */
  join?: {
    pairs: { id: string; a: number; b: number }[];
    rho: number | null;
    level: "tract" | "nta" | "zip";
    a: { kind: "rent" | "count"; label: string };
    b: { kind: "rent" | "count"; label: string };
  };
}

/**
 * The headline a ranking shows. A model's template that names no leader, or fills a slot twice
 * ("The {place} tracts for {measure} {place} {period}"), reads as garble once filled, so a ranking
 * falls back to the plain one: "Highest {measure} in {place}: {top}, at {topValue} ({period})."
 */
export function rankHeadline(h: string, dir: "top" | "bottom"): string {
  const slots = [...h.matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]!);
  const repeated = slots.some((x, i) => slots.indexOf(x) !== i);
  const leads = slots.includes(dir) || slots.includes(dir === "top" ? "topValue" : "bottomValue");
  if (!repeated && leads) return h;
  return dir === "bottom"
    ? "Lowest {measure} in {place}: {bottom}, at {bottomValue} ({period})."
    : "Highest {measure} in {place}: {top}, at {topValue} ({period}).";
}

/** The numbers for a layout's body, or undefined while the data it needs is still loading. */
export function bodyData(layout: Layout, a: AnswerInput): BodyData | undefined {
  const { search, r, fr, ev, working, places } = a;
  if (layout === "closest") return undefined;
  if (layout === "scatter") {
    const j = a.join;
    if (!j || j.pairs.length < 8) return undefined;
    const ids = j.pairs.map((p) => p.id);
    const ra = spreadRanks(
        j.pairs.map((p) => p.a),
        ids,
      ),
      rb = spreadRanks(
        j.pairs.map((p) => p.b),
        ids,
      );
    return {
      kind: "scatter",
      points: j.pairs.map((p, i) => ({
        id: p.id,
        name: areaName(places, p.id).name,
        x: rb[i]!,
        y: ra[i]!,
        a: p.a,
        b: p.b,
      })),
      yLabel: words(j.a.label),
      xLabel: words(j.b.label),
      yUnit: unitOf(j.a),
      xUnit: unitOf(j.b),
      rho: j.rho,
      level: j.level,
    };
  }
  if (layout === "podium") {
    if (!a.ranked?.length) return undefined;
    const rows = a.ranked
      .filter((x) => x.v != null)
      .slice(0, 3)
      .map((x) => ({
        id: x.id,
        ...areaName(places, x.id),
        value: x.v!,
        ...(x.n != null ? { n: x.n } : {}),
        ...(x.capped ? { capped: true } : {}),
      }));
    const rate = !!(ev && a.rankPer);
    const capped = a.ranked.filter((x) => x.capped).length;
    return {
      kind: "podium",
      unit: rate ? "rate" : ev ? "count" : r.lens === "change" ? "pct" : "usd",
      rows,
      more: Math.max(0, a.ranked.length - rows.length),
      dir: search.rank ?? "top",
      ...(capped > 1 ? { capped } : {}),
      ...(rate ? { per: { of: a.rankPer!, unit: countWords(ev!) } } : {}),
      ...(rate && a.rankApart?.length
        ? { apart: a.rankApart.map((x) => ({ id: x.id, name: areaName(places, x.id).name, value: x.v, n: x.n })) }
        : {}),
    };
  }
  if (layout === "compare") {
    const cmp = a.compare ?? [];
    if (cmp.length < 2) return undefined;
    const lvl = ev?.level ?? r.info.level;
    const areaWord = lvl === "nta" ? "neighborhoods" : lvl === "zip" ? "ZIP codes" : "tracts";
    if (ev) {
      const at = new Map(ev.frame.ids.map((id, i) => [id, ev.frame.areas[i]!.value] as const));
      let city = 0;
      for (const v of at.values()) city += v ?? 0;
      const rows = cmp
        .map((c) => {
          let v = 0,
            n = 0;
          for (const id of c.ids) {
            const x = at.get(id);
            if (x != null) {
              v += x;
              n++;
            }
          }
          return { id: c.id, name: c.name, value: v, n };
        })
        .filter((x) => x.n);
      if (rows.length < 2) return undefined;
      const hi = rows.reduce((p, q) => (q.value > p.value ? q : p)),
        lo = rows.reduce((p, q) => (q.value < p.value ? q : p));
      const noise = 1.645 * Math.sqrt(hi.value + lo.value);
      return {
        kind: "compare",
        unit: "count",
        rows,
        city,
        gap: { hi: hi.name, lo: lo.name, by: hi.value - lo.value, clear: hi.value - lo.value > noise },
        areaWord,
      };
    }
    if (!fr) return undefined;
    const idx = new Map(fr.ids.map((id, i) => [id, i] as const));
    const rows = cmp.map((c) => {
      const vs: number[] = [],
        moes: (number | null)[] = [];
      for (const id of c.ids) {
        const i = idx.get(id);
        if (i == null) continue;
        const v = metricOf(r, fr, i);
        if (v == null) continue;
        vs.push(v);
        moes.push(r.lens === "change" ? fr.areas[i]!.changeMoe : fr.areas[i]!.moe);
      }
      return {
        id: c.id,
        name: c.name,
        value: median(vs) ?? NaN,
        n: vs.length,
        moe: vs.length === 1 ? (moes[0] ?? null) : null,
      };
    });
    const missing = rows.filter((x) => !x.n).map((x) => x.name);
    const got = rows.filter((x) => x.n);
    if (!got.length) return undefined;
    const hi = got.reduce((p, q) => (q.value > p.value ? q : p)),
      lo = got.reduce((p, q) => (q.value < p.value ? q : p));
    const clear = hi.moe != null && lo.moe != null ? hi.value - lo.value > Math.hypot(hi.moe, lo.moe) : null;
    return {
      kind: "compare",
      unit: r.lens === "change" ? "pct" : "usd",
      rows: got.map(({ moe: _m, ...x }) => x),
      city: median(rentValues(r, fr)) ?? undefined,
      ...(got.length > 1 ? { gap: { hi: hi.name, lo: lo.name, by: hi.value - lo.value, clear } } : {}),
      areaWord,
      ...(missing.length ? { missing } : {}),
    };
  }
  if (layout === "trend") {
    if (!ev || !a.trend) return undefined;
    const label = `${ev.catLabel ? `${ev.catLabel.toLowerCase()} ` : ""}${ev.unit.replace(/[._-]+/g, " ")}`;
    return trendData(
      { years: a.trend.years, place: a.trend.place, ...(working ? { city: a.trend.city } : {}) },
      { from: search.from ?? ev.fullYears[0]!, partial: ev.partial, label, name: a.placeName ?? "The city" },
    );
  }
  if (ev) {
    // `working` is already at the frame's level (Workspace maps a focus's tracts to its areas).
    const inWork = (id: string) => !working || working.has(id);
    let total = 0,
      city = 0,
      areas = 0;
    ev.frame.ids.forEach((id, i) => {
      const v = ev.frame.areas[i]!.value;
      if (v == null) return;
      city += v;
      if (inWork(id)) {
        total += v;
        areas++;
      }
    });
    const scoped = !!working;
    return {
      kind: "figure",
      value: total,
      unit: "count",
      label: `${ev.catLabel ? `${ev.catLabel.toLowerCase()} ` : ""}${ev.unit.replace(/[._-]+/g, " ")}, ${ev.period}`,
      refs: scoped ? [{ label: "City", value: city }] : [],
      share: scoped && city > 0 ? total / city : undefined,
      areas,
      areaWord: ev.level === "nta" ? "Neighborhoods" : ev.level === "zip" ? "ZIPs" : "Tracts",
    };
  }
  if (!fr) return undefined;
  if (layout === "split") {
    const groups = (a.groups ?? [])
      .map((g) => ({ label: g.label, vs: rentValues(r, fr, g.ids) }))
      .filter((g) => g.vs.length);
    if (groups.length < 2) return undefined;
    return {
      kind: "split",
      unit: r.lens === "change" ? "pct" : "usd",
      groups: groups.map((g) => ({ label: g.label, value: median(g.vs)!, n: g.vs.length })),
    };
  }
  if (layout === "delta") {
    const per = (y: number) => r.info.entry.periods[y] ?? String(y);
    const typical = (ids?: Set<string>) => {
      const before: number[] = [],
        now: number[] = [],
        ch: number[] = [];
      let clear = 0;
      fr.ids.forEach((id, i) => {
        const x = fr.areas[i]!;
        if ((ids && !ids.has(id)) || x.value == null || x.change == null) return;
        now.push(x.value);
        before.push(x.value / (1 + x.change / 100));
        ch.push(x.change);
        if (x.clear) clear++;
      });
      return ch.length
        ? { before: median(before)!, now: median(now)!, change: median(ch)!, clear: clear / ch.length, n: ch.length }
        : undefined;
    };
    const place = typical(working);
    if (!place) return undefined;
    const city = working ? typical() : undefined;
    return {
      kind: "delta",
      from: per(r.from),
      to: per(r.year),
      place: { name: a.placeName ?? "The city", before: place.before, now: place.now, change: place.change },
      ...(city ? { city: { before: city.before, now: city.now, change: city.change } } : {}),
      clear: place.clear,
      areas: place.n,
      ...(a.rentTrend && a.rentTrend.area.filter((v) => v != null).length >= 3
        ? {
            series: {
              years: a.rentTrend.years,
              place: a.rentTrend.area,
              city: a.rentTrend.city,
              from: r.from,
              to: r.year,
            },
          }
        : {}),
    };
  }
  const mine = rentValues(r, fr, working);
  const all = rentValues(r, fr);
  const value = median(mine);
  if (value == null) return undefined;
  const refs: Ref[] = [];
  if (a.borough) {
    const b = median(rentValues(r, fr, a.borough.ids));
    if (b != null) refs.push({ label: a.borough.name, value: b });
  }
  if (working) refs.push({ label: "City", value: median(all)! });
  const range = {
    lo: quantile(all, 0.05)!,
    hi: quantile(all, 0.95)!,
    mid: median(all)!,
    ...(working ? { mine: [quantile(mine, 0.25)!, quantile(mine, 0.75)!] as [number, number] } : {}),
  };
  return {
    kind: "figure",
    value,
    unit: r.lens === "change" ? "pct" : "usd",
    label: r.lens === "change" ? "typical tract's rent change" : "typical tract's median rent",
    refs,
    range,
    areas: mine.length,
    areaWord: r.info.level === "nta" ? "Neighborhoods" : r.info.level === "zip" ? "ZIPs" : "Tracts",
  };
}

/** The borough a neighborhood focus sits in, for the figure's second reference. */
export function boroughOf(
  focus: { kind: string; borough: string; boroughId: string } | undefined,
  places: Places | undefined,
) {
  if (!focus || focus.kind !== "nta" || !places) return undefined;
  const ids = new Set<string>();
  for (const [tid, t] of Object.entries(places.tract)) if (BORO_FIPS[t[2]] === focus.boroughId) ids.add(tid);
  return { name: focus.borough, ids };
}

export interface NextView {
  label: string;
  patch: Partial<ViewSearch>;
}

/**
 * Follow-ups that are views, not questions: each one is a patch on the answer's own view, so it
 * opens at once and costs nothing. Up to three, the most useful first.
 */
export function nextViews(
  s: ViewSearch,
  ctx: { placeName?: string; focus?: { kind: string; borough: string; boroughId: string }; ev?: EventFrame },
): NextView[] {
  const out: NextView[] = [];
  const where = ctx.placeName ? ` in ${ctx.placeName}` : "";
  const rent = s.layers.includes("rent");
  const measureSteps = s.steps.some((x) => x.kind === "measure" || x.kind === "where");
  if (!s.rank && !measureSteps) out.push({ label: `Where it's highest${where}`, patch: { rank: "top" } });
  else if (s.rank === "top") out.push({ label: `Where it's lowest${where}`, patch: { rank: "bottom" } });
  else if (s.rank === "bottom") out.push({ label: `Where it's highest${where}`, patch: { rank: "top" } });
  if (rent && s.lens === "amount")
    out.push({
      label: `How rent changed${where} since 2010`,
      patch: { lens: "change", from: undefined, rank: undefined },
    });
  else if (rent && s.lens === "change")
    out.push({ label: `Rent today${where}`, patch: { lens: "amount", from: undefined, rank: undefined } });
  if (ctx.ev && !rent && s.from == null && !measureSteps && ctx.ev.fullYears.length >= 3) {
    const fy = ctx.ev.fullYears;
    const y = fy[Math.max(0, fy.length - 6)]!;
    out.push({ label: `How it changed${where} since ${y}`, patch: { from: y, rank: undefined } });
  } else if (ctx.ev && !rent && s.from != null)
    out.push({ label: `The latest year's count${where}`, patch: { from: undefined } });
  if (ctx.ev && !s.cat && ctx.ev.categories.length > 1) {
    const top = [...ctx.ev.categories].sort((a, b) => b.total - a.total)[0]!;
    out.push({ label: `Only ${top.label.toLowerCase()}${where}`, patch: { cat: top.key } });
  } else if (ctx.ev && s.cat) out.push({ label: `Every kind${where}`, patch: { cat: undefined } });
  if (ctx.focus?.kind === "nta")
    out.push({
      label: `All of ${ctx.focus.borough}`,
      patch: { focus: `borough:${ctx.focus.boroughId}`, rank: undefined },
    });
  else if (ctx.focus?.kind === "borough")
    out.push({ label: "The whole city", patch: { focus: undefined, rank: undefined } });
  if (!rent && ctx.placeName)
    out.push({
      label: `Rent${where}`,
      patch: { layers: ["rent", "boro"], cat: undefined, rank: undefined, lens: "amount" },
    });
  // Places side by side: a ranking opens the whole map (it leaves the compare), and a count's change
  // since a year has no side-by-side form yet, so it is not offered.
  if (s.sel.filter((x) => !x.startsWith("nycha:")).length >= 2)
    return out
      .filter((v) => !("from" in v.patch && v.patch.from != null))
      .map((v) => (v.patch.rank ? { ...v, patch: { ...v.patch, sel: [] } } : v))
      .slice(0, 3);
  return out.slice(0, 3);
}

/**
 * The model's follow-ups worth showing next to the views above: compile's own templates are left
 * out (the views cover them), so what stays is what a model wrote for this question.
 */
export function modelFollowups(a: Pick<AskAnswer, "followups" | "how">): string[] {
  if (a.how.route === "fallback") return [];
  return a.followups.filter(
    (f) => !/^(Where in .+ is it highest\?|How has rent changed in .+ since \d{4}\?|Only .+)$/.test(f),
  );
}

/** "Show 311 complaints on the map (311 Service Requests)": the dataset a fallback suggestion names. */
export function suggestedLayer(text: string, layers: Record<string, { name: string }>): string | undefined {
  const name = /\(([^()]+)\)\s*$/.exec(text)?.[1]?.trim().toLowerCase();
  if (!name) return undefined;
  return Object.entries(layers).find(([id, l]) => id !== "boro" && l.name.toLowerCase() === name)?.[0];
}

/**
 * The answer for a follow-up view, made in the browser: the same parts as a server answer, with a
 * headline template for the new layout and no model. Its numbers fill from the map like any other.
 */
export function localAnswer(prev: AskAnswer, label: string, next: ViewSearch): AskAnswer & { q: string } {
  const search = serializeSearch({ ...next, q: label });
  const lay = layoutOf({ search });
  const headline =
    lay === "podium"
      ? `${next.rank === "bottom" ? "Lowest" : "Highest"} {measure} in {place}: {${next.rank === "bottom" ? "bottom" : "top"}}, at {${next.rank === "bottom" ? "bottomValue" : "topValue"}} ({period}).`
      : "{value} {measure} in {place}, {period}.";
  return {
    q: label,
    search,
    headline,
    assumptions: prev.assumptions,
    followups: [],
    how: {
      route: "local",
      models: [],
      cost: 0,
      ms: 0,
      steps: ["Opened from the last answer's follow-ups: a change to the same view, so no model ran"],
    },
  };
}
