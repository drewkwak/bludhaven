// Generative answers (Ask plan, "How answers render"): every answer is laid out from a small typed
// set of components, chosen from the view the answer opens, never from free text. A model only
// fills a checked form; the shape of the answer follows that form, and every number here is
// computed in the browser from the data the map draws.
import { parseSearch, serializeSearch, type AskAnswer, type ViewSearch } from "@bludhaven/schema";
import type { Places } from "./data";
import type { EventFrame } from "./eventFrame";
import { median, metricOf, quantile } from "./stats";
import type { Frame, Resolved } from "./view";

/**
 * figure: one key number set against the city (and the borough, for a neighborhood).
 * podium: the leaders of a superlative question, linked to the outlined tracts on the map.
 * delta: a change over time, then against now, for the place and the city.
 * split: two groups of tracts side by side (near and away from NYCHA, inside and outside).
 * scatter: two measures area by area ("evictions vs rent change"), placed by rank, with the rank
 *   correlation in words.
 * closest: no view; the nearest data we have, as views that open at once.
 */
export const LAYOUTS = ["figure", "podium", "delta", "split", "scatter", "closest"] as const;
export type Layout = (typeof LAYOUTS)[number];

export function layoutOf(a: Pick<AskAnswer, "search" | "refusal">): Layout {
  if (a.refusal || !Object.keys(a.search).length) return "closest";
  const s = parseSearch(a.search);
  if (s.steps.some((x) => x.kind === "where" && x.cmp === "vs")) return "scatter";
  if (s.steps.some((x) => x.kind === "measure" || x.kind === "where")) return "split";
  if (s.rank) return "podium";
  if (s.layers.includes("rent") && s.lens === "change") return "delta";
  return "figure";
}

export interface Ref { label: string; value: number }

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
  unit: "usd" | "pct" | "count";
  rows: { id: string; name: string; sub: string; value: number }[];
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

export type BodyData = FigureData | PodiumData | DeltaData | SplitData | ScatterData;

/**
 * Positions for plotting ranks: areas that tie (common for small counts) are spread evenly across
 * the ranks they share, in a fixed order by id, so a tie reads as a band of dots, not one line.
 */
export function spreadRanks(xs: number[], ids: string[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0] || (ids[p[1]]! < ids[q[1]]! ? -1 : 1));
  const out: number[] = Array.from({ length: xs.length }, () => 0);
  const n = Math.max(1, xs.length - 1);
  idx.forEach(([, i], k) => { out[i] = k / n; });
  return out;
}

const words = (label: string) => label.replace(/[._-]+/g, " ");

const unitOf = (s: { kind: "rent" | "count"; label: string }): "usd" | "pct" | "count" => (s.kind === "count" ? "count" : /change/.test(s.label) ? "pct" : "usd");

const BORO_FIPS: Record<string, string> = { Manhattan: "36061", Bronx: "36005", Brooklyn: "36047", Queens: "36081", "Staten Island": "36085" };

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
  ranked?: { id: string; v: number | null }[];
  /** For split: the groups' tracts, from the set the question builds on. */
  groups?: { label: string; ids: Set<string> }[];
  /** For a neighborhood: its borough's tracts, for a second reference. */
  borough?: { name: string; ids: Set<string> };
  /** For scatter: the joined pairs and the two measures' descriptions. */
  join?: { pairs: { id: string; a: number; b: number }[]; rho: number | null; level: "tract" | "nta" | "zip"; a: { kind: "rent" | "count"; label: string }; b: { kind: "rent" | "count"; label: string } };
}

