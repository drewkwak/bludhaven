// C7: routes and URL state. Everything that changes what is drawn is a typed search param, so a
// shared link renders the same view and the server can render it. Bad values fall back to
// defaults and never throw.
import { LEVELS, type Level } from "./geo-codes";
import { parseQuery, serializeQuery, type Query } from "./query";
import { ENCODINGS, type Encoding } from "./encoding";
import { parseChain, serializeChain, type Chain } from "./chain";

export const LENSES = ["amount", "change"] as const;
export type Lens = (typeof LENSES)[number];
export const VIEWS = ["map", "chart", "table"] as const;
export type View = (typeof VIEWS)[number];
/** Layer ids: "rent", "boro", or any dataset id in the catalog (validated by the app). */
export const LAYERS = ["rent", "boro"] as const;
export type LayerId = string;
/** Tier 1 ids are short ("hpd"); tier 2 ids are hyphenated slugs up to 32 characters ("dob-safety-violations"). */
export const LAYER_RE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
export const SEL_KINDS = ["tract", "nta", "zip", "borough", "bbl", "nycha"] as const;
export type SelKind = (typeof SEL_KINDS)[number];

/** Named sets a question can build on (C7). */
export const SETS = ["nycha"] as const;
export type SetId = (typeof SETS)[number];
export const RELATIONS = ["around", "inside", "outside", "compare"] as const;
export type Relation = (typeof RELATIONS)[number];

/** How a "where" step picks tracts by a second dataset (C7, ADR 0012). */
export const WHERE_CMPS = ["top", "bottom", "any", "none", "vs"] as const;
export type WhereCmp = (typeof WHERE_CMPS)[number];

/**
 * One step of a stacked question. A set step puts a named set on the map; a measure step answers a
 * measure for tracts related to an earlier step (ref is that step's index). A where step joins a
 * second dataset on the area: it lights the areas where that dataset is in its top or bottom fifth,
 * has any, or has none, and the primary layer colors them; "vs" lights every area and compares the
 * two measures. x is the second dataset's category key, or for rent its lens ("amount", "change").
 * This is the shape the Ask model emits too, so typed and generated questions build the same stack.
 */
export type Step =
  | { kind: "set"; set: SetId }
  /** measure "rent" measures rent; "layer" measures the primary dataset (shootings around NYCHA). */
  | { kind: "measure"; measure: "rent" | "layer"; rel: Relation; ref: number }
  | { kind: "where"; dataset: string; cmp: WhereCmp; x?: string };

const X_RE = /^[a-z0-9_-]{1,48}$/;

export function parseSteps(v: unknown): Step[] {
  if (typeof v !== "string" || !v) return [];
  const out: Step[] = [];
  for (const part of v.split("~").slice(0, 6)) {
    const [k, a, b, c] = part.split(".");
    if (k === "s" && (SETS as readonly string[]).includes(a ?? "")) out.push({ kind: "set", set: a as SetId });
    else if (k === "m" && (a === "rent" || a === "layer") && (RELATIONS as readonly string[]).includes(b ?? "")) {
      const ref = Number(c);
      if (Number.isInteger(ref) && ref >= 0 && ref < out.length && out[ref]!.kind === "set") out.push({ kind: "measure", measure: a, rel: b as Relation, ref });
    } else if (k === "w" && LAYER_RE.test(a ?? "") && (WHERE_CMPS as readonly string[]).includes(b ?? "") && !out.some((x) => x.kind === "where")) {
      // One join per question: a second where step would be a three-way join the app does not draw.
      out.push({ kind: "where", dataset: a!, cmp: b as WhereCmp, ...(c && X_RE.test(c) ? { x: c } : {}) });
    }
  }
  return out;
}
const stepStr = (s: Step) =>
  s.kind === "set" ? `s.${s.set}` : s.kind === "measure" ? `m.${s.measure}.${s.rel}.${s.ref}` : `w.${s.dataset}.${s.cmp}${s.x ? `.${s.x}` : ""}`;
export const serializeSteps = (steps: Step[]) => steps.map(stepStr).join("~");

/** The join step of a question, if it has one. */
export const whereStep = (steps: Step[]) => steps.find((s): s is Extract<Step, { kind: "where" }> => s.kind === "where");

export interface Camera {
  zoom: number;
  lat: number;
  lon: number;
}

