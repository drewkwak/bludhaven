// C7: routes and URL state. Everything that changes what is drawn is a typed search param, so a
// shared link renders the same view and the server can render it. Bad values fall back to
// defaults and never throw.
import { LEVELS, type Level } from "./geo";

export const LENSES = ["amount", "change"] as const;
export type Lens = (typeof LENSES)[number];
export const VIEWS = ["map", "chart", "table"] as const;
export type View = (typeof VIEWS)[number];
export const LAYERS = ["rent", "hpd", "evictions", "311", "affordable", "dob", "boro"] as const;
export type LayerId = (typeof LAYERS)[number];
export const SEL_KINDS = ["tract", "nta", "zip", "borough", "bbl"] as const;
export type SelKind = (typeof SEL_KINDS)[number];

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
  /** Rail open (analyst level). */
  rail: boolean;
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
  rail: false,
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

const SEL_RE = /^(tract|nta|zip|borough|bbl):[A-Za-z0-9]{1,12}$/;

export function parseSel(id: string): { kind: SelKind; id: string } | undefined {
  if (!SEL_RE.test(id)) return undefined;
  const [kind, rest] = id.split(":") as [SelKind, string];
  return { kind, id: rest };
}

export function parseSearch(raw: Record<string, unknown>): ViewSearch {
  const s: ViewSearch = {
    level: pick(Object.keys(LEVELS) as Level[], raw.level, DEFAULT_SEARCH.level),
    dollars: pick(["real", "nominal"] as const, raw.dollars, "real"),
    cpi: pick(["all", "rent"] as const, raw.cpi, "all"),
    lens: pick(LENSES, raw.lens, DEFAULT_SEARCH.lens),
    classes: int(raw.classes, 5, 7) === 5 ? 5 : 7,
    view: pick(VIEWS, raw.view, "map"),
    sel: [...new Set(list(raw.sel).filter((x) => SEL_RE.test(x)))].slice(0, 4),
    layers:
      raw.layers === undefined
        ? DEFAULT_SEARCH.layers
        : [...new Set(list(raw.layers).filter((x): x is LayerId => (LAYERS as readonly string[]).includes(x)))],
    relief: raw.relief === 1 || raw.relief === "1" || raw.relief === true,
    rail: raw.rail === 1 || raw.rail === "1" || raw.rail === true,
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
  if (typeof raw.q === "string" && raw.q.length > 0) s.q = raw.q.slice(0, 200);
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
  if (s.z) out.z = `${s.z.zoom.toFixed(2)}/${s.z.lat.toFixed(4)}/${s.z.lon.toFixed(4)}`;
  if (s.pitch !== undefined) out.pitch = Math.round(s.pitch);
  if (s.bearing !== undefined) out.bearing = Math.round(s.bearing);
  if (s.focus) out.focus = s.focus;
  if (s.rank) out.rank = s.rank;
  if (s.q) out.q = s.q;
  return out;
}
