// Chains of searches (C14, ADR 0041): steps over one level of areas, each a measure counted one way
// and a keep rule. Keep rules only mark areas (the set); every count, rank, city rate and link is read
// over all areas of the level, so a filter can never make a link look stronger than it is. Pure, so
// the list, the map, the chart and the tests always agree; lib/chainLoad reads the data.
import type { ChainGrain, ChainNorm, ChainStep, Keep } from "@bludhaven/schema";
import { MIN_LINK_AREAS } from "@bludhaven/schema";
import { BORO_CODE_TO_FIPS } from "./geo";
import { rhoInterval, spearman } from "./join";

/** One area of the level, with the bases a count is divided by. */
export interface ChainArea {
  id: string;
  name: string;
  /** County FIPS of its borough. */
  boro: string;
  pop: number | null;
  homes: number | null;
  km2: number | null;
  /** A business district (more jobs than twice its residents): a rate per resident there counts commuters. */
  busy?: boolean;
}

/** One step's measure, read for every area: a count (records) or a value (a median, a share). */
export interface ChainCol {
  label: string;
  unit: "count" | "value";
  /** How the measure is counted when the step says `d`. */
  base: Exclude<ChainNorm, "d">;
  year: number;
  /** By area id; missing or null where the source has nothing. */
  values: Record<string, number | null | undefined>;
  dataset: string;
  /** The source's own figure for the whole city (the Census's citywide median income), used over a median of areas. */
  city?: number | null;
}

/** Fewest residents (or homes, or km²) an area needs for a rate: under it, a handful of records swing it. */
export const MIN_BASE: Record<ChainGrain, { res: number; homes: number; km2: number }> = {
  tract: { res: 500, homes: 200, km2: 0.05 },
  nta: { res: 500, homes: 200, km2: 0.25 },
  // ZIPs this small are airports, parks and business districts (JFK is one).
  zip: { res: 2000, homes: 800, km2: 0.25 },
};
/** Rates are per this many of each base. */
export const PER: Record<"res" | "homes" | "km2", number> = { res: 10000, homes: 1000, km2: 1 };

export type LinkWord = "too_few" | "none" | "weak" | "moderate" | "strong";

/** Plain words for a rank correlation: never "strong" on a few areas or an interval that crosses zero. */
export function linkWord(rho: number | null, n: number, ci?: [number, number]): LinkWord {
  if (rho == null || n < MIN_LINK_AREAS) return "too_few";
  const r = Math.abs(rho);
  if (r < 0.2 || (ci && ci[0] < 0 && ci[1] > 0)) return "none";
  if (r < 0.4) return "weak";
  return r < 0.65 ? "moderate" : "strong";
}

/** The norm a step is counted by: its own, or the measure's default. A value (a median) is never divided. */
export function normOf(step: Pick<ChainStep, "norm">, col: Pick<ChainCol, "unit" | "base">): Exclude<ChainNorm, "d"> {
  if (col.unit === "value") return "raw";
  return step.norm === "d" ? col.base : step.norm;
}

const BASE = {
  res: (a: ChainArea) => a.pop,
  homes: (a: ChainArea) => a.homes,
  km2: (a: ChainArea) => a.km2,
  raw: () => 1,
};
const baseOf = (a: ChainArea, norm: Exclude<ChainNorm, "d">) => BASE[norm](a);

/** An area's value for a step, or null when it has no record or its base is too small to carry a rate. */
export function valueOf(
  a: ChainArea,
  raw: number | null | undefined,
  norm: Exclude<ChainNorm, "d">,
  grain: ChainGrain,
): number | null {
  if (raw == null || !Number.isFinite(raw)) return null;
  if (norm === "raw") return raw;
  // ADR 0032: per resident, a business district would lead on its commuters and visitors.
  if (norm === "res" && a.busy) return null;
  const b = baseOf(a, norm);
  if (b == null || b < MIN_BASE[grain][norm]) return null;
  return (raw * PER[norm]) / b;
}

export interface StepOut {
  norm: Exclude<ChainNorm, "d">;
  /** The keep rule that ran: an "any" that kept every area runs as "above" (see `upgraded`). */
  keep: Keep;
  value?: number;
  /** The rule asked for, when it was swapped because it would have kept every area. */
  upgraded?: Keep;
  /** The city rate: every area's records over every area's base (raw: the median area). */
  city: number | null;
  /** Areas with a value, and those left out for a base too small. */
  n: number;
  small: number;
  /** Areas in the set after this step (the funnel). */
  left: number;
}