export interface ViewSearch {
  level: Level;
  /** The shown year; undefined means the latest year with data. */
  year?: number;
  /** The baseline year for Change; undefined means the default baseline. */
  from?: number;
  dollars: "real" | "nominal";
  cpi: "all" | "rent";
  lens: Lens;
  classes: 5 | 7;
  view: View;
  /** Up to 4 typed ids such as tract:36047042500. */
  sel: string[];
  layers: LayerId[];
  relief: boolean;
  z?: Camera;
  pitch?: number;
  bearing?: number;
  /** A place the view is focused on: everything outside it is dimmed (nta:BK0302, borough:36047, zip:11216). */
  focus?: string;
  /** A superlative question ("where did rent rise most", "cheapest in Queens"): light the top or bottom ten. */
  rank?: "top" | "bottom";
  /** The original question text, for display only. */
  q?: string;
  /** A dataset's category when the dataset colors the map (nypd: felony, misdemeanor, violation). */
  cat?: string;
  /** An owner network shown on the map as rings at its lots (ADR 0013): a 10-hex-digit id. */
  net?: string;
  /** A stacked question: each step builds on earlier ones. */
  steps: Step[];
  /** Rail open (analyst level). */
  rail: boolean;
  /**
   * The full workspace on the city view (ADR 0027). Without it, a view with no question, place or
   * step opens on the first-timer guide (a question to fill in), not the map's controls.
   */
  explore: boolean;
  /**
   * The answer on its own (ADR 0029): set when a question comes from the first-timer guide. The
   * workspace drops the casefile rail, the question chips and the timeline, and puts the answer
   * first on a phone. "Explore the data" clears it. Older links read as false.
   */
  simple: boolean;
  /**
   * A mark picked by hand (ADR 0019): "areas" puts a hex or faded view back on plain classes.
   * Absent means the mark follows from the measure (encodingOf).
   */
  enc?: Encoding;
  /**
   * The view as the grammar says it (C11, ADR 0015): `op`, `e`, `m`, `t` and `norm` in the URL.
   * Absent on older links, whose query the app derives with queryOf.
   */
  query?: Query;
  /**
   * A chain of stacked searches over one level of areas (C14, ADR 0041): `grain`, `scope`, `chain`
   * and `sort` in the URL. Absent on links without one.
   */
  chain?: Chain;
}

export const DEFAULT_SEARCH: ViewSearch = {
  level: "tract",
  dollars: "real",
  cpi: "all",
  lens: "change",
  classes: 7,
  view: "map",
  sel: [],
  layers: ["rent", "boro"],
  relief: false,
  steps: [],
  rail: false,
  explore: false,
  simple: false,
};

const pick = <T extends string>(all: readonly T[], v: unknown, d: T): T =>
  typeof v === "string" && (all as readonly string[]).includes(v) ? (v as T) : d;

const int = (v: unknown, lo: number, hi: number): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= lo && n <= hi ? n : undefined;
};
const num = (v: unknown, lo: number, hi: number): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};
const list = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : typeof v === "string" && v !== ""
      ? v.split(",")
      : [];

/**
 * Places a view selects at most. Picking by hand stops at four columns; a comparison of
 * neighborhoods by name carries every part of each ("Astoria vs Harlem" is six NTAs, ADR 0036).
 */
export const MAX_SEL = 8;
const SEL_RE = /^(tract|nta|zip|borough|bbl|nycha):[A-Za-z0-9]{1,12}$/;

export function parseSel(id: string): { kind: SelKind; id: string } | undefined {
  if (!SEL_RE.test(id)) return undefined;
  const [kind, rest] = id.split(":") as [SelKind, string];
  return { kind, id: rest };
}

/**
 * A saved view (a Casefile step, a report section) as a patch that restores it exactly: question
 * keys the saved view lacks are cleared, so a focus or year from the current view can't linger.
 * The camera is left alone.
 */
export function restoreSearch(raw: Record<string, unknown>): Partial<ViewSearch> {
  return { year: undefined, from: undefined, focus: undefined, rank: undefined, q: undefined, cat: undefined, net: undefined, enc: undefined, chain: undefined, ...parseSearch(raw) };
}

