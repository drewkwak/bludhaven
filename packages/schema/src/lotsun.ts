// Pure sunlight and 3D shadow math for lots (ADRs 0022, 0023, 0025), shared by the pipeline
// (`lotsun` set) and the web app's 3D/Sun view. Zero UI or i18n dependencies.
import { decodeRing, footCellOf, footXY, type FootCell } from "./footprints";

// 2: wp, the afternoon share, for "mostly in the afternoon".
export const LOTSUN_FORMAT = 2;

export type XY = [number, number];

export interface Prism {
  rings: XY[][];
  /** Base and roof, metres above the lot's ground. */
  z0: number;
  z1: number;
  target: boolean;
  /** Distance from the building's centre to the prism's first vertex, metres. */
  d: number;
  /** The tax lot the building stands on, when the footprints know it. */
  bbl?: string | null;
}

export interface LitFloor {
  floor: number;
  worst: string;
  n: number;
}

export interface PlanIn {
  heightM: number;
  stories: number;
  cell: [number, number];
  rings: number[][];
}

export interface Scene {
  prisms: Prism[];
  top: number;
  floors: number;
  floorM: number;
  view: number;
  frame?: number;
  lit: LitFloor[];
  origin: { x: number; y: number; ground: number };
  plans?: (Prism & { stories: number; i: number })[];
  frameTop?: number;
}

export const PLAN_FRAME_M = 220;
const FRAME_MIN_M = 28;

/** The cells from ring `from` to ring `to` around a point's cell: ring 2 adds the 16 that make 5 × 5. */
export function ring(lon: number, lat: number, from: number, to: number): [number, number][] {
  const [ix, iy] = footCellOf(...footXY(lon, lat));
  const out: [number, number][] = [];
  for (let dy = -to; dy <= to; dy++)
    for (let dx = -to; dx <= to; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) >= from) out.push([ix + dx, iy + dy]);
  return out;
}

/** The 3 × 3 cells around a point. */
export function cellsAround(lon: number, lat: number): [number, number][] {
  return ring(lon, lat, 0, 1);
}

/** The footprint cells a lot's sun needs: the 3 × 3 its scene is built from, and the ring around them for far shadows. */
export const lotSunCells = (lon: number, lat: number) => ({
  inner: cellsAround(lon, lat),
  outer: ring(lon, lat, 2, 2),
});

/** Every building in the cells as a prism in the scene's metres, for shadows; none of them the lot's. */
export function prismsIn(cells: readonly FootCell[], origin: Scene["origin"]): Prism[] {
  return cells.flatMap((c) =>
    c.b.map((b) => {
      const rings = b[3].map((r) => decodeRing(r, c.c).map(([x, y]) => [x - origin.x, y - origin.y] as XY));
      const z0 = Math.max(-6, Math.min(6, b[2] / 10 - origin.ground));
      return { rings, z0, z1: z0 + b[1] / 10, target: false, d: Math.hypot(rings[0]![0]![0], rings[0]![0]![1]) };
    }),
  );
}

