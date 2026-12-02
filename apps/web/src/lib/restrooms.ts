// Public restrooms (the restrooms set, @bludhaven/schema/restrooms) for the map and the building
// page: each restroom's state right now in words, and the map's dots.
import {
  openState,
  RESTROOM_ACCESS,
  RESTROOM_CHANGING,
  type OpenState,
  type RestroomRow,
  type WallTime,
} from "@bludhaven/schema/restrooms";
import { m } from "../paraglide/messages.js";
import { clock, span, type NyTime } from "./asp";
import { shortDay } from "./calendar";

/** The wall clock as the restroom hours read it. */
export const wallOf = (t: NyTime): WallTime => ({ dow: t.dow, min: t.min, month: Number(t.day.slice(5, 7)) });

/** The map's tone: 0 open now, 1 can't tell, 2 closed now, 3 listed closed. */
export function toneOf(s: OpenState): 0 | 1 | 2 | 3 {
  if (s.s === "open") return 0;
  if (s.s === "closed") return 2;
  return s.why === "listed" ? 3 : 1;
}

/** "Open now · until 10 PM", "Closed now · opens Tue 8 AM", "Hours unclear". */
export function stateText(s: OpenState, at: WallTime): string {
  if (s.s === "open") return s.dusk ? m.tpl_hours_open_dusk() : m.tpl_hours_open_until({ time: clock(s.until) });
  if (s.s === "closed")
    return s.opens
      ? s.opens.dow === at.dow
        ? m.tpl_hours_opens({ time: clock(s.opens.min) })
        : m.tpl_hours_opens_day({ day: shortDay(s.opens.dow), time: clock(s.opens.min) })
      : m.tpl_hours_closed();
  if (s.why === "listed") return m.tpl_hours_listed_closed();
  if (s.why === "season") return m.tpl_hours_seasonal();
  if (s.why === "later") return m.tpl_hours_past_posted();
  return m.tpl_hours_unclear();
}

/** Today's posted hours, "8 AM–4 PM" or "Closed today", when the hours were read. */
export function todayText(r: RestroomRow, at: WallTime): string | null {
  const day = r[7]?.[at.dow];
  if (!day) return null;
  if (!day.length) return m.tpl_hours_closed_today();
  return day.map(([o, c]) => (c < 0 ? m.tpl_hours_to_dusk({ time: clock(o) }) : c - o >= 1440 ? m.tpl_hours_24() : span(o, c))).join(", ");
}

export const accessText = (r: RestroomRow) => RESTROOM_ACCESS[r[6]] ?? m.tpl_hours_not_listed();
export const changingText = (r: RestroomRow) => RESTROOM_CHANGING[r[11]] ?? m.tpl_hours_not_listed();

/** The dots, each with its tone for now; ids are row indexes. */
export function restroomFeatures(rows: readonly RestroomRow[], at: WallTime) {
  return {
    type: "FeatureCollection",
    features: rows.map((r, i) => ({
      type: "Feature",
      id: i,
      properties: { t: toneOf(openState(r, at)) },
      geometry: { type: "Point", coordinates: [r[0], r[1]] },
    })),
  };
}

/** The row nearest a point, within a few metres (a link's #rr=lon,lat). */
export function rowAt(rows: readonly RestroomRow[], lon: number, lat: number): number | null {
  let best: number | null = null;
  let bd = 2e-4;
  rows.forEach((r, i) => {
    const d = Math.abs(r[0] - lon) + Math.abs(r[1] - lat);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}