export function parseSearch(raw: Record<string, unknown>): ViewSearch {
  const s: ViewSearch = {
    level: pick(Object.keys(LEVELS) as Level[], raw.level, DEFAULT_SEARCH.level),
    dollars: pick(["real", "nominal"] as const, raw.dollars, "real"),
    cpi: pick(["all", "rent"] as const, raw.cpi, "all"),
    lens: pick(LENSES, raw.lens, DEFAULT_SEARCH.lens),
    classes: int(raw.classes, 5, 7) === 5 ? 5 : 7,
    view: pick(VIEWS, raw.view, "map"),
    sel: [...new Set(list(raw.sel).filter((x) => SEL_RE.test(x)))].slice(0, MAX_SEL),
    layers:
      raw.layers === undefined
        ? DEFAULT_SEARCH.layers
        : [...new Set(list(raw.layers).filter((x) => LAYER_RE.test(x)))].slice(0, 6),
    relief: raw.relief === 1 || raw.relief === "1" || raw.relief === true,
    steps: parseSteps(raw.steps),
    rail: raw.rail === 1 || raw.rail === "1" || raw.rail === true,
    explore: raw.explore === 1 || raw.explore === "1" || raw.explore === true,
    simple: raw.simple === 1 || raw.simple === "1" || raw.simple === true,
  };
  const year = int(raw.year, 1990, 2100);
  if (year !== undefined) s.year = year;
  const from = int(raw.from, 1990, 2100);
  if (from !== undefined && (year === undefined || from < year)) s.from = from;
  if (typeof raw.z === "string") {
    const [zoom, lat, lon] = raw.z.split("/").map(Number);
    if (
      zoom !== undefined && lat !== undefined && lon !== undefined &&
      num(zoom, 0, 22) !== undefined && num(lat, 40, 41.5) !== undefined && num(lon, -75, -73)
    )
      s.z = { zoom, lat, lon };
  }
  const pitch = num(raw.pitch, 0, 70);
  if (pitch !== undefined) s.pitch = pitch;
  const bearing = num(raw.bearing, -180, 180);
  if (bearing !== undefined) s.bearing = bearing;
  if (typeof raw.focus === "string" && /^(nta|borough|zip):[A-Za-z0-9]{1,12}(\+[A-Za-z0-9]{1,12}){0,5}$/.test(raw.focus)) s.focus = raw.focus;
  if (raw.rank === "top" || raw.rank === "bottom") s.rank = raw.rank;
  if (typeof raw.net === "string" && /^[0-9a-f]{10}$/.test(raw.net)) s.net = raw.net;
  if (typeof raw.cat === "string" && /^[a-z0-9_-]{1,48}$/.test(raw.cat)) s.cat = raw.cat;
  if (typeof raw.q === "string" && raw.q.length > 0) s.q = raw.q.slice(0, 200);
  if (typeof raw.enc === "string" && (ENCODINGS as readonly string[]).includes(raw.enc)) s.enc = raw.enc as Encoding;
  const query = parseQuery(raw);
  if (query) s.query = query;
  const chain = parseChain(raw);
  if (chain) s.chain = chain;
  return s;
}

/** The inverse of parseSearch: only non-default values, as URL-ready primitives. */
export function serializeSearch(s: ViewSearch): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const d = DEFAULT_SEARCH;
  if (s.level !== d.level) out.level = s.level;
  if (s.year !== undefined) out.year = s.year;
  if (s.from !== undefined) out.from = s.from;
  if (s.dollars !== d.dollars) out.dollars = s.dollars;
  if (s.cpi !== d.cpi) out.cpi = s.cpi;
  if (s.lens !== d.lens) out.lens = s.lens;
  if (s.classes !== d.classes) out.classes = s.classes;
  if (s.view !== d.view) out.view = s.view;
  if (s.sel.length) out.sel = s.sel.join(",");
  if (s.layers.join(",") !== d.layers.join(",")) out.layers = s.layers.join(",");
  if (s.relief) out.relief = 1;
  if (s.rail) out.rail = 1;
  if (s.explore) out.explore = 1;
  if (s.simple) out.simple = 1;
  if (s.z) out.z = `${s.z.zoom.toFixed(2)}/${s.z.lat.toFixed(4)}/${s.z.lon.toFixed(4)}`;
  if (s.pitch !== undefined) out.pitch = Math.round(s.pitch);
  if (s.bearing !== undefined) out.bearing = Math.round(s.bearing);
  if (s.focus) out.focus = s.focus;
  if (s.rank) out.rank = s.rank;
  if (s.net) out.net = s.net;
  if (s.cat) out.cat = s.cat;
  if (s.q) out.q = s.q;
  if (s.enc) out.enc = s.enc;
  if (s.steps.length) out.steps = serializeSteps(s.steps);
  if (s.query) Object.assign(out, serializeQuery(s.query));
  if (s.chain) Object.assign(out, serializeChain(s.chain));
  return out;
}
