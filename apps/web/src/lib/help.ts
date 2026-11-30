// Free help (the help set, @bludhaven/schema/help, and the restrooms set) for the map's Help layer:
// one list of points of every kind, each with its state right now in words, the map's dots, the
// kinds a visitor has switched on, and the nearest points to a place.
import {
  HELP_FLAG,
  HELP_KINDS,
  HELP_LABEL,
  addDays,
  helpState,
  type HelpKind,
  type HelpSet,
  type HelpState,
  type HelpTime,
} from "@bludhaven/schema/help";
import { metresBetween, openState, RESTROOM_KINDS, type RestroomSet } from "@bludhaven/schema/restrooms";
import { clock, type NyTime } from "./asp";
import { stateText, toneOf, wallOf } from "./restrooms";

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

/** "Open now · until 5 PM", "Closed now · opens Tue 8:30 AM", "Open 24 hours", "Hours: call ahead". */
export function helpText(s: HelpState, at: HelpTime): string {
  if (s.s === "always") return "Open 24 hours";
  if (s.s === "unknown") return "Hours: call ahead";
  if (s.s === "open") return `Open now${s.what ? ` (${s.what.toLowerCase()})` : ""} · until ${clock(s.until)}`;
  if (!s.opens) return "Closed now";
  const o = s.opens;
  const when =
    o.days === 0
      ? ""
      : o.days < 7 && o.dow !== at.dow
        ? `${SHORT_DAYS[o.dow]} `
        : `${SHORT_DAYS[o.dow]} ${MONTHS[addDays(at, o.days).month - 1]} ${addDays(at, o.days).date}, `;
  return `Closed now · opens ${when}${clock(o.min)}${o.what ? ` (${o.what.toLowerCase()})` : ""}`;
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
      sub: `Restroom · ${RESTROOM_KINDS[r[3]] ?? "Other"}`,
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
      sub: help.subs[r[3]] ?? HELP_LABEL[HELP_KINDS[r[2]] ?? "food"],
      tone: toneOfHelp(st),
      state: `${helpText(st, at)}${r[11] & HELP_FLAG.check ? " · call ahead" : ""}`,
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

/** The kinds in the link's `#hk=food,wifi`; all kinds when it names none it knows. */
export function kindsFromHash(hash: string): Set<number> {
  const m = /(?:^#|&)hk=([a-z,-]+)/.exec(hash);
  const ks = (m?.[1] ?? "")
    .split(",")
    .map((k) => HELP_KINDS.indexOf(k as HelpKind))
    .filter((i) => i >= 0);
  return new Set(ks.length ? ks : HELP_KINDS.map((_, i) => i));
}

/** The hash with `hk=` set to these kinds, or removed when they are all of them. */
export function hashWithKinds(hash: string, kinds: ReadonlySet<number>): string {
  const rest = hash
    .replace(/^#/, "")
    .split("&")
    .filter((p) => p && !p.startsWith("hk="));
  if (kinds.size && kinds.size < HELP_KINDS.length)
    rest.push(`hk=${HELP_KINDS.filter((_, i) => kinds.has(i)).join(",")}`);
  return rest.length ? `#${rest.join("&")}` : "";
}
