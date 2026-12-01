// C11: the view grammar (ADR 0015). A question is entities × measures × an operation, with a time
// and a normalization. It rides in the C7 search as `op`, `e`, `m`, `t` and `norm`; bad values
// fall back to nothing and never throw, like the rest of C7.
import { LAYER_RE, MAX_SEL, whereStep, type ViewSearch } from "./search";

/** Area kinds, finest first. zip and nta are siblings: neither nests in the other. */
export const GRAINS = ["lot", "tract", "nta", "zip", "borough", "city"] as const;
export type Grain = (typeof GRAINS)[number];
export const ENTITY_KINDS = [...GRAINS, "network", "set", "rec"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

/** `lot:1008350041`, `nta:BK0302`, `city`, `network:0a1b2c3d4e`, `rec:restaurants:50012345`. */
export interface EntityRef {
  kind: EntityKind;
  id: string;
  dataset?: string;
}

/** `evictions`, `311x.noise`, `rent`. */
export interface MeasureRef {
  dataset: string;
  cat?: string;
}

export const OPS = ["map", "profile", "compare", "trend", "rank", "relate", "records"] as const;
export type Op = (typeof OPS)[number];

export const NORMS = ["raw", "typical", "per"] as const;
export type Norm = { kind: "raw" } | { kind: "typical" } | { kind: "per"; denominator: Denominator };

/** Latest full year, one year, a span, or every year. */
export type TimeSpec =
  | { kind: "latest" }
  | { kind: "year"; year: number }
  | { kind: "span"; from: number; to?: number }
  | { kind: "series" };

export interface Query {
  op: Op;
  entities: EntityRef[];
  /** Measure refs, or a preset (`@home`) still to be expanded by the catalog. */
  measures: (MeasureRef | { preset: string })[];
  time: TimeSpec;
  norm: Norm;
}

// What a measure means. Pipeline facts fill unit, agg, grains, uncertainty and records; the catalog
// fills polarity, denominator and bias, defaulting to neutral, none and empty.
export const UNITS = ["count", "usd", "pct", "rate", "years", "binary"] as const;
export type Unit = (typeof UNITS)[number];
export const DENOMINATORS = ["homes", "residents", "lots", "km2", "none"] as const;
export type Denominator = (typeof DENOMINATORS)[number];

export interface MeasureMeta {
  unit: Unit;
  /** How finer areas roll up to a coarser one. */
  agg: "sum" | "median" | "mean" | "any";
  grains: Grain[];
  /** What higher means: wording only, never a color by itself. */
  polarity: "worse" | "better" | "neutral";
  denominator: Denominator;
  /** How a gap or a change is judged clear (ADR 0009). */
  uncertainty: "moe" | "poisson" | "none";
  /** Row-level data behind a number, when there is any. */
  records?: { kind: "lanes" | "file"; key: string };
  /** The "what this does not show" line. */
  bias?: string;
}

/**
 * Entities per operation: [min, max]. A scope counts as one. A compare holds up to four places, plus
 * the city a neighborhood verdict reads them against ("rats in Astoria": its four parts and the city).
 */
export const OP_ENTITIES: Record<Op, [number, number]> = {
  map: [0, 1],
  profile: [1, 1],
  compare: [2, 9],
  trend: [1, 4],
  rank: [0, 1],
  relate: [0, 1],
  records: [1, 1],
};
/**
 * Measures per operation: [min, max]. A rank over several measures orders by their mean percentile.
 * A relate lines up two to four measures over the same areas (ADR 0028: "bedbugs, rats and HPD
 * violations in Bed-Stuy"), every pair compared.
 */
export const OP_MEASURES: Record<Op, [number, number]> = {
  map: [1, 2],
  profile: [1, 24],
  compare: [1, 24],
  trend: [1, 1],
  rank: [1, 4],
  relate: [2, 4],
  records: [1, 1],
};

const RANK: Record<Grain, number> = { lot: 0, tract: 1, nta: 2, zip: 2, borough: 3, city: 4 };

/**
 * The grain a measure is read at for an entity: the finest one it is published at that is the
 * entity's own grain or coarser, never a sibling (a ZIP value is not an NTA's). Undefined when the
 * measure cannot reach the entity. `via` is true when the value is a coarser area's, not the entity's.
 */
export function resolveGrain(entity: Grain, published: readonly Grain[]): { grain: Grain; via: boolean } | undefined {
  const ok = published.filter((g) => RANK[g] >= RANK[entity] && !(RANK[g] === RANK[entity] && g !== entity));
  ok.sort((a, b) => RANK[a] - RANK[b]);
  const g = ok[0];
  return g ? { grain: g, via: g !== entity } : undefined;
}

/** The grain an entity sits at; groups and records reach the ladder through their lots. */
export const grainOf = (e: EntityRef): Grain =>
  (GRAINS as readonly string[]).includes(e.kind) ? (e.kind as Grain) : e.kind === "set" ? "tract" : "lot";

const ID_RE = /^[A-Za-z0-9]{1,16}$/;
const CAT_RE = /^[a-z0-9_-]{1,48}$/;
const PRESET_RE = /^[a-z0-9-]{1,32}$/;

export function parseEntity(s: string): EntityRef | undefined {
  if (s === "city") return { kind: "city", id: "nyc" };
  const [kind, a, b] = s.split(":");
  if (kind === "rec")
    return a && LAYER_RE.test(a) && b && ID_RE.test(b) ? { kind: "rec", dataset: a, id: b } : undefined;
  if (
    !kind ||
    !(ENTITY_KINDS as readonly string[]).includes(kind) ||
    kind === "city" ||
    !a ||
    !ID_RE.test(a) ||
    b !== undefined
  )
    return undefined;
  return { kind: kind as EntityKind, id: a };
}
export const entityStr = (e: EntityRef) =>
  e.kind === "city" ? "city" : e.kind === "rec" ? `rec:${e.dataset}:${e.id}` : `${e.kind}:${e.id}`;

export function parseMeasure(s: string): MeasureRef | { preset: string } | undefined {
  if (s.startsWith("@")) return PRESET_RE.test(s.slice(1)) ? { preset: s.slice(1) } : undefined;
  const [dataset, cat, extra] = s.split(".");
  if (!dataset || !LAYER_RE.test(dataset) || extra !== undefined || (cat !== undefined && !CAT_RE.test(cat)))
    return undefined;
  return cat ? { dataset, cat } : { dataset };
}
export const measureStr = (m: MeasureRef | { preset: string }) =>
  "preset" in m ? `@${m.preset}` : m.cat ? `${m.dataset}.${m.cat}` : m.dataset;

const YEAR = (s: string | undefined) => {
  const n = Number(s);
  return s && Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : undefined;
};

export function parseTime(s: unknown): TimeSpec {
  if (s === "series") return { kind: "series" };
  if (typeof s !== "string" || !s) return { kind: "latest" };
  if (s.includes("..")) {
    const [a, b] = s.split("..");
    const from = YEAR(a),
      to = b ? YEAR(b) : undefined;
    return from !== undefined && (b === "" || (to !== undefined && to > from))
      ? { kind: "span", from, ...(to !== undefined ? { to } : {}) }
      : { kind: "latest" };
  }
  const y = YEAR(s);
  return y !== undefined ? { kind: "year", year: y } : { kind: "latest" };
}
export const timeStr = (t: TimeSpec) =>
  t.kind === "latest"
    ? ""
    : t.kind === "series"
      ? "series"
      : t.kind === "year"
        ? String(t.year)
        : `${t.from}..${t.to ?? ""}`;

export function parseNorm(s: unknown): Norm {
  if (s === "typical") return { kind: "typical" };
  if (typeof s === "string" && s.startsWith("per.")) {
    const d = s.slice(4);
    if ((DENOMINATORS as readonly string[]).includes(d) && d !== "none")
      return { kind: "per", denominator: d as Denominator };
  }
  return { kind: "raw" };
}
export const normStr = (n: Norm) => (n.kind === "per" ? `per.${n.denominator}` : n.kind === "typical" ? "typical" : "");

const items = (v: unknown) =>
  typeof v === "string" && v
    ? v.split(",")
    : Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string")
      : [];

/**
 * The Query in raw search params, or undefined when they hold no `op` (an older link: its query
 * is derived from the C7 keys by the app). Entities and measures beyond an operation's arity are
 * dropped, and an operation left without enough of either is no query at all.
 */
export function parseQuery(raw: Record<string, unknown>): Query | undefined {
  const op = typeof raw.op === "string" && (OPS as readonly string[]).includes(raw.op) ? (raw.op as Op) : undefined;
  if (!op) return undefined;
  const dedupe = <T>(xs: T[], key: (x: T) => string) => [...new Map(xs.map((x) => [key(x), x])).values()];
  const entities = dedupe(
    items(raw.e)
      .map(parseEntity)
      .filter((x): x is EntityRef => !!x),
    entityStr,
  ).slice(0, OP_ENTITIES[op][1]);
  const measures = dedupe(
    items(raw.m)
      .map(parseMeasure)
      .filter((x): x is MeasureRef | { preset: string } => !!x),
    measureStr,
  ).slice(0, OP_MEASURES[op][1]);
  const hasPreset = measures.some((m) => "preset" in m);
  if (entities.length < OP_ENTITIES[op][0] || (!hasPreset && measures.length < OP_MEASURES[op][0]) || !measures.length)
    return undefined;
  return { op, entities, measures, time: parseTime(raw.t), norm: parseNorm(raw.norm) };
}

/** The params a Query writes; empty values are left out so links stay short. */
export function serializeQuery(q: Query): Record<string, string> {
  const out: Record<string, string> = { op: q.op, m: q.measures.map(measureStr).join(",") };
  if (q.entities.length) out.e = q.entities.map(entityStr).join(",");
  const t = timeStr(q.time),
    n = normStr(q.norm);
  if (t) out.t = t;
  if (n) out.norm = n;
  return out;
}

/** What a query can be drawn as: the renderer is picked from this and nothing else. */
export interface Shape {
  op: Op;
  entities: number;
  measures: number;
  unit?: Unit;
}
export const shapeOf = (q: Query, unit?: Unit): Shape => ({
  op: q.op,
  entities: q.entities.length,
  measures: q.measures.length,
  ...(unit ? { unit } : {}),
});

/**
 * The query an older link means, from its C7 keys (ADR 0015, "URL"): sel → compare, rank → rank,
 * a where step → relate, from on a count → trend, a focus → the scope, else the map.
 */
export function queryOf(s: ViewSearch): Query {
  const primary = s.layers.find((l) => l !== "boro") ?? "rent";
  const m: MeasureRef = s.cat && primary !== "rent" ? { dataset: primary, cat: s.cat } : { dataset: primary };
  const scope = s.focus ? parseEntity(s.focus) : undefined;
  const time: TimeSpec =
    s.from !== undefined
      ? { kind: "span", from: s.from, ...(s.year !== undefined ? { to: s.year } : {}) }
      : s.year !== undefined
        ? { kind: "year", year: s.year }
        : { kind: "latest" };
  const base = { time, norm: { kind: "raw" } as Norm };
  const sel = s.sel.map((x) => parseEntity(x)).filter((x): x is EntityRef => !!x && x.kind !== "set");
  if (sel.length >= 2) return { ...base, op: "compare", entities: sel.slice(0, MAX_SEL), measures: [m] };
  const w = whereStep(s.steps);
  if (w)
    return {
      ...base,
      op: "relate",
      entities: scope ? [scope] : [],
      measures: [m, w.x && w.dataset !== "rent" ? { dataset: w.dataset, cat: w.x } : { dataset: w.dataset }],
    };
  if (s.rank) return { ...base, op: "rank", entities: scope ? [scope] : [], measures: [m] };
  if (s.from !== undefined && primary !== "rent")
    return {
      ...base,
      op: "trend",
      entities: scope ? [scope] : sel.length ? sel : [{ kind: "city", id: "nyc" }],
      measures: [m],
    };
  if (sel.length === 1) return { ...base, op: "profile", entities: sel, measures: [m] };
  return { ...base, op: "map", entities: scope ? [scope] : [], measures: [m] };
}
