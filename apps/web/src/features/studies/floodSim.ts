// The flood simulation behind the /s/*-flood stories: a compact grid and building list decoded once, then
// counted at any water level or rain scenario. Pure, so it is tested and runs the same on the server.
//
// Water level is feet above sea level (NAVD88). Each grid cell carries the level at which water from the
// river or the creek first reaches it (a priority flood over ground heights built from the city's
// building survey), so a cell is wet at level h when its fill level is at or under h. A building is
// reached when the water is at its lowest ground point; its first floor when the water passes that floor.

import { m } from "../../paraglide/messages.js";

export interface FloodPayload {
  cell: number;
  nx: number;
  ny: number;
  /** Cell kinds as runs (kind, count, kind, count...), row by row from the south-west: 0 water, 1 other land, 2 the neighborhood. */
  kind: number[];
  /** Base64 little-endian u16 per neighborhood cell: (fill level + 10) × 10. */
  f: string;
  /** Same for the ground height. */
  e: string;
  /** Per scenario, one digit per neighborhood cell: 0 dry, 1 shallow, 2 deep, 3 tidal. */
  rain: string[];
  lots: {
    x: number[];
    y: number[];
    /** (level + 10) × 10 at which water reaches the building. */
    door: number[];
    /** (level + 10) × 10 at which water passes the first floor; 0 when not measured. */
    floor: number[];
    /** 0 none, 1 below-ground space, 2 with a stair or driveway leading down to it. */
    sub: string;
    units: number[];
    rain: string[];
    /** FEMA: 0 outside, 1 the 0.2% (500-year) zone, 2 the 1% (100-year) zone. */
    fema: string;
    /** On a lot with a hazardous-materials (E) designation. */
    e: string;
    /** No survey for this lot: its ground height is estimated from its neighbors. */
    est: string;
    /** The full ten-digit BBL, or block × 10,000 + lot in Brooklyn (the first build). */
    bbl: number[];
  };
  outline: number[][][];
  sandy: number[][][];
  /** x, y, kind (CSO or MS4), id, receiving water. */
  outfalls: [number, number, string, string, string][];
  /** x, y, level × 10, rain digits, station. */
  entrances: [number, number, number, string, string][];
  /** x, y, state program code. */
  sites: [number, number, string][];
  /** FEMA's 100-year flood level for the place, feet (the area-weighted median of its AE zones). */
  bfe?: number;
}

export interface Lot {
  x: number;
  y: number;
  door: number;
  floor: number | null;
  sub: number;
  units: number;
  rain: number[];
  fema: number;
  e: boolean;
  est: boolean;
  bbl: string;
}

export interface Grid {
  nx: number;
  ny: number;
  cell: number;
  kind: Uint8Array;
  /** Index into fill/ground per cell, -1 outside the neighborhood. */
  at: Int32Array;
  fill: Float32Array;
  ground: Float32Array;
  rain: Uint8Array[];
}

export interface Flood {
  grid: Grid;
  lots: Lot[];
  sites: { x: number; y: number; code: string; level: number }[];
  entrances: { x: number; y: number; level: number; rain: number[]; name: string }[];
  outfalls: { x: number; y: number; kind: string; id: string; water: string }[];
  outline: number[][][];
  sandy: number[][][];
}

const u16 = (b64: string) => {
  const bin = atob(b64);
  const out = new Float32Array(bin.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) / 10 - 10;
  return out;
};
const lvl = (v: number) => v / 10 - 10;

