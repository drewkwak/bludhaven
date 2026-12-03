// Ask's analysis recipes (ADR 0039): the small published tables the recipes read, and the typed
// result each recipe returns. A model only picks a recipe and fills its arguments; the numbers
// come from these files, computed by our code, and the words from templates in the page's
// language. Free of Effect, so the Ask worker and the pipeline share it.

export const ASKFACTS_SCHEMA_VERSION = 1;

/** Four trailing 12-month windows, newest first: [first month, last month] as months since Jan 2000. */
export const ASKFACTS_WINDOWS = 4;

/** Months since January 2000 as "YYYY-MM". */
export const ymOf = (m: number) => `${2000 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;

// ── Building lanes ───────────────────────────────────────────────────────────────────────────────

/**
 * The building measures, by key: each lot's count per window. Keys follow the lot standouts
 * (pipeline lots/peers.ts): a lane total, or a lane and category. HPD problem categories are slugs.
 */
export const LOT_MEASURES = [
  "hpdviol",
  "hpdviol.c",
  "hpdcomp",
  "hpdcomp.heat-hot-water",
  "hpdcomp.unsanitary-condition",
  "hpdcomp.plumbing",
  "hpdcomp.paint-plaster",
  "hpdcomp.water-leak",
  "hpdcomp.door-window",
  "hpdcomp.flooring-stairs",
  "hpdcomp.electric",
  "hpdcomp.appliance",
  "hpdcomp.safety",
  "hpdcomp.elevator",
  "litig",
  "bedbug.units",
  "rodent.active",
  "dobviol",
  "ecb",
  "dobcomp",
  "evict",
  "311",
] as const;
export type LotMeasure = (typeof LOT_MEASURES)[number];

/**
 * Header of lots.bin. Columns follow it in this order: bbl (u32), boro, era (u8), nta, homes (u16),
 * and from v2 built (u16, the year built, 0 unknown).
 */
export interface LotsHeader {
  v: 1 | 2;
  /** Lots in the file (residential lots with at least three homes). */
  n: number;
  /**
   * Per measure, [first, last] month of each window, newest first. Each measure ends at its own
   * last full month, so a source that reports late is never read as a fall.
   */
  windows: Record<LotMeasure, [number, number][]>;
  /** NTA codes; a lot's nta column is an index into this list, 65535 for none. */
  ntas: string[];
  /** The measures published, each as m/<key>.bin under the set's folder. */
  measures: LotMeasure[];
  as_of: string;
}

/** Year-built eras, as the lot standouts group them: 0 unknown, 1 before 1940, 2 1940–1979, 3 1980 on. */
export const ERA_NAMES = ["unknown", "before 1940", "1940 to 1979", "1980 on"] as const;
export const eraOf = (built: number | null | undefined) => (!built ? 0 : built < 1940 ? 1 : built < 1980 ? 2 : 3);

export interface Lots {
  header: LotsHeader;
  /** Block and lot: block × 10,000 + lot. The borough is its own column. */
  bbl: Uint32Array;
  boro: Uint8Array;
  era: Uint8Array;
  nta: Uint16Array;
  homes: Uint16Array;
  /** Year built, 0 unknown (all 0 in a v1 file). */
  built: Uint16Array;
}

const MAGIC_LOTS = 0x464c4842; // "BHLF"
const MAGIC_MEASURE = 0x4d4c4842; // "BHLM"
export const NONE16 = 65535;

const pad4 = (n: number) => (n + 3) & ~3;

export function encodeLots(h: LotsHeader, c: Omit<Lots, "header">): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify({ ...h, v: 2 }));
  const n = h.n;
  const head = 12 + pad4(json.length);
  const size = head + 4 * n + pad4(2 * n) + 4 * n + pad4(2 * n);
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  dv.setUint32(0, MAGIC_LOTS, true);
  dv.setUint32(4, n, true);
  dv.setUint32(8, json.length, true);
  new Uint8Array(buf, 12, json.length).set(json);
  let o = head;
  new Uint32Array(buf, o, n).set(c.bbl);
  o += 4 * n;
  new Uint8Array(buf, o, n).set(c.boro);
  new Uint8Array(buf, o + n, n).set(c.era);
  o += pad4(2 * n);
  new Uint16Array(buf, o, n).set(c.nta);
  o += 2 * n;
  new Uint16Array(buf, o, n).set(c.homes);
  o += pad4(2 * n);
  new Uint16Array(buf, o, n).set(c.built);
  return new Uint8Array(buf);
}

export function decodeLots(b: ArrayBuffer): Lots {
  const dv = new DataView(b);
  if (dv.getUint32(0, true) !== MAGIC_LOTS) throw new Error("not a lots file");
  const n = dv.getUint32(4, true);
  const len = dv.getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 12, len))) as LotsHeader;
  if ((header.v !== 1 && header.v !== 2) || header.n !== n) throw new Error("lots file: bad header");
  let o = 12 + pad4(len);
  const bbl = new Uint32Array(b, o, n);
  o += 4 * n;
  const boro = new Uint8Array(b, o, n);
  const era = new Uint8Array(b, o + n, n);
  o += pad4(2 * n);
  const nta = new Uint16Array(b, o, n);
  o += 2 * n;
  const homes = new Uint16Array(b, o, n);
  o += pad4(2 * n);
  // A v1 file (published before the year column) reads as every year unknown.
  const built = header.v >= 2 ? new Uint16Array(b, o, n) : new Uint16Array(n);
  return { header, bbl, boro, era, nta, homes, built };
}

/** One measure's counts: per window, newest first, one u16 per lot in lots.bin order (capped at 65534). */
export function encodeMeasure(windows: Uint16Array[]): Uint8Array {
  const n = windows[0]?.length ?? 0;
  const buf = new ArrayBuffer(12 + 2 * n * windows.length);
  const dv = new DataView(buf);
  dv.setUint32(0, MAGIC_MEASURE, true);
  dv.setUint32(4, n, true);
  dv.setUint32(8, windows.length, true);
  windows.forEach((w, i) => new Uint16Array(buf, 12 + 2 * n * i, n).set(w));
  return new Uint8Array(buf);
}

export function decodeMeasure(b: ArrayBuffer, n: number): Uint16Array[] {
  const dv = new DataView(b);
  if (dv.getUint32(0, true) !== MAGIC_MEASURE || dv.getUint32(4, true) !== n)
    throw new Error("measure file does not match the lots file");
  const k = dv.getUint32(8, true);
  return Array.from({ length: k }, (_, i) => new Uint16Array(b, 12 + 2 * n * i, n));
}

// ── Neighborhood counts ──────────────────────────────────────────────────────────────────────────

/**
 * Neighborhood measures from the monthly place panel. `effort` names the measure that counts how
 * hard the city looked (inspections), so a rate is read against it and a change in it is flagged.
 */
export const AREA_MEASURES = {
  "rodents.inspections": { dataset: "rodents", measures: ["inspections"] },
  "rodents.active": {
    dataset: "rodents",
    measures: ["inspections.failed-for-rat-activity", "inspections.failed-for-rat-activity-and-other-reason"],
    effort: "rodents.inspections",
  },
  "nypd.complaints": { dataset: "nypd", measures: ["complaints"] },
  "nypd.felony": { dataset: "nypd", measures: ["complaints.felony"] },
  shootings: { dataset: "shootings", measures: ["shootings"] },
  "collisions.crashes": { dataset: "collisions", measures: ["crashes"] },
  "collisions.injured": { dataset: "collisions", measures: ["injured"] },
  "collisions.pedestrians": { dataset: "collisions", measures: ["pedestrians_injured"] },
  "collisions.cyclists": { dataset: "collisions", measures: ["cyclists_injured"] },
} as const satisfies Record<string, { dataset: string; measures: readonly string[]; effort?: string }>;
export type AreaMeasure = keyof typeof AREA_MEASURES;

export interface AreaCounts {
  /** [first, last] month of each window, newest first, ending at the measure's last full month. */
  windows: [number, number][];
  /** NTA -> count per window. */
  nta: Record<string, number[]>;
}

export interface AreasFile {
  v: 1;
  /** Homes per NTA (the panel's housing units). */
  homes: Record<string, number>;
  counts: Partial<Record<AreaMeasure, AreaCounts>>;
  as_of: string;
}

export const isAreasFile = (x: unknown): x is AreasFile =>
  !!x && typeof x === "object" && (x as AreasFile).v === 1 && !!(x as AreasFile).homes && !!(x as AreasFile).counts;

// ── Results ──────────────────────────────────────────────────────────────────────────────────────

/** A measure any recipe reads: a building lane, or a neighborhood count. */
export type RecipeMeasure = LotMeasure | AreaMeasure;
export const isLotMeasure = (k: string): k is LotMeasure => (LOT_MEASURES as readonly string[]).includes(k);
export const isAreaMeasure = (k: string): k is AreaMeasure => k in AREA_MEASURES;

/** Where a recipe looked: the city, a borough (1–5) or an NTA. */
export type RecipeScope = { level: "city" } | { level: "borough"; id: string } | { level: "nta"; id: string };

/**
 * Caveats a recipe attaches; the answer shows every one, in words from templates.
 * - association: two measures go together; the data can't say one causes the other.
 * - effort_changed: the city looked much more or less (inspections moved more than half), so a rate isn't comparable.
 * - small_base: too few records or homes to say much.
 * - buildings_only: building lanes cover residential lots with three or more homes.
 * - uneven: the pattern doesn't hold in every borough.
 */
export const RECIPE_WARNINGS = ["association", "effort_changed", "small_base", "buildings_only", "uneven"] as const;
export type RecipeWarning = (typeof RECIPE_WARNINGS)[number];

/** A group of buildings and its outcome: lots, homes, outcome records, and records per 100 homes. */
export interface BuildingGroup {
  lots: number;
  homes: number;
  n: number;
  per100: number;
}

export interface CompareBuildings {
  kind: "compare_buildings";
  scope: RecipeScope;
  /** The condition that splits the buildings, counted over `window` (its latest 12 months). */
  condition: LotMeasure;
  /** The outcome compared, summed over `outcomeSpan` (its latest 24 months). */
  outcome: LotMeasure;
  window: [number, number];
  outcomeSpan: [number, number];
  /** none: no records of the condition; some: below `cut` per home; many: at or above it. */
  cut: number;
  groups: { none: BuildingGroup; some: BuildingGroup; many: BuildingGroup };
  /** many ÷ none, when both have a rate. */
  ratio: number | null;
  /** Per borough (1–5): the none and many rates, where both groups have at least SMALL_HOMES homes. */
  boroughs: { boro: number; none: number; many: number }[];
  warnings: RecipeWarning[];
}

export interface Change {
  kind: "change";
  measure: RecipeMeasure;
  scope: RecipeScope;
  before: { span: [number, number]; n: number };
  after: { span: [number, number]; n: number };
  /** The same counts for the whole city, to read the place against. */
  city: { before: number; after: number };
  /** For a measure with an effort count (inspections): that count, and the share found, before and after. */
  effort?: { measure: RecipeMeasure; before: number; after: number; shareBefore: number; shareAfter: number };
  /**
   * up / down: beyond what chance and the city's own change explain; flat: within them;
   * unclear: the effort changed too much to read the rate.
   */
  verdict: "up" | "down" | "flat" | "unclear";
  /** The place's change as a ratio (after ÷ before), and the city's. */
  ratio: number | null;
  cityRatio: number | null;
  /** Every 12-month window held, newest first (four years), for "which year had the most". */
  years?: { span: [number, number]; n: number }[];
  /** The question asked when (which year had the most), so the page leads with the peak year. */
  asked?: "when";
  warnings: RecipeWarning[];
}

export interface RatePlace {
  id: string;
  homes: number;
  n: number;
  per1000: number;
}

export interface Rate {
  kind: "rate";
  measure: RecipeMeasure;
  span: [number, number];
  /** "one": the named places; "top" / "bottom": the ranking within the scope. */
  mode: "one" | "top" | "bottom";
  scope: RecipeScope;
  places: RatePlace[];
  /** The scope's (or the city's) pooled rate, for comparison. */
  base: { n: number; homes: number; per1000: number };
  /** How many places were ranked (places under MIN_HOMES are left out). */
  ranked: number;
  warnings: RecipeWarning[];
}

/** What a group of buildings is like: how many, how old and how big. */
export interface BuildingProfile {
  lots: number;
  homes: number;
  /** Buildings with a known year built, and their median year and mean age in years. */
  known: number;
  medianYear: number | null;
  meanAge: number | null;
  /** Shares of buildings (with a known year) built before 1940, 1940 to 1979, and 1980 on, in percent. */
  eras: [number, number, number];
  /** Median homes per building. */
  medianHomes: number;
}

export interface ProfileBuildings {
  kind: "profile_buildings";
  scope: RecipeScope;
  /** The condition that picks the buildings, counted over `window` (its latest 12 months). */
  condition: LotMeasure;
  window: [number, number];
  /**
   * none: no records; some / many: below or at the median per-home rate among buildings with any;
   * most: the top tenth by per-home rate; all: every building in scope.
   */
  groups: {
    none: BuildingProfile;
    some: BuildingProfile;
    many: BuildingProfile;
    most: BuildingProfile;
    all: BuildingProfile;
  };
  /** The year the ages count from. */
  year: number;
  warnings: RecipeWarning[];
}

export type Analysis = CompareBuildings | Change | Rate | ProfileBuildings;

/** Places with fewer homes than this are left out of ranks (airports, parks, cemeteries; ADR 0014). */
export const MIN_HOMES = 500;
/** A building group with fewer homes than this is too small to compare. */
export const SMALL_HOMES = 2000;
