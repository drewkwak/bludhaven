// Direct sun math from @bludhaven/schema/lotsun, plus localized clock/floor formatters.
import { m as msg } from "../../../../paraglide/messages.js";
export {
  blockers,
  clear,
  nyInstant,
  nyOffset,
  sideOf,
  SIDES,
  stepAt,
  SUN_STEP,
  sunAt,
  sunDay,
  wallCells,
  withPlanned,
  type Blockers,
  type Side,
  type Sun,
  type SunDay,
  type WallCell,
} from "@bludhaven/schema/lotsun";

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

/** "floors 2, 3 and 5" or "floors 1 to 12": a set of floors said briefly. */
export function floorsText(fl: readonly number[]): string {
  if (!fl.length) return "";
  const runs: [number, number][] = [];
  for (const f of fl) {
    const last = runs.at(-1);
    if (last && f === last[1] + 1) last[1] = f;
    else runs.push([f, f]);
  }
  const parts = runs.map(([a, b]) =>
    a === b ? String(a) : b === a + 1 ? `${a}${msg.bld_list_sep()}${b}` : msg.bld_3d_floor_run({ a, b }),
  );
  const list =
    parts.length > 2
      ? msg.bld_list_many({ rest: parts.slice(0, -1).join(msg.bld_list_sep()), last: parts.at(-1)! })
      : parts.length === 2
        ? msg.bld_list_two({ a: parts[0]!, b: parts[1]! })
        : parts[0]!;
  return msg.bld_3d_floors({ count: fl.length, list });
}

/** The floors a lane or table row shows: every floor of a low building, a spread of a tall one. */
export function floorsShown(floors: number, also?: number | null): number[] {
  if (floors <= 8) return Array.from({ length: floors }, (_, i) => floors - i);
  const want = [floors, Math.round(floors * 0.75), Math.round(floors / 2), Math.round(floors / 4), 5, 1, ...(also ? [also] : [])];
  return [...new Set(want)].filter((f) => f >= 1 && f <= floors).sort((a, b) => b - a);
}