export function decode(p: FloodPayload): Flood {
  const kind = new Uint8Array(p.nx * p.ny);
  for (let r = 0, k = 0; r < p.kind.length; r += 2) {
    kind.fill(p.kind[r]!, k, k + p.kind[r + 1]!);
    k += p.kind[r + 1]!;
  }
  const at = new Int32Array(kind.length).fill(-1);
  let c = 0;
  for (let q = 0; q < kind.length; q++) if (kind[q] === 2) at[q] = c++;
  const rain = p.rain.map((s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) - 48));
  const grid: Grid = { nx: p.nx, ny: p.ny, cell: p.cell, kind, at, fill: u16(p.f), ground: u16(p.e), rain };
  const L = p.lots;
  const lots: Lot[] = L.x.map((x, n) => ({
    x,
    y: L.y[n]!,
    door: lvl(L.door[n]!),
    floor: L.floor[n] ? lvl(L.floor[n]!) : null,
    sub: L.sub.charCodeAt(n) - 48,
    units: L.units[n]!,
    rain: Array.from(L.rain[n]!, (ch) => ch.charCodeAt(0) - 48),
    fema: L.fema.charCodeAt(n) - 48,
    e: L.e[n] === "1",
    est: L.est[n] === "1",
    bbl: L.bbl[n]! >= 1e9 ? String(L.bbl[n]) : `3${String(L.bbl[n]).padStart(9, "0")}`,
  }));
  const fillAt = (x: number, y: number) => {
    const q = cellIndex(grid, x, y);
    return q >= 0 && at[q]! >= 0 ? grid.fill[at[q]!]! : null;
  };
  return {
    grid,
    lots,
    sites: p.sites.map(([x, y, code]) => ({ x, y, code, level: fillAt(x, y) ?? Infinity })),
    entrances: p.entrances.map(([x, y, l, r, name]) => ({
      x,
      y,
      level: l / 10,
      rain: Array.from(r, (ch) => ch.charCodeAt(0) - 48),
      name,
    })),
    outfalls: p.outfalls.map(([x, y, kind, id, water]) => ({ x, y, kind, id, water })),
    outline: p.outline,
    sandy: p.sandy,
  };
}

export const cellIndex = (g: Pick<Grid, "nx" | "ny" | "cell">, x: number, y: number) => {
  const i = Math.floor(x / g.cell),
    j = Math.floor(y / g.cell);
  return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : j * g.nx + i;
};

export interface Counts {
  /** Buildings (tax lots) the water reaches. */
  buildings: number;
  homes: number;
  /** Homes in reached buildings with a below-ground space. */
  belowGround: number;
  /** Buildings with water above the first floor, and their homes (surveyed buildings only). */
  floorBuildings: number;
  floorHomes: number;
  /** Reached lots with a hazardous-materials (E) designation. */
  hazmat: number;
  /** State cleanup sites in the water. */
  sites: number;
  entrances: number;
}

const empty = (): Counts => ({
  buildings: 0,
  homes: 0,
  belowGround: 0,
  floorBuildings: 0,
  floorHomes: 0,
  hazmat: 0,
  sites: 0,
  entrances: 0,
});

/** Water level h, feet above sea level. */
export const reached = (l: Lot, h: number) => l.door <= h;
export const floorUnder = (l: Lot, h: number) => l.floor != null && l.floor <= h;

export function countAtLevel(f: Flood, h: number): Counts {
  const c = empty();
  for (const l of f.lots) {
    if (!reached(l, h)) continue;
    c.buildings++;
    c.homes += l.units;
    if (l.sub) c.belowGround += l.units;
    if (l.e) c.hazmat++;
    if (floorUnder(l, h)) {
      c.floorBuildings++;
      c.floorHomes += l.units;
    }
  }
  for (const s of f.sites) if (s.level <= h) c.sites++;
  for (const e of f.entrances) if (e.level <= h) c.entrances++;
  return c;
}

/** Rain scenario k (0 moderate today, 1 moderate with 2050 seas, 2 extreme with 2080 seas). */
export function countInRain(f: Flood, k: number): Counts {
  const c = empty();
  for (const l of f.lots) {
    const r = l.rain[k]!;
    if (!r) continue;
    c.buildings++;
    c.homes += l.units;
    if (l.sub) c.belowGround += l.units;
    if (l.e) c.hazmat++;
    if (r >= 2) {
      c.floorBuildings++;
      c.floorHomes += l.units;
    }
  }
  for (const s of f.sites) {
    const q = cellIndex(f.grid, s.x, s.y);
    if (q >= 0 && f.grid.at[q]! >= 0 && f.grid.rain[k]![f.grid.at[q]!]) c.sites++;
  }
  for (const e of f.entrances) if (e.rain[k]) c.entrances++;
  return c;
}