const inside = (x: number, y: number, r: readonly XY[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!,
      b = r[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/** Floors HPD recorded on open violations: a story from 1 to the building's floors, worst class per floor. */
export function litFloors(rows: readonly { cls: string; story: number | null }[], floors: number): LitFloor[] {
  const rank: Record<string, number> = { C: 0, B: 1, A: 2, I: 3 };
  const by = new Map<number, LitFloor>();
  for (const r of rows) {
    if (r.story == null || !Number.isInteger(r.story) || r.story < 1 || r.story > floors) continue;
    const f = by.get(r.story);
    if (!f) by.set(r.story, { floor: r.story, worst: r.cls, n: 1 });
    else {
      f.n++;
      if ((rank[r.cls] ?? 9) < (rank[f.worst] ?? 9)) f.worst = r.cls;
    }
  }
  return [...by.values()].sort((a, b) => a.floor - b.floor);
}

/** The scene around a lot, or null when no footprint is the lot's. */
export function buildScene(
  cells: readonly FootCell[],
  o: {
    bbl: string;
    lon: number;
    lat: number;
    floors: number | null;
    open: readonly { cls: string; story: number | null }[];
    planned?: readonly PlanIn[];
  },
): Scene | null {
  const [px, py] = footXY(o.lon, o.lat);
  const all = cells.flatMap((c) =>
    c.b.map((b) => ({ bbl: b[0], h: b[1] / 10, g: b[2] / 10, rings: b[3].map((r) => decodeRing(r, c.c)) })),
  );
  let mine = all.filter((b) => b.bbl === o.bbl);
  if (!mine.length) mine = all.filter((b) => b.rings[0] && inside(px, py, b.rings[0]));
  if (!mine.length) return null;
  const tall = mine.reduce((a, b) => (b.h > a.h ? b : a));
  let sx = 0,
    sy = 0,
    n = 0;
  for (const b of mine)
    for (const p of b.rings[0]!) {
      sx += p[0];
      sy += p[1];
      n++;
    }
  const cx = sx / n,
    cy = sy / n;
  let reach = 0;
  for (const b of mine) for (const p of b.rings[0]!) reach = Math.max(reach, Math.hypot(p[0] - cx, p[1] - cy));
  const top = tall.h;
  const plans = (o.planned ?? []).flatMap((q, i) => {
    const r = q.rings[0] ? decodeRing(q.rings[0], q.cell).map(([x, y]) => [x - cx, y - cy] as XY) : [];
    if (r.length < 3) return [];
    const d = Math.min(...r.map((p) => Math.hypot(p[0], p[1])));
    return [{ rings: [r], z0: 0, z1: q.heightM, target: false, d, stories: q.stories, i }];
  });
  const framed = plans.filter((q) => q.d <= PLAN_FRAME_M);
  let view = Math.max(60, top * 1.1, reach * 3);
  for (const q of framed) view = Math.max(view, Math.max(...q.rings[0]!.map((p) => Math.hypot(p[0], p[1]))) * 1.1);
  let frame = Math.max(FRAME_MIN_M, reach * 1.2);
  for (const q of framed) frame = Math.max(frame, Math.max(...q.rings[0]!.map((p) => Math.hypot(p[0], p[1]))) * 1.05);
  const keep = view * 1.4;
  const ground = tall.g;
  const prisms: Prism[] = [];
  for (const b of all) {
    const rings = b.rings.map((r) => r.map(([x, y]) => [x - cx, y - cy] as XY));
    const d = Math.hypot(rings[0]![0]![0], rings[0]![0]![1]);
    const target = mine.includes(b);
    if (!target && d > keep) continue;
    const z0 = target ? 0 : Math.max(-6, Math.min(6, b.g - ground));
    prisms.push({ rings, z0, z1: z0 + b.h, target, d, bbl: b.bbl });
  }
  const floors = Math.max(1, Math.round(o.floors ?? Math.max(1, top / 3.2)));
  const frameTop = Math.max(top, ...framed.map((q) => q.z1));
  return { prisms, top, floors, floorM: top / floors, view, frame, lit: litFloors(o.open, floors), origin: { x: cx, y: cy, ground }, plans, frameTop };
}

const RAD = Math.PI / 180;
export const SUN_STEP = 10;
const REACH = 500;
const OUT = 0.3;
const MAX_CELLS = 3000;
const BIN = 20;

export interface Sun {
  alt: number;
  az: number;
}

/** The sun at a moment and place: a low-precision solar ephemeris, well under a degree. */
export function sunAt(ms: number, lat: number, lon: number): Sun {
  const n = ms / 86_400_000 + 2_440_587.5 - 2_451_545;
  const L = (280.46 + 0.985_647_4 * n) % 360,
    g = (357.528 + 0.985_600_3 * n) * RAD;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
    eps = (23.439 - 4e-7 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)),
    dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (18.697_374_558 + 24.065_709_824_419_08 * n) % 24;
  const H = (gmst * 15 + lon) * RAD - ra,
    phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(H));
  return { alt, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}

/** New York's offset from UTC on a day, in minutes (−300 or −240). */
export function nyOffset(day: string): number {
  const at = new Date(`${day}T12:00:00Z`);
  const part = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = /GMT([+-]\d+)/.exec(part ?? "");
  return m ? Number(m[1]) * 60 : -300;
}

/** The UTC instant of a New York clock time (minutes after midnight) on a day. */
export const nyInstant = (day: string, minute: number) =>
  Date.parse(`${day}T00:00:00Z`) + (minute - nyOffset(day)) * 60_000;

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;
export type Side = (typeof COMPASS)[number];
export const sideOf = (nx: number, ny: number): Side =>
  COMPASS[Math.round(((Math.atan2(nx, ny) / RAD + 360) % 360) / 45) % 8]!;
export const SIDES: readonly Side[] = COMPASS;

export interface WallCell {
  a: XY;
  b: XY;
  z0: number;
  z1: number;
  floor: number;
  side: Side;
  n: XY;
  p: [number, number, number];
  shared: boolean;
  wall: string;
}

interface Box {
  p: Prism;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  seen: number;
}

/** The buildings that can cast shadows, binned on a 20 m grid so a ray looks only at what it passes. */
export function blockers(prisms: readonly Prism[]) {
  const bins = new Map<number, Box[]>();
  const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
  let top = 0;
  for (const p of prisms) {
    const r = p.rings[0]!;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const q of r) {
      x0 = Math.min(x0, q[0]);
      y0 = Math.min(y0, q[1]);
      x1 = Math.max(x1, q[0]);
      y1 = Math.max(y1, q[1]);
    }
    if (Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)) > REACH + 300) continue;
    top = Math.max(top, p.z1);
    const b: Box = { p, x0, y0, x1, y1, seen: -1 };
    for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++)
      for (let j = Math.floor(y0 / BIN); j <= Math.floor(y1 / BIN); j++) {
        const k = key(i, j);
        (bins.get(k) ?? bins.set(k, []).get(k)!).push(b);
      }
  }
  return { bins, key, top };
}
export type Blockers = ReturnType<typeof blockers>;