/** The numbers for a layout's body, or undefined while the data it needs is still loading. */
export function bodyData(layout: Layout, a: AnswerInput): BodyData | undefined {
  const { search, r, fr, ev, working, places } = a;
  if (layout === "closest") return undefined;
  if (layout === "scatter") {
    const j = a.join;
    if (!j || j.pairs.length < 8) return undefined;
    const ids = j.pairs.map((p) => p.id);
    const ra = spreadRanks(j.pairs.map((p) => p.a), ids), rb = spreadRanks(j.pairs.map((p) => p.b), ids);
    return {
      kind: "scatter", points: j.pairs.map((p, i) => ({ id: p.id, name: areaName(places, p.id).name, x: rb[i]!, y: ra[i]!, a: p.a, b: p.b })),
      yLabel: words(j.a.label), xLabel: words(j.b.label), yUnit: unitOf(j.a), xUnit: unitOf(j.b), rho: j.rho, level: j.level,
    };
  }
  if (layout === "podium") {
    if (!a.ranked?.length) return undefined;
    const rows = a.ranked.filter((x) => x.v != null).slice(0, 3).map((x) => ({ id: x.id, ...areaName(places, x.id), value: x.v! }));
    return { kind: "podium", unit: ev ? "count" : r.lens === "change" ? "pct" : "usd", rows, more: Math.max(0, a.ranked.length - rows.length), dir: search.rank ?? "top" };
  }
  if (ev) {
    // `working` is already at the frame's level (Workspace maps a focus's tracts to its areas).
    const inWork = (id: string) => !working || working.has(id);
    let total = 0, city = 0, areas = 0;
    ev.frame.ids.forEach((id, i) => {
      const v = ev.frame.areas[i]!.value;
      if (v == null) return;
      city += v;
      if (inWork(id)) { total += v; areas++; }
    });
    const scoped = !!working;
    return { kind: "figure", value: total, unit: "count", label: `${ev.catLabel ? `${ev.catLabel.toLowerCase()} ` : ""}${ev.unit.replace(/[._-]+/g, " ")}, ${ev.period}`, refs: scoped ? [{ label: "City", value: city }] : [], share: scoped && city > 0 ? total / city : undefined, areas, areaWord: ev.level === "nta" ? "Neighborhoods" : ev.level === "zip" ? "ZIPs" : "Tracts" };
  }
  if (!fr) return undefined;
  if (layout === "split") {
    const groups = (a.groups ?? []).map((g) => ({ label: g.label, vs: rentValues(r, fr, g.ids) })).filter((g) => g.vs.length);
    if (groups.length < 2) return undefined;
    return { kind: "split", unit: r.lens === "change" ? "pct" : "usd", groups: groups.map((g) => ({ label: g.label, value: median(g.vs)!, n: g.vs.length })) };
  }
  if (layout === "delta") {
    const per = (y: number) => r.info.entry.periods[y] ?? String(y);
    const typical = (ids?: Set<string>) => {
      const before: number[] = [], now: number[] = [], ch: number[] = [];
      let clear = 0;
      fr.ids.forEach((id, i) => {
        const x = fr.areas[i]!;
        if ((ids && !ids.has(id)) || x.value == null || x.change == null) return;
        now.push(x.value);
        before.push(x.value / (1 + x.change / 100));
        ch.push(x.change);
        if (x.clear) clear++;
      });
      return ch.length ? { before: median(before)!, now: median(now)!, change: median(ch)!, clear: clear / ch.length, n: ch.length } : undefined;
    };
    const place = typical(working);
    if (!place) return undefined;
    const city = working ? typical() : undefined;
    return {
      kind: "delta", from: per(r.from), to: per(r.year), place: { name: a.placeName ?? "The city", before: place.before, now: place.now, change: place.change },
      ...(city ? { city: { before: city.before, now: city.now, change: city.change } } : {}), clear: place.clear, areas: place.n,
    };
  }
  const mine = rentValues(r, fr, working);
  const all = rentValues(r, fr);
  const value = median(mine);
  if (value == null) return undefined;
  const refs: Ref[] = [];
  if (a.borough) { const b = median(rentValues(r, fr, a.borough.ids)); if (b != null) refs.push({ label: a.borough.name, value: b }); }
  if (working) refs.push({ label: "City", value: median(all)! });
  const range = { lo: quantile(all, 0.05)!, hi: quantile(all, 0.95)!, mid: median(all)!, ...(working ? { mine: [quantile(mine, 0.25)!, quantile(mine, 0.75)!] as [number, number] } : {}) };
  return { kind: "figure", value, unit: r.lens === "change" ? "pct" : "usd", label: r.lens === "change" ? "typical tract's rent change" : "typical tract's median rent", refs, range, areas: mine.length, areaWord: r.info.level === "nta" ? "Neighborhoods" : r.info.level === "zip" ? "ZIPs" : "Tracts" };
}

