// Subway headlines for the home report (server only, imported by headlines.ts).
import { count } from "@bludhaven/schema/format";
import { monthIndex } from "@bludhaven/schema/building";
import { hourName, NIGHT_WAIT_LONG, routeLabel, STEP_FREE_EXTRA_MIN, theLines, walkMinutes, type SubwayFacts } from "../../lib/subway";
import type { Headline, Tone } from "./headlines";
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../../lib/i18n";
import { listOf, monthLong } from "./format";

export const STEP_FREE_FAR_MIN = 8, ELEVATOR_OUT = 0.9;
export { STEP_FREE_EXTRA_MIN };

const monthYear = (iso: string) => monthLong(monthIndex(Number(iso.slice(0, 4)), Number(iso.slice(5, 7))));
const hourWord = (h: number) => (h === 0 ? m.bld_hl_hour_midnight() : h === 12 ? m.bld_hl_hour_noon() : hourName(h));
const tens = (v: number) => (v >= 100 ? Math.round(v / 10) * 10 : v);
const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const splitRoutes = (r: string) => r.split(" ").filter(Boolean);
const ordinal = (n: number) =>
  getLocale() === "es" ? `${n}.ª` : `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

function lineWords(rs: string[]) {
  if (getLocale() === "en") return theLines(rs);
  const u = [...new Set(rs.map(routeLabel))];
  return !u.length ? "" : u.length === 1 ? m.bld_hl_line_one({ line: u[0]! }) : m.bld_hl_line_many({ lines: listOf(u) });
}
const lines = (r: string) => lineWords(splitRoutes(r));

export function subwayCandidates(_bbl: string, f: SubwayFacts): Headline[] {
  const out: Headline[] = [];
  const add = (key: string, routes: string[], tone: Tone, tag: string, title: string, body: string, go: string, score: number) =>
    out.push({ key, routes, tone, tag, title, body, href: "#subway", go, score });
  const home = f.home.c, homeRoutes = splitRoutes(home.r);

  if (f.track && f.track.trains > 0) {
    const t = f.track;
    const dist = Math.max(10, Math.round(t.m / 10) * 10);
    add(
      "subway-track", t.routes, "worse", "trains",
      (t.structure === "Elevated" || t.structure === "Viaduct" ? m.bld_hl_track_raised : m.bld_hl_track_open)({ m: count(dist) }),
      (t.night ? m.bld_hl_track_body_night : m.bld_hl_track_body)({ trains: count(tens(t.trains)), lines: lineWords(t.routes), night: count(tens(t.night ?? 0)) }),
      m.bld_hl_go_trains(), t.m <= 60 ? 70 : t.m <= 100 ? 63 : 56,
    );
  }

  if (home.ada === 0 && f.stepFree && walkMinutes(f.stepFree.m) >= STEP_FREE_FAR_MIN && walkMinutes(f.stepFree.m) - walkMinutes(f.home.m) >= STEP_FREE_EXTRA_MIN) {
    add(
      "subway-stairs", homeRoutes, "worse", "subway",
      m.bld_hl_stairs_title({ station: home.n, min: walkMinutes(f.stepFree.m) }),
      `${m.bld_hl_stairs_only()} ${(f.stepFree.c.ada === 2 ? m.bld_hl_step_free_some : m.bld_hl_step_free)({ name: f.stepFree.c.n, lines: lines(f.stepFree.c.r) })}`,
      m.bld_hl_go_stations(), 50,
    );
  } else if (home.el && home.el.worst < ELEVATOR_OUT) {
    const days = Math.round((1 - home.el.worst) * 365), one = home.el.n === 1;
    add(
      "subway-elevator", homeRoutes, "worse", "subway",
      (days >= 355 ? (one ? m.bld_hl_el_one_year : m.bld_hl_el_many_year) : one ? m.bld_hl_el_one_days : m.bld_hl_el_many_days)({ station: home.n, n: count(home.el.n), days: count(days) }),
      (f.elevatorAvail ? m.bld_hl_el_body_avail : m.bld_hl_el_body)({ month: monthYear(`${f.asOf.elevators}-01`), pct: Math.round((f.elevatorAvail ?? 0) * 100) }),
      m.bld_hl_go_elevators(), 52,
    );
  }

  const best = f.delays.length ? f.delays.reduce((a, b) => (b.d.hours < a.d.hours ? b : a)) : null;
  if (best) {
    const { d, rank, of, route } = best, name = routeLabel(route), x = fmt1(d.apt + d.att), month = monthYear(`${f.asOf.delays}-01`);
    if (rank <= Math.ceil(of / 3))
      add("subway-delays", [route], "worse", "commute", m.bld_hl_delay_worse({ line: name, h: count(Math.round(d.hours)) }),
        (rank === 1 ? m.bld_hl_delay_most : m.bld_hl_delay_rank)({ x, ord: ordinal(rank), of: count(of), month }), m.bld_hl_go_delays(), 46 + Math.max(0, Math.ceil(of / 3) - rank));
    else if (rank > of - Math.ceil(of / 4))
      add("subway-delays", [route], "better", "commute", m.bld_hl_delay_better({ line: name, h: count(Math.max(1, Math.round(d.hours))) }),
        `${m.bld_hl_delay_only({ x })} ${rank === of ? m.bld_hl_delay_best({ of: count(of), month }) : m.bld_hl_delay_fewer({ count: of - rank, n: count(of - rank), of: count(of), month })}`,
        m.bld_hl_go_delays(), 40);
  }

  const nw = home.late > 0 ? home.nw : undefined;
  const alt = f.nightAlt?.c.nw != null ? { ...f.nightAlt, nw: f.nightAlt.c.nw } : null;
  const lateRoutes = splitRoutes(home.lr || home.r);
  if (nw != null && nw >= NIGHT_WAIT_LONG)
    add("subway-late", lateRoutes, "worse", "late nights", m.bld_hl_late_title({ station: home.n, nw: count(nw) }),
      `${m.bld_hl_late_each()}${alt ? ` ${m.bld_hl_late_alt({ name: alt.c.n, lines: lines(alt.c.lr || alt.c.r), min: walkMinutes(alt.m), nw: count(alt.nw) })}` : ""}`,
      m.bld_hl_go_stations(), 48);
  else if (nw != null && alt)
    add("subway-late", lateRoutes, "worse", "late nights", m.bld_hl_late_alt_title({ name: alt.c.n, anw: count(alt.nw), station: home.n, nw: count(nw) }),
      `${m.bld_hl_late_alt_walk({ name: alt.c.n, lines: lines(alt.c.lr || alt.c.r), min: walkMinutes(alt.m) })} ${m.bld_hl_late_each()}`,
      m.bld_hl_go_stations(), 42);

  const c = f.crowd;
  if (c && c.rank <= 20)
    add("subway-crowd", homeRoutes, "typical", "subway", m.bld_hl_crowd_busy({ station: home.n }),
      m.bld_hl_crowd_busy_body({ day: count(tens(c.day)), hour: hourWord(c.peakHour), peak: count(tens(c.peak)) }), m.bld_hl_go_busy(), 36);
  else if (c && c.rank > c.of - 40)
    add("subway-crowd", homeRoutes, "better", "subway", m.bld_hl_crowd_quiet({ station: home.n }),
      m.bld_hl_crowd_quiet_body({ day: count(tens(c.day)), busiest: count(tens(c.busiest)) }), m.bld_hl_go_busy(), 34);
  return out;
}