let stamp = 0;
/** Does the ray from (x, y, z) toward the sun reach the sky? */
export function clear(x: number, y: number, z: number, sun: Sun, B: Blockers): boolean {
  if (sun.alt <= 0) return false;
  const dx = Math.sin(sun.az),
    dy = Math.cos(sun.az),
    k = Math.tan(sun.alt);
  const reach = Math.min(REACH, (B.top - z) / k);
  if (reach <= 0) return true;
  const run = ++stamp;
  for (let t = 0; t <= reach + BIN; t += BIN / 2) {
    const px = x + dx * t,
      py = y + dy * t;
    const list = B.bins.get(B.key(Math.floor(px / BIN), Math.floor(py / BIN)));
    if (!list) continue;
    for (const b of list) {
      if (b.seen === run) continue;
      b.seen = run;
      const p = b.p;
      if (p.z1 <= z) continue;
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && inside(x, y, p.rings[0]!)) return false;
      let tmin = Infinity;
      for (const r of p.rings)
        for (let i = 0; i < r.length; i++) {
          const a = r[i]!,
            c = r[(i + 1) % r.length]!;
          const ex = c[0] - a[0],
            ey = c[1] - a[1],
            den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-9) continue;
          const s = ((a[0] - x) * ey - (a[1] - y) * ex) / den,
            u = ((a[0] - x) * dy - (a[1] - y) * dx) / den;
          if (s > 1e-6 && u >= 0 && u <= 1 && s < tmin) tmin = s;
        }
      if (tmin < Infinity && z + tmin * k < p.z1 && z + tmin * k >= p.z0) return false;
    }
  }
  return true;
}

function isShared(pt: [number, number, number], own: Prism, B: Blockers) {
  const list = B.bins.get(B.key(Math.floor(pt[0] / BIN), Math.floor(pt[1] / BIN))) ?? [];
  return list.some((b) => b.p !== own && b.p.z1 > pt[2] && inside(pt[0], pt[1], b.p.rings[0]!));
}

