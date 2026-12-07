// C14: chains (ADR 0041). A chain is a stack of searches over one level of areas: each step names a
// measure, how it is counted, and which areas it keeps. Steps never drop areas from the data: a
// keep rule marks the areas that pass every step (the set), while counts, ranks and links between
// measures are always read over every area of the level. It rides in the C7 search as `grain`,
// `scope`, `chain` and `sort`; bad values fall back to nothing and never throw, like the rest of C7.
import { parseMeasure, measureStr, type MeasureRef } from "./query";

/** The levels a chain runs at. Lots are too many for the browser; building questions go to Ask's recipes. */
export const CHAIN_GRAINS = ["tract", "nta", "zip"] as const;
export type ChainGrain = (typeof CHAIN_GRAINS)[number];

/**
 * How a step's measure is counted: `d` is the measure's own default (its catalog denominator),
 * `raw` the plain count or value, `res` per 10,000 residents, `homes` per 1,000 homes, `km2` per
 * square kilometer of land.
 */
export const CHAIN_NORMS = ["d", "raw", "res", "homes", "km2"] as const;
export type ChainNorm = (typeof CHAIN_NORMS)[number];

/**
 * Which areas a step keeps. `show` keeps every area and only adds a column. `ge` and `le` are
 * thresholds in the step's own unit; `top` and `bottom` rank every area of the level and keep the
 * first n; `above` and `below` compare with the city rate (the median for a median measure); `any`
 * and `none` read the raw count.
 */
export const KEEPS = ["show", "ge", "le", "top", "bottom", "above", "below", "any", "none"] as const;
export type Keep = (typeof KEEPS)[number];
/** Keep rules that need a value. */
export const VALUED: readonly Keep[] = ["ge", "le", "top", "bottom"];

export interface ChainStep {
  measure: MeasureRef;
  norm: ChainNorm;
  keep: Keep;
  /** The threshold, or n for top and bottom. Present exactly when the keep rule needs one. */
  value?: number;
}

/** The areas a chain runs over: the city, a borough, or the areas inside a neighborhood. */
export type ChainScope = { kind: "city" } | { kind: "borough"; id: string } | { kind: "nta"; id: string };

export interface Chain {
  /** Absent: the app picks the finest level every step is published at (neighborhoods first). */
  grain?: ChainGrain;
  scope: ChainScope;
  steps: ChainStep[];
  /** The step whose column orders the list; defaults to the first. */
  sort: number;
}

/** Steps a chain holds at most: past four, the list and the chart stop being readable on a phone. */
export const MAX_STEPS = 4;
/** Fewest areas a link between two measures is read over; under it the answer says "too few". */
export const MIN_LINK_AREAS = 15;

const NUM_RE = /^-?\d{1,9}(\.\d{1,4})?$/;
const BOROUGH_RE = /^360(05|47|61|81|85)$/;
const NTA_RE = /^[A-Z]{2}\d{4}$/;

/** `liquor.food-and-beverage-business:raw:ge:40`. Fields after the measure may be left off. */
export function parseStep(s: string): ChainStep | undefined {
  const [m, n = "d", k = "show", v, extra] = s.split(":");
  const measure = m ? parseMeasure(m) : undefined;
  if (!measure || "preset" in measure || extra !== undefined) return undefined;
  const norm = (CHAIN_NORMS as readonly string[]).includes(n) ? (n as ChainNorm) : n === "" ? "d" : undefined;
  const keep = (KEEPS as readonly string[]).includes(k) ? (k as Keep) : k === "" ? "show" : undefined;
  if (!norm || !keep) return undefined;
  if (VALUED.includes(keep)) {
    if (!v || !NUM_RE.test(v)) return undefined;
    const value = Number(v);
    if ((keep === "top" || keep === "bottom") && (!Number.isInteger(value) || value < 1 || value > 500))
      return undefined;
    return { measure, norm, keep, value };
  }
  return v === undefined || v === "" ? { measure, norm, keep } : undefined;
}

/** The inverse of parseStep, with default fields left off so links stay short. */
export function stepStr(s: ChainStep): string {
  const m = measureStr(s.measure);
  if (s.keep !== "show") return [m, s.norm, s.keep, ...(s.value !== undefined ? [String(s.value)] : [])].join(":");
  return s.norm === "d" ? m : `${m}:${s.norm}`;
}

export function parseScope(v: unknown): ChainScope {
  if (typeof v !== "string") return { kind: "city" };
  const [kind, id] = v.split(":");
  if (kind === "borough" && id && BOROUGH_RE.test(id)) return { kind, id };
  if (kind === "nta" && id && NTA_RE.test(id)) return { kind, id };
  return { kind: "city" };
}
export const scopeStr = (s: ChainScope) => (s.kind === "city" ? "" : `${s.kind}:${s.id}`);

/**
 * The chain in raw search params, or undefined when they hold none. Steps past the fourth, steps
 * that do not parse and a repeated step (same measure and count) fall away; a sort index past the
 * last step falls back to the first.
 */
export function parseChain(raw: Record<string, unknown>): Chain | undefined {
  if (typeof raw.chain !== "string" || !raw.chain) return undefined;
  const seen = new Set<string>();
  const steps: ChainStep[] = [];
  for (const part of raw.chain.split("~")) {
    const s = parseStep(part);
    const key = s ? `${measureStr(s.measure)}:${s.norm}` : "";
    if (!s || seen.has(key)) continue;
    seen.add(key);
    steps.push(s);
    if (steps.length === MAX_STEPS) break;
  }
  if (!steps.length) return undefined;
  const grain = (CHAIN_GRAINS as readonly string[]).includes(raw.grain as string)
    ? (raw.grain as ChainGrain)
    : undefined;
  const sortN = Number(raw.sort);
  const sort = Number.isInteger(sortN) && sortN >= 0 && sortN < steps.length ? sortN : 0;
  return { ...(grain ? { grain } : {}), scope: parseScope(raw.scope), steps, sort };
}

/** The params a chain writes; defaults are left out. */
export function serializeChain(c: Chain): Record<string, string | number> {
  const out: Record<string, string | number> = { chain: c.steps.map(stepStr).join("~") };
  if (c.grain) out.grain = c.grain;
  const scope = scopeStr(c.scope);
  if (scope) out.scope = scope;
  if (c.sort) out.sort = c.sort;
  return out;
}

/** The chain with one more step: a repeated measure and count replaces the old step in place. */
export function addStep(c: Chain | undefined, s: ChainStep): Chain {
  const base: Chain = c ?? { scope: { kind: "city" }, steps: [], sort: 0 };
  const key = `${measureStr(s.measure)}:${s.norm}`;
  const i = base.steps.findIndex((x) => `${measureStr(x.measure)}:${x.norm}` === key);
  const steps = i >= 0 ? base.steps.map((x, j) => (j === i ? s : x)) : [...base.steps, s].slice(-MAX_STEPS);
  return { ...base, steps, sort: Math.min(base.sort, steps.length - 1) };
}

/** The chain without step i; undefined when no step is left. */
export function dropStep(c: Chain, i: number): Chain | undefined {
  const steps = c.steps.filter((_, j) => j !== i);
  if (!steps.length) return undefined;
  const sort = c.sort === i ? 0 : c.sort > i ? c.sort - 1 : c.sort;
  return { ...c, steps, sort };
}
