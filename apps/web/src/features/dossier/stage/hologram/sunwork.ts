// The sun view's work (ADR 0023), shared by the worker and the main-thread fallback: it builds the
// shadow casters from the wider ring of footprint cells once, works out a day when the day changes,
// and gives the drawing its layer for a clock minute.
import type { FootCell } from "@bludhaven/schema/footprints";
import type { SunLayer } from "./draw";
import { prismsIn, type Scene } from "./scene";
import {
  blockers,
  stepAt,
  SUN_STEP,
  sunAt,
  nyInstant,
  sunDay,
  wallCells,
  type Blockers,
  type SunDay,
  type WallCell,
  withPlanned,
} from "./sun";

/**
 * What the page needs to draw the lanes and the table: the day without the per-cell detail. With
 * planned buildings standing (ADR 0025), `kept` is each floor's samples that keep their sun.
 */
export type DaySummary = Omit<SunDay, "lit" | "suns" | "floors"> & { floors: number[][]; kept: number[][] | null };

/**
 * The page's one-line answer (no toggling): hours of direct sun on each floor on one day, bottom
 * first, and the same with the planned buildings standing (null when there are none).
 */
export interface SunBrief {
  day: string;
  hours: number[];
  kept: number[] | null;
  /** Hours the sun is up that day, so the page can say how much of it a floor gets. */
  up: number;
  /** How many buildings the lot has: with more than one, the hours are its sunniest wall (QA-184). */
  buildings: number;
  /** Of each floor's hours, those after the middle of the day, so the page can say "mostly in the afternoon". */
  pm?: number[];
  /** The same for a summer day, when asked for (QA-117: "I'm moving in June"). */
  summer: { day: string; hours: number[]; up: number } | null;
}
const hoursOf = (row: ArrayLike<number>) => {
  let n = 0;
  for (let i = 0; i < row.length; i++) n += row[i]!;
  return (n * SUN_STEP) / 60;
};
/** A floor's hours of sun after the middle of the day (halfway from sunrise to sunset). */
const pmOf = (d: SunDay) => {
  const mid = (d.sunrise + d.sunset) / 2;
  return (row: ArrayLike<number>) => {
    let n = 0;
    for (let i = 0; i < row.length; i++) if (d.minutes[i]! >= mid) n += row[i]!;
    return (n * SUN_STEP) / 60;
  };
};

export function sunWork(scene: Scene, inner: readonly FootCell[], at: { lat: number; lon: number }) {
  let B: Blockers | null = null,
    cells: WallCell[] = [],
    casters: SunLayer["casters"] = [],
    day: SunDay | null = null,
    kept: Uint8Array[] | null = null;
  const plans = scene.plans ?? [];
  const P = plans.length ? blockers(plans) : null;
  const mine = scene.prisms.filter((p) => p.target);
  const same = (a: (typeof mine)[number], b: (typeof mine)[number]) => {
    const p = a.rings[0]![0]!,
      q = b.rings[0]![0]!;
    return Math.abs(p[0] - q[0]) < 0.05 && Math.abs(p[1] - q[1]) < 0.05 && Math.abs(a.z1 - a.z0 - (b.z1 - b.z0)) < 0.05;
  };
  return {
    /** The wider ring arrived: build the casters and cut the walls. */
    more(outer: readonly FootCell[]) {
      const others = prismsIn([...inner, ...outer], scene.origin).filter((p) => !mine.some((m) => same(m, p)));
      casters = [...others, ...mine];
      B = blockers(casters);
      cells = wallCells(scene, B);
    },
    ready: () => !!B,
    /** Work out a day, with or without the planned buildings; the summary goes back to the page. */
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
    /** The brief for a day, worked out apart from the view's own day so the view is left as it was. */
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
    /** The drawing's layer at a clock minute of the current day. */
    layer(minute: number): SunLayer | null {
      if (!day) return null;
      const sun = sunAt(nyInstant(day.day, minute), at.lat, at.lon);
      const k = stepAt(day, minute);
      const lit = new Uint8Array(cells.length);
      // 1: in sun; 2: in sun today, shaded once the planned buildings stand.
      if (k >= 0 && sun.alt > 0) day.lit.forEach((row, i) => (lit[i] = row[k]! && kept && !kept[i]![k] ? 2 : row[k]!));
      return { sun, cells, lit, casters, plans: kept ? plans : null };
    },
  };
}
