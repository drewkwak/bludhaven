// Turns URL state plus cubes into what every panel draws: per-area values, changes, margins and
// classes. One pure function, so the map, legend, lanes, table and dossier always agree.
import { CubeFlag, rankable, NO_VALUE, type Basis, type Cube, type CubeEntry, type DatasetManifest, type Level, type ViewSearch } from "@bludhaven/schema";

export interface LevelInfo {
  level: Level;
  cubeKey: string;
  entry: CubeEntry;
  years: number[];
  /** Years Change can compare to the baseline: ACS 5-year spans must not overlap. */
  changeYears: number[];
  baselines: number[];
}

export const LEVEL_CUBES: Partial<Record<Level, string>> = {
  tract: "acs5.tract.2020",
  nta: "acs5_nta.nta.2020",
  zip: "acs5.zip.2020",
};
export const DEFAULT_BASELINE = 2010;

export function levelInfo(rent: DatasetManifest, level: Level): LevelInfo | undefined {
  const cubeKey = LEVEL_CUBES[level];
  const entry = cubeKey ? rent.cubes[cubeKey] : undefined;
  if (!cubeKey || !entry) return undefined;
  const years = (rent.years[level] ?? []).filter((y) => entry.slices[y]);
  const baselines = years.filter((y) => years.some((x) => x - y >= 5));
  return { level, cubeKey, entry, years, baselines, changeYears: years };
}

export interface Resolved {
  info: LevelInfo;
  lens: "amount" | "change";
  year: number;
  from: number;
  basis: Basis;
}

/** Resolve defaults and clamp anything a hand-edited URL got wrong. */
export function resolve(rent: DatasetManifest, s: ViewSearch): Resolved | undefined {
  const info = levelInfo(rent, s.level) ?? levelInfo(rent, "tract");
  if (!info) return undefined;
  const latest = info.years[info.years.length - 1]!;
  let lens = s.lens;
  const baselines = info.baselines;
  if (lens === "change" && baselines.length === 0) lens = "amount";
  let from = s.from ?? (baselines.includes(DEFAULT_BASELINE) ? DEFAULT_BASELINE : baselines[0] ?? latest);
  if (!baselines.includes(from)) from = baselines.reduce((a, b) => (Math.abs(b - from) < Math.abs(a - from) ? b : a), baselines[0] ?? latest);
  let year = s.year ?? latest;
  if (!info.years.includes(year)) year = info.years.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a), latest);
  if (lens === "change" && year - from < 5) year = info.years.find((y) => y - from >= 5) ?? latest;
  const basis: Basis = s.dollars === "nominal" ? "nominal" : s.cpi === "rent" ? "real-rent" : "real-all";
  return { info, lens, year, from, basis };
}

export interface Area {
  value: number | null;
  moe: number | null;
  top: boolean;
  xw: boolean;
  /** Percent change since the baseline, after inflation in the chosen basis. */
  change: number | null;
  changeMoe: number | null;
  clear: boolean;
  /** Ramp class 0..6, -1 no data. */
  k: number;
  /** False when the quality step held the area out of ranks (C13): a wide margin, a pileup. */
  rank?: boolean;
}

/** Whether an area may be ranked: drawn and in the dossier either way (ADR 0019). */
export const inRank = (a: Area) => a.rank !== false;

/**
 * True for a 2020 NTA code whose area is mostly homes ("BK0101"). City Planning numbers the
 * non-residential areas of each district from 50 up: 51 Rikers Island, 61 special areas (the Navy
 * Yard, the UN, Sunnyside Yards), 71 cemeteries, 81 airports, 91 to 93 parks. A median rent or a rate
 * per resident there rests on a handful of homes, so rankings of neighborhoods leave them out.
 */
export const isResidentialNta = (id: string) => {
  const n = Number(id.slice(-2));
  return !Number.isFinite(n) || n < 50;
};
/**
 * What a non-residential neighborhood is, from its 2020 NTA code (see isResidentialNta), as a phrase
 * that follows "it's": "a park", "an airport". Undefined where people live.
 */
export const ntaUse = (id: string): string | undefined => {
  const n = Number(id.slice(-2));
  if (!Number.isFinite(n) || n < 50) return undefined;
  return n < 60 ? "Rikers Island, a jail" : n < 70 ? "mostly rail yards, campuses or other places that aren't homes"
    : n < 80 ? "a cemetery" : n < 90 ? "an airport" : "a park";
};

/**
 * What a tract or neighborhood is when few or no people live there (a park, an airport), so the map
 * and cards can say why rent is blank and why a count is from visitors rather than neighbors. A
 * tract takes its neighborhood's use. ZIP codes have none.
 */