export interface Link {
  /** The step compared with the first. */
  step: number;
  rho: number | null;
  ci?: [number, number];
  n: number;
  word: LinkWord;
  /** The same link inside each borough with enough areas, by FIPS. */
  boros: { boro: string; rho: number; n: number; word: LinkWord }[];
  /** Areas the other steps keep, and how many of them are above the city on this step. */
  of: number;
  above: number;
  /** Those areas' pooled rate against the rest's, on this step (null for raw values or no filter). */
  ratio: number | null;
}

export interface ChainRow {
  id: string;
  name: string;
  boro: string;
  vals: (number | null)[];
  kept: boolean;
  /** Steps passed in order: 2 = in the set after steps 1 and 2. */
  through: number;
}

export interface ChainOut {
  grain: ChainGrain;
  steps: StepOut[];
  /** Every area of the level, sorted by the sort step (set first, highest first). */
  rows: ChainRow[];
  kept: number;
  /** Areas with a value on every step: what "of n" counts. */
  eligible: number;
  links: Link[];
  /** Two steps read the same source: a link between them is partly the same records twice. */
  sameSource: boolean;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b),
    k = s.length >> 1;
  const hi = s[k] ?? 0;
  return s.length % 2 ? hi : ((s[k - 1] ?? hi) + hi) / 2;
};

/** Every area's records over every area's base, per the norm's unit; the median for raw values. */
export function cityRate(
  areas: readonly ChainArea[],
  col: ChainCol,
  norm: Exclude<ChainNorm, "d">,
  vals: readonly (number | null)[],
): number | null {
  if (col.unit === "value" && col.city != null) return col.city;
  if (norm === "raw" || col.unit === "value") return median(vals.filter((v): v is number => v != null));
  let n = 0,
    d = 0;
  areas.forEach((a, i) => {
    if (vals[i] == null) return;
    n += col.values[a.id] ?? 0;
    d += baseOf(a, norm) ?? 0;
  });
  return d ? (n * PER[norm]) / d : null;
}

/** The city rate over every area of the level, when the stack runs over a borough's or a neighborhood's. */
function cityOf(
  at: { areas: readonly ChainArea[]; cityAreas: readonly ChainArea[]; grain: ChainGrain },
  col: ChainCol,
  norm: Exclude<ChainNorm, "d">,
  v: readonly (number | null)[],
): number | null {
  const { areas, cityAreas, grain } = at;
  if (cityAreas === areas) return cityRate(areas, col, norm, v);
  return cityRate(cityAreas, col, norm, cityAreas.map((a) => valueOf(a, col.values[a.id], norm, grain)));
}

interface MaskIn {
  vals: readonly (number | null)[];
  raw: readonly (number | null)[];
  keep: Keep;
  value?: number;
  city: number | null;
}

function keepMask({ vals, raw, keep, value, city }: MaskIn): boolean[] {
  const has = (v: number | null | undefined): v is number => v != null;
  switch (keep) {
    case "show":
      return vals.map(() => true);
    case "ge":
      return vals.map((v) => has(v) && v >= (value ?? Infinity));
    case "le":
      return vals.map((v) => has(v) && v <= (value ?? -Infinity));
    case "above":
      return vals.map((v) => has(v) && city != null && v > city);
    case "below":
      return vals.map((v) => has(v) && city != null && v < city);
    // Only areas that carry a value: a park with no complaints is not a quiet place to live.
    case "any":
      return raw.map((v, i) => has(v) && has(vals[i]) && v > 0);
    case "none":
      return raw.map((v, i) => has(v) && has(vals[i]) && v === 0);
    case "top":
    case "bottom": {
      const sign = keep === "top" ? -1 : 1;
      const order = vals.flatMap((v, i) => (has(v) ? [{ i, v }] : [])).sort((x, y) => sign * (x.v - y.v));
      const out = vals.map(() => false);
      order.slice(0, value).forEach((x) => (out[x.i] = true));
      return out;
    }
  }
}

/**
 * The link between two columns over the areas with a value on every step, citywide and in each
 * borough: one count of areas for the whole panel (QA-395).
 */