/** The lot's walls cut into cells: one per floor and a few metres of wall. */
export function wallCells(scene: Scene, B: Blockers): WallCell[] {
  const mine = scene.prisms.filter((p) => p.target);
  let wall = 0;
  for (const p of mine)
    for (const r of p.rings)
      for (let i = 0; i < r.length; i++)
        wall += Math.hypot(r[(i + 1) % r.length]![0] - r[i]![0], r[(i + 1) % r.length]![1] - r[i]![1]);
  const colM = Math.max(2, (wall * scene.floors) / MAX_CELLS);
  const out: WallCell[] = [];
  for (const p of mine) {
    const floors = Math.max(1, Math.min(scene.floors, Math.round(p.z1 / scene.floorM)));
    const pi = scene.prisms.indexOf(p);
    p.rings.forEach((r, ri) => {
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!,
          c = r[(i + 1) % r.length]!;
        const ex = c[0] - a[0],
          ey = c[1] - a[1],
          len = Math.hypot(ex, ey);
        if (len < 0.5) continue;
        const n: XY = [ey / len, -ex / len],
          side = sideOf(n[0], n[1]);
        const cols = Math.max(1, Math.round(len / colM));
        for (let f = 0; f < floors; f++)
          for (let k = 0; k < cols; k++) {
            const u0 = k / cols,
              u1 = (k + 1) / cols,
              um = (u0 + u1) / 2;
            const z0 = p.z0 + f * scene.floorM,
              z1 = Math.min(p.z1, z0 + scene.floorM);
            const pt: [number, number, number] = [
              a[0] + ex * um + n[0] * OUT,
              a[1] + ey * um + n[1] * OUT,
              (z0 + z1) / 2,
            ];
            out.push({
              a: [a[0] + ex * u0, a[1] + ey * u0],
              b: [a[0] + ex * u1, a[1] + ey * u1],
              z0,
              z1,
              floor: f + 1,
              side,
              n,
              p: pt,
              shared: isShared(pt, p, B),
              wall: `${pi}:${ri}:${i}`,
            });
          }
      }
    });
  }
  return out;
}

export interface SunDay {
  day: string;
  minutes: number[];
  suns: Sun[];
  sunrise: number;
  sunset: number;
  lit: Uint8Array[];
  floors: Uint8Array[];
  sides: { side: Side; hours: (number | null)[] }[];
}

function edge(day: string, lat: number, lon: number, a: number, b: number, rising: boolean) {
  const H = (-0.833 * Math.PI) / 180;
  const up = (m: number) => sunAt(nyInstant(day, m), lat, lon).alt > H;
  for (let i = 0; i < 14; i++) {
    const m = (a + b) / 2;
    if (up(m) === rising) b = m;
    else a = m;
  }
  return Math.round((a + b) / 2);
}

function roll(cells: readonly WallCell[], lit: readonly Uint8Array[], floors: number, n: number) {
  const fl = Array.from({ length: floors }, () => new Uint8Array(n));
  const by = new Map<Side, (number | null)[]>();
  cells.forEach((c, i) => {
    const row = lit[i]!;
    const f = fl[c.floor - 1];
    if (f) row.forEach((v, k) => v && (f[k] = 1));
    const h = by.get(c.side) ?? by.set(c.side, Array.from({ length: floors }, () => null)).get(c.side)!;
    if (c.shared) return;
    const hrs = (row.reduce((a, v) => a + v, 0) * SUN_STEP) / 60;
    h[c.floor - 1] = Math.max(h[c.floor - 1] ?? 0, hrs);
  });
  return { floors: fl, sides: SIDES.filter((s) => by.has(s)).map((s) => ({ side: s, hours: by.get(s)! })) };
}