export const placeUse = (level: string, id: string, places?: { tract: Record<string, readonly unknown[] | undefined> }): string | undefined => {
  const nta = level === "nta" ? id : level === "tract" ? places?.tract[id]?.[1] : undefined;
  return typeof nta === "string" ? ntaUse(nta) : undefined;
};

/** Whether an area at this level may be ranked as a place people live. */
/** Whether a place may rank: a neighborhood that is mostly homes, or a tract inside one (when `ntaOf` knows it). */
export const rankablePlace = (level: string, id: string, ntaOf?: (tract: string) => string | undefined) => {
  if (level === "nta") return isResidentialNta(id);
  const n = level === "tract" ? ntaOf?.(id) : undefined;
  return !n || isResidentialNta(n);
};

export interface Frame {
  ids: string[];
  areas: Area[];
  breaks: readonly number[];
}

const classOf = (v: number, breaks: readonly number[]) => {
  let k = 0;
  while (k < breaks.length && v >= breaks[k]!) k++;
  return k;
};

/** The class breaks a view colors by: change in percent, or amount in the chosen dollars. */
export function breaksOf(rent: DatasetManifest, level: Level, lens: "amount" | "change", basis: Basis): readonly number[] {
  const bk = rent.breaks[level];
  return lens === "change" ? (bk?.change?.pct ?? [-30, -15, -2, 2, 15, 30]) : (bk?.amount?.[basis] ?? bk?.amount?.["real-all"] ?? []);
}

export function frame(r: Resolved, rent: DatasetManifest, ids: string[], cur: Cube, base: Cube | undefined): Frame {
  return classify(r.lens, breaksOf(rent, r.info.level, r.lens, r.basis), ids, cur, base);
}

/** Census reliability: a 90% margin under about half the estimate (CV = MOE / 1.645 / value <= 30%). */
export const RELIABLE_CV = 0.3;
export const reliable = (v: number | null, moe: number | null) => v == null || moe == null || v <= 0 || moe / 1.645 / v <= RELIABLE_CV;

/** The per-area values, changes and classes. Also run on the server, for the map picture. */
export function classify(lens: "amount" | "change", breaks: readonly number[], ids: string[], cur: Cube, base: Cube | undefined): Frame {
  const y = cur.years[0]!;
  const b = base?.years[0];
  const areas: Area[] = [];
  for (let i = 0; i < ids.length; i++) {
    const v = y.value[i]!;
    const m = y.moe[i]!;
    const f = y.flags[i]!;
    const value = v === NO_VALUE ? null : v;
    const moe = m === NO_VALUE ? null : m;
    const top = (f & CubeFlag.topCoded) !== 0;
    let change: number | null = null;
    let changeMoe: number | null = null;
    let clear = false;
    // A survey estimate with a coefficient of variation over 30% is one the Census Bureau calls
    // unreliable: drawn and in the dossier, but never at the top or bottom of a ranking.
    let sure = reliable(value, moe);
    if (b && value != null) {
      const v0 = b.value[i]!;
      const f0 = b.flags[i]!;
      if (v0 !== NO_VALUE && v0 > 0 && !(f0 & CubeFlag.topCoded) && !top) {
        change = (value / v0 - 1) * 100;
        const m0 = b.moe[i]! === NO_VALUE ? 0 : b.moe[i]!;
        changeMoe = (Math.sqrt(m0 * m0 + (moe ?? 0) ** 2) / v0) * 100;
        clear = Math.abs(change) > changeMoe;
        sure &&= reliable(v0, b.moe[i]! === NO_VALUE ? null : b.moe[i]!);
        // A ranking of changes ranks the change, so the change must pass the same test: a +288% whose
        // margin is +/-190 points is a guess, even when both rents squeak under the line on their own.
        if (lens === "change") sure &&= reliable(Math.abs(change), changeMoe);
      }
    }
    let k = -1;
    if (lens === "amount" && value != null) k = classOf(value, breaks);
    if (lens === "change" && change != null) k = classOf(change, breaks);
    areas[i] = { value, moe, top, xw: (f & CubeFlag.crosswalked) !== 0, change, changeMoe, clear, k, rank: rankable(f) && sure };
  }
  return { ids, areas, breaks };
}

/** Relief height (UI plan): Amount (value − 750) × 0.3 m capped at 420; Change 30 + 10 × |change|. */
export function heightOf(lens: "amount" | "change", a: Area) {
  if (lens === "amount") return a.value == null ? 0 : Math.min(420, Math.max(40, a.value - 750) * 0.3);
  return a.change == null ? 0 : 30 + 10 * Math.abs(a.change);
}