function linkOf(
  areas: readonly ChainArea[],
  a: readonly (number | null)[],
  b: readonly (number | null)[],
  every: readonly boolean[],
) {
  const pairs: { boro: string; a: number; b: number }[] = [];
  areas.forEach((x, i) => {
    const p = a[i],
      q = b[i];
    if (p != null && q != null && every[i] === true) pairs.push({ boro: x.boro, a: p, b: q });
  });
  const rhoOf = (ps: typeof pairs) =>
    spearman(
      ps.map((p) => p.a),
      ps.map((p) => p.b),
    );
  const rho = rhoOf(pairs);
  const ci = rho == null ? undefined : rhoInterval(rho, pairs.length);
  const boros = [...new Set(pairs.map((p) => p.boro))].sort().flatMap((boro) => {
    const ps = pairs.filter((p) => p.boro === boro);
    const r = ps.length >= MIN_LINK_AREAS ? rhoOf(ps) : null;
    return r == null ? [] : [{ boro, rho: r, n: ps.length, word: linkWord(r, ps.length, rhoInterval(r, ps.length)) }];
  });
  return { rho, ci, n: pairs.length, word: linkWord(rho, pairs.length, ci), boros };
}

export interface ChainIn {
  grain: ChainGrain;
  areas: readonly ChainArea[];
  /** Each step with its measure read for every area. */
  steps: readonly { step: ChainStep; col: ChainCol }[];
  /** The step whose column orders the list. */
  sort?: number;
  /**
   * Every area of the level citywide: "the city rate" and "the city median" are read over these, never
   * over a borough's or a neighborhood's own areas. Defaults to `areas`.
   */
  cityAreas?: readonly ChainArea[];
}

interface Cell {
  col: ChainCol;
  v: (number | null)[];
  mask: boolean[];
  out: StepOut;
}

/** How many steps area i got through, in order: the stack's plates light what each step left. */
function throughOf(cells: readonly Cell[], i: number): number {
  const j = cells.findIndex((c) => c.mask[i] !== true || c.v[i] == null);
  return j < 0 ? cells.length : j;
}

/** Each step's norm and its value in every area. */
const valuesOf = (grain: ChainGrain, areas: readonly ChainArea[], steps: ChainIn["steps"]) =>
  steps.map(({ step: st, col }) => {
    const norm = normOf(st, col);
    return { norm, v: areas.map((a) => valueOf(a, col.values[a.id], norm, grain)) };
  });

/** Runs a chain's steps over every area: values, city rates, the set, and each step's link with the first. */
export function runChain({ grain, areas, steps, sort = 0, cityAreas = areas }: ChainIn): ChainOut {
  const pre = valuesOf(grain, areas, steps);
  // The stack starts from the areas with a value on every step: a layer never holds more areas
  // than the start line says (an area too small for one step's rate is out from the start).
  let set = areas.map((_, i) => pre.every((p) => p.v[i] != null));
  const cells: Cell[] = steps.map(({ step: st, col }, j) => {
    const { norm, v } = pre[j] ?? { norm: normOf(st, col), v: [] };
    const raw = areas.map((a) => col.values[a.id] ?? null);
    const city = cityOf({ areas, cityAreas, grain }, col, norm, v);
    let keep = st.keep,
      upgraded: Keep | undefined;
    let mask = keepMask({ vals: v, raw, keep, value: st.value, city });
    // "Any" that drops none of the set so far, or "none" that drops all of it, says nothing (noise
    // complaints happen everywhere): keep the areas above (or below) the city rate instead, and say so.
    const before = set.filter(Boolean).length;
    const after = set.filter((x, i) => x && mask[i]).length;
    if ((keep === "any" && after === before) || (keep === "none" && after === 0)) {
      upgraded = keep;
      keep = keep === "any" ? "above" : "below";
      mask = keepMask({ vals: v, raw, keep, city });
    }
    // An area with no value on a step (too few residents, no records) is never in the set.
    set = set.map((x, i) => x && mask[i] === true && v[i] != null);
    const small = raw.filter((x, i) => x != null && v[i] == null).length;
    const out: StepOut = {
      norm,
      keep,
      ...(st.value !== undefined && keep === st.keep ? { value: st.value } : {}),
      ...(upgraded ? { upgraded } : {}),
      city,
      n: v.filter((x) => x != null).length,
      small,
      left: set.filter(Boolean).length,
    };
    return { col, v, mask, out };
  });
  const rows: ChainRow[] = areas.map((a, i) => ({
    id: a.id,
    name: a.name,
    boro: a.boro,
    vals: cells.map((c) => c.v[i] ?? null),
    kept: set[i] === true,
    through: throughOf(cells, i),
  }));
  const s = Math.min(sort, steps.length - 1);
  // A step that keeps the low end ("low-income", "bottom 10") lists lowest first.
  const keep = steps[s]?.step.keep;
  const dir = keep === "below" || keep === "bottom" || keep === "le" ? -1 : 1;
  rows.sort(
    (x, y) =>
      Number(y.kept) - Number(x.kept) ||
      dir * ((y.vals[s] ?? -dir * Infinity) - (x.vals[s] ?? -dir * Infinity)) ||
      x.id.localeCompare(y.id),
  );
  const [head, ...rest] = cells;
  const every = areas.map((_, i) => cells.every((c) => c.v[i] != null));
  const eligible = every.filter(Boolean).length;
  const links: Link[] = head
    ? rest.map((c, k) => {
        const j = k + 1;
        const city = c.out.city;
        // The set the other steps make, so a step is never compared with areas it picked itself.
        // Only areas the stack starts from: one left out first never counts toward a layer's set.
        const others = areas.map((_, i) => every[i] === true && cells.every((o, q) => q === j || o.mask[i] === true));
        const of = others.filter(Boolean).length;
        const above = city == null ? 0 : c.v.filter((v, i) => others[i] && v != null && v > city).length;
        return {
          step: j,
          ...linkOf(areas, head.v, c.v, every),
          of,
          above,
          // The rest is only areas the stack starts from; with none left over there is nothing to compare (QA-498).
          ratio:
            of < eligible
              ? pooledRatio({ areas, col: c.col, norm: c.out.norm, vals: c.v.map((v, i) => (every[i] ? v : null)), set: others }) : null,
        };
      })
    : [];
  const ds = cells.map((c) => c.col.dataset);
  return {
    grain,
    steps: cells.map((c) => c.out),
    rows,
    kept: set.filter(Boolean).length,
    eligible,
    links,
    sameSource: new Set(ds).size < ds.length,
  };
}