/** The borough a neighborhood focus sits in, for the figure's second reference. */
export function boroughOf(focus: { kind: string; borough: string; boroughId: string } | undefined, places: Places | undefined) {
  if (!focus || focus.kind !== "nta" || !places) return undefined;
  const ids = new Set<string>();
  for (const [tid, t] of Object.entries(places.tract)) if (BORO_FIPS[t[2]] === focus.boroughId) ids.add(tid);
  return { name: focus.borough, ids };
}

export interface NextView { label: string; patch: Partial<ViewSearch> }

/**
 * Follow-ups that are views, not questions: each one is a patch on the answer's own view, so it
 * opens at once and costs nothing. Up to three, the most useful first.
 */
export function nextViews(s: ViewSearch, ctx: { placeName?: string; focus?: { kind: string; borough: string; boroughId: string }; ev?: EventFrame }): NextView[] {
  const out: NextView[] = [];
  const where = ctx.placeName ? ` in ${ctx.placeName}` : "";
  const rent = s.layers.includes("rent");
  const measureSteps = s.steps.some((x) => x.kind === "measure" || x.kind === "where");
  if (!s.rank && !measureSteps) out.push({ label: `Where it's highest${where}`, patch: { rank: "top" } });
  else if (s.rank === "top") out.push({ label: `Where it's lowest${where}`, patch: { rank: "bottom" } });
  else if (s.rank === "bottom") out.push({ label: `Where it's highest${where}`, patch: { rank: "top" } });
  if (rent && s.lens === "amount") out.push({ label: `How rent changed${where} since 2010`, patch: { lens: "change", from: undefined, rank: undefined } });
  else if (rent && s.lens === "change") out.push({ label: `Rent today${where}`, patch: { lens: "amount", from: undefined, rank: undefined } });
  if (ctx.ev && !s.cat && ctx.ev.categories.length > 1) {
    const top = [...ctx.ev.categories].sort((a, b) => b.total - a.total)[0]!;
    out.push({ label: `Only ${top.label.toLowerCase()}${where}`, patch: { cat: top.key } });
  } else if (ctx.ev && s.cat) out.push({ label: `Every kind${where}`, patch: { cat: undefined } });
  if (ctx.focus?.kind === "nta") out.push({ label: `All of ${ctx.focus.borough}`, patch: { focus: `borough:${ctx.focus.boroughId}`, rank: undefined } });
  else if (ctx.focus?.kind === "borough") out.push({ label: "The whole city", patch: { focus: undefined, rank: undefined } });
  if (!rent && ctx.placeName) out.push({ label: `Rent${where}`, patch: { layers: ["rent", "boro"], cat: undefined, rank: undefined, lens: "amount" } });
  return out.slice(0, 3);
}

/**
 * The model's follow-ups worth showing next to the views above: compile's own templates are left
 * out (the views cover them), so what stays is what a model wrote for this question.
 */
export function modelFollowups(a: Pick<AskAnswer, "followups" | "how">): string[] {
  if (a.how.route === "fallback") return [];
  return a.followups.filter((f) => !/^(Where in .+ is it highest\?|How has rent changed in .+ since \d{4}\?|Only .+)$/.test(f));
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
  const headline = lay === "podium"
    ? `${next.rank === "bottom" ? "Lowest" : "Highest"} {measure} in {place}: {${next.rank === "bottom" ? "bottom" : "top"}}, at {${next.rank === "bottom" ? "bottomValue" : "topValue"}} ({period}).`
    : "{value} {measure} in {place}, {period}.";
  return {
    q: label, search, headline, assumptions: prev.assumptions, followups: [],
    how: { route: "local", models: [], cost: 0, ms: 0, steps: ["Opened from the last answer's follow-ups: a change to the same view, so no model ran"] },
  };
}
