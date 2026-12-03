// Free help (the help set, @bludhaven/schema/help, and the restrooms set) for the map's Help layer:
// one list of points of every kind, each with its state right now in words, the map's dots, the
// kinds a visitor has switched on, and the nearest points to a place.
import {
  HELP_FLAG,
  HELP_KINDS,
  HELP_LABEL,
  addDays,
  helpState,
  type HelpSet,
  type HelpState,
  type HelpTime,
} from "@bludhaven/schema/help";
import { metresBetween, openState, RESTROOM_KINDS, type RestroomSet } from "@bludhaven/schema/restrooms";
import { m } from "../paraglide/messages.js";
import { helpWord } from "./helpWords";
import { clock, type NyTime } from "./asp";
import { shortDay, shortMonth } from "./calendar";
import { stateText, toneOf, wallOf } from "./restrooms";

/** Help rows are numbered after the restrooms, so one id names any point: restrooms 0.., help HELP_ID.. */
export const HELP_ID = 100_000;
export const RESTROOMS = HELP_KINDS.indexOf("restrooms");

/** The wall clock with the date, as week-of-month hours need it. */
export function helpTimeOf(t: NyTime): HelpTime {
  const [y, mo, d] = t.day.split("-").map(Number) as [number, number, number];
  return { ...wallOf(t), date: d, dim: new Date(Date.UTC(y, mo, 0)).getUTCDate() };
}

/** One point on the Help layer. `tone`: 0 open now (or always), 1 can't tell, 2 closed now, 3 listed closed. */
export interface HelpPoint {
  id: number;
  kind: number;
  lon: number;
  lat: number;
  name: string;
  sub: string;
  tone: 0 | 1 | 2 | 3;
  state: string;
  small: boolean;
}

/** "Open now · until 5 PM", "Closed now · opens Tue 8:30 AM", "Open 24 hours", "Hours not listed". */
export function helpText(s: HelpState, at: HelpTime): string {
  if (s.s === "always") return m.tpl_hours_always();
  if (s.s === "unknown") return m.tpl_hours_not_given();
  // What the hours are for ("pantry", "hot meals") is the source's own words, kept in parentheses.
  if (s.s === "open") {
    const time = clock(s.until);
    return s.what ? m.tpl_hours_open_what_until({ what: helpWord(s.what).toLowerCase(), time }) : m.tpl_hours_open_until({ time });
  }
  if (!s.opens) return m.tpl_hours_closed();
  const o = s.opens;
  const time = clock(o.min);
  const at2 = addDays(at, o.days);
  const opens =
    o.days === 0
      ? m.tpl_hours_opens({ time })
      : o.days < 7 && o.dow !== at.dow
        ? m.tpl_hours_opens_day({ day: shortDay(o.dow), time })
        : m.tpl_hours_opens_date({ day: shortDay(o.dow), month: shortMonth(at2.month - 1), date: at2.date, time });
  return o.what ? `${opens} (${helpWord(o.what).toLowerCase()})` : opens;
}

const toneOfHelp = (s: HelpState): 0 | 1 | 2 => (s.s === "open" || s.s === "always" ? 0 : s.s === "closed" ? 2 : 1);

/** Every point of both sets, with its state at `at`. */
export function helpPoints(
  help: HelpSet | null | undefined,
  rr: RestroomSet | null | undefined,
  at: HelpTime,
): HelpPoint[] {
  const out: HelpPoint[] = [];
  rr?.rows.forEach((r, i) => {
    const st = openState(r, at);
    out.push({
      id: i,
      kind: RESTROOMS,
      lon: r[0],
      lat: r[1],
      name: r[2],
      sub: m.tpl_help_restroom({ kind: RESTROOM_KINDS[r[3]] ? helpWord(RESTROOM_KINDS[r[3]]!) : m.tpl_help_other() }),
      tone: toneOf(st),
      state: stateText(st, at),
      small: false,
    });
  });
  help?.rows.forEach((r, i) => {
    const st = helpState(r, at);
    out.push({
      id: HELP_ID + i,
      kind: r[2],
      lon: r[0],
      lat: r[1],
      name: r[4],
      sub: helpWord(help.subs[r[3]] ?? HELP_LABEL[HELP_KINDS[r[2]] ?? "food"]),
      tone: toneOfHelp(st),
      state: r[11] & HELP_FLAG.check
        ? m.tpl_help_call_ahead({ state: helpText(st, at) })
        : r[11] & HELP_FLAG.activated
          ? m.tpl_help_heat_only({ state: helpText(st, at) })
          : helpText(st, at),
      small: !!(r[11] & HELP_FLAG.small),
    });
  });
  return out;
}

/** The dots of the kinds switched on; ids are the points' ids. */
export function helpFeatures(points: readonly HelpPoint[], kinds: ReadonlySet<number>) {
  return {
    type: "FeatureCollection",
    features: points
      .filter((p) => kinds.has(p.kind))
      .map((p) => ({
        type: "Feature",
        id: p.id,
        properties: { k: p.kind, t: p.tone, s: p.small ? 1 : 0 },
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      })),
  };
}

/** The nearest points of the kinds on, small ones (kiosks) left out, within `within` metres. */
export function nearestHelp(
  points: readonly HelpPoint[],
  kinds: ReadonlySet<number>,
  at: readonly [number, number],
  n = 8,
  within = 5000,
) {
  const out: { p: HelpPoint; m: number }[] = [];
  for (const p of points) {
    if (!kinds.has(p.kind) || p.small || p.tone === 3) continue;
    const m = metresBetween([p.lon, p.lat], at);
    if (m <= within) out.push({ p, m });
  }
  return out.sort((a, b) => a.m - b.m).slice(0, n);
}

/** The box around a spot and some places. */
export function boxAround(at: readonly [number, number], pts: readonly (readonly [number, number])[]): [number, number, number, number] {
  const xs = [at[0], ...pts.map((p) => p[0])];
  const ys = [at[1], ...pts.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export { hashWithKinds, kindsFromHash } from "./helpKinds";
