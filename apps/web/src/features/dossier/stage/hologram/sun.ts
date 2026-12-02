// Direct sun on the lot's walls (ADR 0023): where the sun is, which wall cells face it, and which of
// those see it past every building around. Pure, so the worker, the main-thread fallback and the
// tests share it.
import type { Prism, Scene, XY } from "./scene";
import { m as msg } from "../../../../paraglide/messages.js";

const RAD = Math.PI / 180;
/** Minutes between samples through the day. */
export const SUN_STEP = 10;
/** How far a ray is followed, metres: the 5 × 5 footprint cells reach at least this far. */
const REACH = 500;
/** How far outside the wall a cell's sample point sits, metres. */
const OUT = 0.3;
/** Wall cells at most, so a tower's day stays quick to work out. */
const MAX_CELLS = 3000;

export interface Sun {
  /** Height above the horizon and bearing from north, clockwise; radians. */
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
/** The compass name of the way a wall faces, from its outward normal (x east, y north). */
export const sideOf = (nx: number, ny: number): Side =>
  COMPASS[Math.round(((Math.atan2(nx, ny) / RAD + 360) % 360) / 45) % 8]!;
/** Sides in compass order, for tables. */
export const SIDES: readonly Side[] = COMPASS;

export interface WallCell {
  /** The wall's ends on this cell and its floor's base and top, metres. */
  a: XY;
  b: XY;
  z0: number;
  z1: number;
  floor: number;
  side: Side;
  /** The outward normal and the sample point just outside the wall. */
  n: XY;
  p: [number, number, number];
  /** Against a taller neighbor: never in sun. */
  shared: boolean;
  /** Which wall: the prism's index in the scene, the ring and the edge. */
  wall: string;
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

interface Box {
  p: Prism;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  seen: number;
}
const BIN = 20;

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
  // Past this distance the ray is above every roof.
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
      // The first wall the ray crosses is where it is lowest over this building.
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
            const shared = isShared(pt, p, B);
            out.push({
              a: [a[0] + ex * u0, a[1] + ey * u0],
              b: [a[0] + ex * u1, a[1] + ey * u1],
              z0,
              z1,
              floor: f + 1,
              side,
              n,
              p: pt,
              shared,
              wall: `${pi}:${ri}:${i}`,
            });
          }
      }
    });
  }
  return out;
}

function isShared(pt: [number, number, number], own: Prism, B: Blockers) {
  const list = B.bins.get(B.key(Math.floor(pt[0] / BIN), Math.floor(pt[1] / BIN))) ?? [];
  return list.some((b) => b.p !== own && b.p.z1 > pt[2] && inside(pt[0], pt[1], b.p.rings[0]!));
}

export interface SunDay {
  day: string;
  /** Clock minutes of each sample, and the sun at each. */
  minutes: number[];
  suns: Sun[];
  sunrise: number;
  sunset: number;
  /** Per wall cell, one bit per sample: in direct sun. */
  lit: Uint8Array[];
  /** Per floor (index floor − 1), one flag per sample: some wall on that floor is in sun. */
  floors: Uint8Array[];
  /** Hours of direct sun on the sunniest part of each side, per floor; null where the side is all shared wall. */
  sides: { side: Side; hours: (number | null)[] }[];
}

/** Sunrise or sunset to the minute: where the sun's top edge crosses the horizon (−0.833° with refraction), between two clock minutes. */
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

/** Per floor, the samples some wall of it is lit; per side, the sunniest part's hours on each floor. */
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

/**
 * The same day with the planned buildings standing (ADR 0025). Building only takes sun away, so a
 * cell keeps a sample only where it had sun and the planned buildings leave its ray clear.
 */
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

/** A clock minute as people say it: 2:05 PM. */
export const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24,
    mm = Math.round(m % 60);
  const t = `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")}`;
  return h < 12 ? msg.bld_3d_am({ t }) : msg.bld_3d_pm({ t });
};

/** Hours of sun said briefly: none, 40 min, 3.5 h (to the half hour). */
export const hoursText = (h: number) =>
  h <= 0 ? msg.bld_3d_none() : h < 1 ? `${Math.round(h * 60)} min` : `${Math.round(h * 2) / 2} h`;

/** Hours said in words: "about 2 hours", "about 1.5 hours", "about 40 minutes". */
export const hoursWords = (h: number) => {
  if (h < 1) return `about ${Math.round(h * 60)} minutes`;
  const r = Math.round(h * 2) / 2;
  return `about ${r} ${r === 1 ? "hour" : "hours"}`;
};

/** "floors 2, 3 and 5" or "floors 1 to 12": a set of floors said briefly. */
export function floorsText(fl: readonly number[]): string {
  if (!fl.length) return "";
  const runs: [number, number][] = [];
  for (const f of fl) {
    const last = runs.at(-1);
    if (last && f === last[1] + 1) last[1] = f;
    else runs.push([f, f]);
  }
  const parts = runs.map(([a, b]) => (a === b ? String(a) : b === a + 1 ? `${a}${msg.bld_list_sep()}${b}` : msg.bld_3d_floor_run({ a, b })));
  // The list words come from messages, not ../../i18n (React), so the sun worker stays small.
  const list =
    parts.length > 2
      ? msg.bld_list_many({ rest: parts.slice(0, -1).join(msg.bld_list_sep()), last: parts.at(-1)! })
      : parts.length === 2
        ? msg.bld_list_two({ a: parts[0]!, b: parts[1]! })
        : parts[0]!;
  return msg.bld_3d_floors({ count: fl.length, list });
}

/** The floors a lane or a table row is given: every floor of a low building, a spread of a tall one. */
export function floorsShown(floors: number, also?: number | null): number[] {
  if (floors <= 8) return Array.from({ length: floors }, (_, i) => floors - i);
  // `also`: a floor the page names elsewhere (the one a planned building costs the most), so a reader can check it (QA-161).
  const want = [floors, Math.round(floors * 0.75), Math.round(floors / 2), Math.round(floors / 4), 5, 1, ...(also ? [also] : [])];
  return [...new Set(want)].filter((f) => f >= 1 && f <= floors).sort((a, b) => b - a);
}