/** One day of sun on the lot's walls, every ten minutes while the sun is up. */
export function sunDay(
  day: string,
  lat: number,
  lon: number,
  cells: readonly WallCell[],
  floors: number,
  B: Blockers,
): SunDay {
  const minutes: number[] = [],
    suns: Sun[] = [];
  for (let m = 3 * 60; m <= 22 * 60; m += SUN_STEP) {
    const s = sunAt(nyInstant(day, m), lat, lon);
    if (s.alt > 0) {
      minutes.push(m);
      suns.push(s);
    }
  }
  const lit = cells.map((c) => {
    const row = new Uint8Array(minutes.length);
    if (c.shared) return row;
    suns.forEach((s, k) => {
      const facing = c.n[0] * Math.sin(s.az) + c.n[1] * Math.cos(s.az) > 0.02;
      if (facing && clear(c.p[0], c.p[1], c.p[2], s, B)) row[k] = 1;
    });
    return row;
  });
  const { floors: fl, sides } = roll(cells, lit, floors, minutes.length);
  return {
    day,
    minutes,
    suns,
    sunrise: edge(day, lat, lon, (minutes[0] ?? 12 * 60) - 3 * SUN_STEP, minutes[0] ?? 12 * 60, true),
    sunset: edge(day, lat, lon, minutes.at(-1) ?? 12 * 60, (minutes.at(-1) ?? 12 * 60) + 3 * SUN_STEP, false),
    lit,
    floors: fl,
    sides,
  };
}

/** The same day with planned buildings standing. */
export function withPlanned(d: SunDay, cells: readonly WallCell[], floors: number, P: Blockers) {
  const lit = d.lit.map((row, i) => {
    const out = new Uint8Array(row.length);
    const c = cells[i]!;
    row.forEach((v, k) => {
      if (v && clear(c.p[0], c.p[1], c.p[2], d.suns[k]!, P)) out[k] = 1;
    });
    return out;
  });
  return { lit, ...roll(cells, lit, floors, d.minutes.length) };
}

/** The sample nearest a clock minute. */
export const stepAt = (d: Pick<SunDay, "minutes">, minute: number) => {
  let best = -1,
    bd = Infinity;
  d.minutes.forEach((m, k) => {
    const x = Math.abs(m - minute);
    if (x < bd) {
      bd = x;
      best = k;
    }
  });
  return bd <= SUN_STEP ? best : -1;
};

export type DaySummary = Omit<SunDay, "lit" | "suns" | "floors"> & { floors: number[][]; kept: number[][] | null };

export interface SunBrief {
  day: string;
  hours: number[];
  kept: number[] | null;
  up: number;
  buildings: number;
  pm?: number[];
  summer: { day: string; hours: number[]; up: number } | null;
}

export interface LotSun {
  w: number[];
  wp?: number[];
  wu: number;
  s: number[];
  su: number;
  n?: number;
}

export interface LotSunFile {
  v: number;
  lots: Record<string, LotSun>;
}

export interface LotSunDays {
  winter: string;
  summer: string;
}

const minutes = (h: number) => Math.round(h * 60);
const hoursOf = (row: ArrayLike<number>) => {
  let n = 0;
  for (let i = 0; i < row.length; i++) n += row[i]!;
  return (n * SUN_STEP) / 60;
};
const pmOf = (d: SunDay) => {
  const mid = (d.sunrise + d.sunset) / 2;
  return (row: ArrayLike<number>) => {
    let n = 0;
    for (let i = 0; i < row.length; i++) if (d.minutes[i]! >= mid) n += row[i]!;
    return (n * SUN_STEP) / 60;
  };
};

/** A brief in the stored form. */
export const toLotSun = (b: SunBrief): LotSun => ({
  w: b.hours.map(minutes),
  ...(b.pm ? { wp: b.pm.map(minutes) } : {}),
  wu: minutes(b.up),
  s: b.summer?.hours.map(minutes) ?? [],
  su: minutes(b.summer?.up ?? 0),
  ...(b.buildings > 1 ? { n: b.buildings } : {}),
});