/** Sandy's peak at the Battery in 2012, feet above sea level. */
export const SANDY_FT = 11.3;

export interface Mark {
  h: number;
  key: "tide" | "now" | "2050" | "2100";
  label: string;
  long: string;
  odds: string;
}

/** The surge marks on the slider for a place whose FEMA 100-year flood level is bfe feet: an ordinary high
 * tide, that storm today, and the same storm on the high-end 2050s and 2100 seas (NPCC: 30 and 75 inches). */
export function marksFor(bfe = 10): Mark[] {
  const h2050 = Math.round((bfe + 2.5) * 10) / 10;
  return [
    { h: 2.3, key: "tide", label: m.side_fsim_mk_tide(), long: m.side_fsim_mk_tide_long(), odds: m.side_fsim_mk_tide_odds() },
    {
      h: bfe,
      key: "now",
      label: m.side_fsim_mk_now(),
      long: m.side_fsim_mk_now_long(),
      odds: bfe < SANDY_FT ? m.side_fsim_mk_now_topped() : m.side_fsim_mk_now_close(),
    },
    {
      h: h2050,
      key: "2050",
      label: m.side_fsim_mk_2050(),
      long: m.side_fsim_mk_2050_long(),
      odds: h2050 > SANDY_FT + 0.5 ? m.side_fsim_mk_2050_bigger() : m.side_fsim_mk_2050_same(),
    },
    {
      h: Math.round((bfe + 6.3) * 10) / 10,
      key: "2100",
      label: m.side_fsim_mk_2100(),
      long: m.side_fsim_mk_2100_long(),
      odds: m.side_fsim_mk_2100_odds(),
    },
  ];
}

/** The city's stormwater flood maps; the words are getters so they follow the page's language. */
export const RAIN = [
  {
    key: "moderate_now",
    get label() {
      return m.side_fsim_rain_now();
    },
    get short() {
      return m.side_fsim_rain_now_short();
    },
  },
  {
    key: "moderate_2050",
    get label() {
      return m.side_fsim_rain_2050();
    },
    get short() {
      return m.side_fsim_rain_2050_short();
    },
  },
  {
    key: "extreme_2080",
    get label() {
      return m.side_fsim_rain_2080();
    },
    get short() {
      return m.side_fsim_rain_2080_short();
    },
  },
] as const;

/** In words, how likely the water is to reach a building today, for its card. */
export function oddsToday(l: Lot, marks: Mark[] = marksFor()): string {
  if (l.door <= marks[0]!.h) return m.side_fsim_odds_tide();
  if (l.door <= marks[1]!.h) return m.side_fsim_odds_bfe();
  if (l.door <= SANDY_FT) return m.side_fsim_odds_sandy();
  return m.side_fsim_odds_rising();
}

/** In words, when the water first reaches a building, for its card. */
export function firstReached(l: Lot, marks: Mark[] = marksFor()): string {
  const mk = marks.find((x) => l.door <= x.h);
  return mk ? mk.long : m.side_fsim_never();
}

/** Combined sewer overflow pipes within about 250 m of the place's buildings. */
export function nearbyCso(f: Flood, within = 250): number {
  const r2 = within * within;
  return f.outfalls.filter((o) => o.kind === "CSO" && f.lots.some((l) => (l.x - o.x) ** 2 + (l.y - o.y) ** 2 <= r2))
    .length;
}

/** The range of ground heights across the place, 5th to 95th percentile, feet. */
export function groundRange(f: Flood): [number, number] {
  const g = Array.from(f.grid.ground).sort((a, b) => a - b);
  if (!g.length) return [0, 0];
  const at = (p: number) => g[Math.min(g.length - 1, Math.floor(p * g.length))]!;
  return [at(0.05), at(0.95)];
}