/** The set's records over its base against the other areas' the same way: "1.4 times the rest". */
function pooledRatio({
  areas,
  col,
  norm,
  vals,
  set,
}: {
  areas: readonly ChainArea[];
  col: ChainCol;
  norm: Exclude<ChainNorm, "d">;
  vals: readonly (number | null)[];
  set: readonly boolean[];
}): number | null {
  if (norm === "raw" || col.unit === "value") return null;
  let ni = 0,
    di = 0,
    no = 0,
    dn = 0;
  areas.forEach((a, i) => {
    if (vals[i] == null) return;
    const n = col.values[a.id] ?? 0,
      d = baseOf(a, norm) ?? 0;
    if (set[i]) {
      ni += n;
      di += d;
    } else {
      no += n;
      dn += d;
    }
  });
  return di && dn && no ? ni / di / (no / dn) : null;
}

/**
 * The level a chain runs at: the one asked for when every step has it, else neighborhoods when every
 * step can be read by neighborhood (tract counts add up into them), else ZIP codes, else tracts.
 * Undefined when no level holds every step (a ZIP-only count beside a tract-only one).
 */
export function pickGrain(have: readonly Set<ChainGrain>[], asked?: ChainGrain): ChainGrain | undefined {
  const ok = (g: ChainGrain) => have.every((h) => h.has(g) || (g === "nta" && h.has("tract")));
  if (asked && ok(asked)) return asked;
  return (["nta", "zip", "tract"] as const).find(ok);
}

/** County FIPS of a ZIP code's borough, by its prefix; undefined outside the five. */
export function zipBoro(zip: string): string | undefined {
  if (/^10[0-2]/.test(zip)) return "36061";
  if (zip.startsWith("103")) return "36085";
  if (zip.startsWith("104")) return "36005";
  if (zip.startsWith("112")) return "36047";
  if (/^11[0-6]/.test(zip)) return "36081";
  return undefined;
}
const BORO_CODES: Readonly<Record<string, string>> = BORO_CODE_TO_FIPS;
/** County FIPS of a neighborhood code's borough. */
export const ntaBoro = (nta: string): string | undefined => BORO_CODES[nta.slice(0, 2)];

/** The areas listed and mapped: the set, or with one layer that keeps none, every area ranked by it (QA-463). */
export function shownRows(out: ChainOut, sort: number): ChainRow[] {
  const all = out.kept === 0 && out.steps.length === 1;
  return out.rows.filter((row) => (all || row.kept) && row.vals[sort] != null);
}