/** The stored form as the brief the page reads. */
export const briefOf = (x: LotSun, days: LotSunDays): SunBrief => ({
  day: days.winter,
  hours: x.w.map((m) => m / 60),
  ...(x.wp ? { pm: x.wp.map((m) => m / 60) } : {}),
  kept: null,
  up: x.wu / 60,
  buildings: x.n ?? 1,
  summer: x.s.length ? { day: days.summer, hours: x.s.map((m) => m / 60), up: x.su / 60 } : null,
});

export function sunWork(scene: Scene, inner: readonly FootCell[], at: { lat: number; lon: number }) {
  let B: Blockers | null = null,
    cells: WallCell[] = [],
    casters: Prism[] = [],
    day: SunDay | null = null,
    kept: Uint8Array[] | null = null;
  const plans = scene.plans ?? [];
  const P = plans.length ? blockers(plans) : null;
  const mine = scene.prisms.filter((p) => p.target);
  const same = (a: Prism, b: Prism) => {
    const p = a.rings[0]![0]!,
      q = b.rings[0]![0]!;
    return Math.abs(p[0] - q[0]) < 0.05 && Math.abs(p[1] - q[1]) < 0.05 && Math.abs(a.z1 - a.z0 - (b.z1 - b.z0)) < 0.05;
  };
  return {
    more(outer: readonly FootCell[]) {
      const others = prismsIn([...inner, ...outer], scene.origin).filter((p) => !mine.some((m) => same(m, p)));
      casters = [...others, ...mine];
      B = blockers(casters);
      cells = wallCells(scene, B);
    },
    ready: () => !!B,
    day(d: string, withPlans = false): DaySummary | null {
      if (!B) return null;
      if (day?.day !== d) day = sunDay(d, at.lat, at.lon, cells, scene.floors, B);
      const w = withPlans && P ? withPlanned(day, cells, scene.floors, P) : null;
      kept = w?.lit ?? null;
      return {
        day: day.day,
        minutes: day.minutes,
        sunrise: day.sunrise,
        sunset: day.sunset,
        sides: day.sides,
        floors: day.floors.map((f) => [...f]),
        kept: w ? w.floors.map((f) => [...f]) : null,
      };
    },
    brief(d: string, summer?: string): SunBrief | null {
      if (!B) return null;
      const of = (x: string) => (day?.day === x ? day : sunDay(x, at.lat, at.lon, cells, scene.floors, B!));
      const base = of(d);
      const w = P ? withPlanned(base, cells, scene.floors, P) : null;
      const s = summer ? of(summer) : null;
      return {
        day: d,
        hours: base.floors.map(hoursOf),
        pm: base.floors.map(pmOf(base)),
        kept: w ? w.floors.map(hoursOf) : null,
        up: (base.sunset - base.sunrise) / 60,
        buildings: mine.length,
        summer: s ? { day: s.day, hours: s.floors.map(hoursOf), up: (s.sunset - s.sunrise) / 60 } : null,
      };
    },
    layer(minute: number) {
      if (!day) return null;
      const sun = sunAt(nyInstant(day.day, minute), at.lat, at.lon);
      const k = stepAt(day, minute);
      const lit = new Uint8Array(cells.length);
      if (k >= 0 && sun.alt > 0) day.lit.forEach((row, i) => (lit[i] = row[k]! && kept && !kept[i]![k] ? 2 : row[k]!));
      return { sun, cells, lit, casters, plans: kept ? plans : null };
    },
  };
}

/** One lot's sun, the way the 3D view's worker works it out; null when no building stands on the lot. */
export function lotSunOf(
  inner: readonly FootCell[],
  outer: readonly FootCell[],
  lot: { bbl: string; lon: number; lat: number; floors: number | null },
  days: LotSunDays,
): LotSun | null {
  const scene = buildScene(inner, { ...lot, open: [] });
  if (!scene) return null;
  const work = sunWork(scene, inner, { lat: lot.lat, lon: lot.lon });
  work.more(outer);
  const b = work.brief(days.winter, days.summer);
  return b && b.hours.length ? toLotSun(b) : null;
}
