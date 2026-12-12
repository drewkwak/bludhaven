// The home report's subway headlines (server only, imported by headlines.ts): from the subway set's
// facts for one address, the few that would surprise someone about to live there. Each fires only
// past a threshold (trains in the open next door, no elevator, a line's delays in the worst third,
// no late-night trains, one of the busiest or quietest stations).
import { count } from "@bludhaven/schema/format";
import { hourName, NIGHT_WAIT_LONG, routeLabel, STEP_FREE_EXTRA_MIN, theLines, walkMinutes, type SubwayFacts } from "../../lib/subway";
import type { Headline } from "./headlines";
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../../lib/i18n";
import { monthLong } from "./format";
import { monthIndex } from "@bludhaven/schema/building";
import { listOf } from "./i18n";

const monthYear = (iso: string) => monthLong(monthIndex(Number(iso.slice(0, 4)), Number(iso.slice(5, 7))));
/** "the A and C" in English; "las líneas A y C" where a language names the line before its letter. */
function lineWords(rs: string[]) {
  if (getLocale() === "en") return theLines(rs);
  const u = [...new Set(rs.map(routeLabel))];
  if (!u.length) return "";
  return u.length === 1 ? m.bld_hl_line_one({ line: u[0]! }) : m.bld_hl_line_many({ lines: listOf(u) });
}
/** An hour of the day: "8 am", "noon". */
const hourWord = (h: number) => (h === 0 ? m.bld_hl_hour_midnight() : h === 12 ? m.bld_hl_hour_noon() : hourName(h));
const tens = (v: number) => (v >= 100 ? Math.round(v / 10) * 10 : v);
const lines = (r: string) => lineWords(r.split(" ").filter(Boolean));
/** A stairs-only station is news only when the nearest step-free one is this far a walk... */
export const STEP_FREE_FAR_MIN = 8;
export { STEP_FREE_EXTRA_MIN };
/** An elevator working less than this share of the year (out over five weeks) is news. */
export const ELEVATOR_OUT = 0.9;
const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

export function subwayCandidates(bbl: string, f: SubwayFacts): Headline[] {
  const out: Headline[] = [];
  // In-page, so the page keeps the name it was asked by (QA-143, QA-180).
  const href = "#subway";
  const home = f.home.c;

  // Trains running in the open beside the building: the noise nobody mentions at a viewing.
  if (f.track && f.track.trains > 0) {
    const t = f.track;
    const raised = t.structure === "Elevated" || t.structure === "Viaduct";
    const dist = Math.max(10, Math.round(t.m / 10) * 10);
    out.push({
      key: "subway-track",
      routes: t.routes,
      tone: "worse",
      tag: "trains",
      title: (raised ? m.bld_hl_track_raised : m.bld_hl_track_open)({ m: count(dist) }),
      body: (t.night ? m.bld_hl_track_body_night : m.bld_hl_track_body)({
        trains: count(tens(t.trains)),
        lines: lineWords(t.routes),
        night: count(tens(t.night ?? 0)),
      }),
      href,
      go: m.bld_hl_go_trains(),
      score: t.m <= 60 ? 70 : t.m <= 100 ? 63 : 56,
    });
  }

  // The station a person would use: stairs only with no step-free station close by, or an elevator out for weeks.
  if (
    home.ada === 0 &&
    f.stepFree &&
    walkMinutes(f.stepFree.m) >= STEP_FREE_FAR_MIN &&
    walkMinutes(f.stepFree.m) - walkMinutes(f.home.m) >= STEP_FREE_EXTRA_MIN
  ) {
    out.push({
      key: "subway-stairs",
      routes: home.r.split(" ").filter(Boolean),
      tone: "worse",
      tag: "subway",
      title: m.bld_hl_stairs_title({ station: home.n, min: walkMinutes(f.stepFree.m) }),
      body: `${m.bld_hl_stairs_only()} ${(f.stepFree.c.ada === 2 ? m.bld_hl_step_free_some : m.bld_hl_step_free)({ name: f.stepFree.c.n, lines: lines(f.stepFree.c.r) })}`,
      href,
      go: m.bld_hl_go_stations(),
      score: 50,
    });
  } else if (home.el && home.el.worst < ELEVATOR_OUT) {
    const days = Math.round((1 - home.el.worst) * 365);
    const one = home.el.n === 1;
    out.push({
      key: "subway-elevator",
      routes: home.r.split(" ").filter(Boolean),
      tone: "worse",
      tag: "subway",
      title: (days >= 355 ? (one ? m.bld_hl_el_one_year : m.bld_hl_el_many_year) : one ? m.bld_hl_el_one_days : m.bld_hl_el_many_days)({
        station: home.n,
        n: count(home.el.n),
        days: count(days),
      }),
      body: (f.elevatorAvail ? m.bld_hl_el_body_avail : m.bld_hl_el_body)({
        month: monthYear(`${f.asOf.elevators}-01`),
        pct: Math.round((f.elevatorAvail ?? 0) * 100),
      }),
      href,
      go: m.bld_hl_go_elevators(),
      score: 52,
    });
  }

  // What delays cost: the best line at the station, since that's the one a commuter would ride.
  const best = f.delays.length ? f.delays.reduce((a, b) => (b.d.hours < a.d.hours ? b : a)) : null;
  if (best) {
    const { d, rank, of, route } = best;
    const name = routeLabel(route);
    // One number a commuter feels, not waiting and riding split apart (review, Nov 30).
    const x = fmt1(d.apt + d.att);
    const month = monthYear(`${f.asOf.delays}-01`);
    if (rank <= Math.ceil(of / 3))
      out.push({
        key: "subway-delays",
        routes: [route],
        tone: "worse",
        tag: "commute",
        title: m.bld_hl_delay_worse({ line: name, h: count(Math.round(d.hours)) }),
        body: (rank === 1 ? m.bld_hl_delay_most : m.bld_hl_delay_rank)({ x, ord: ordinal(rank), of: count(of), month }),
        href,
        go: m.bld_hl_go_delays(),
        score: 46 + Math.max(0, Math.ceil(of / 3) - rank),
      });
    else if (rank > of - Math.ceil(of / 4))
      out.push({
        key: "subway-delays",
        routes: [route],
        tone: "better",
        tag: "commute",
        title: m.bld_hl_delay_better({ line: name, h: count(Math.max(1, Math.round(d.hours))) }),
        body: `${m.bld_hl_delay_only({ x })} ${
          rank === of
            ? m.bld_hl_delay_best({ of: count(of), month })
            : m.bld_hl_delay_fewer({ count: of - rank, n: count(of - rank), of: count(of), month })
        }`,
        href,
        go: m.bld_hl_go_delays(),
        score: 40,
      });
  }

  // Late nights: how long the wait is after 1 am. Said when it's notably long (most of the city waits
  // 20 minutes), or when a station within a walk has trains half again as often.
  const nw = home.late > 0 ? home.nw : undefined;
  const alt = f.nightAlt?.c.nw != null ? { ...f.nightAlt, nw: f.nightAlt.c.nw } : null;
  const altLine = alt ? m.bld_hl_late_alt_walk({ name: alt.c.n, lines: lines(alt.c.lr || alt.c.r), min: walkMinutes(alt.m) }) : "";
  if (nw != null && nw >= NIGHT_WAIT_LONG)
    out.push({
      key: "subway-late",
      routes: (home.lr || home.r).split(" ").filter(Boolean),
      tone: "worse",
      tag: "late nights",
      title: m.bld_hl_late_title({ station: home.n, nw: count(nw) }),
      body: `${m.bld_hl_late_each()}${alt ? ` ${m.bld_hl_late_alt({ name: alt.c.n, lines: lines(alt.c.lr || alt.c.r), min: walkMinutes(alt.m), nw: count(alt.nw) })}` : ""}`,
      href,
      go: m.bld_hl_go_stations(),
      score: 48,
    });
  else if (nw != null && alt)
    out.push({
      key: "subway-late",
      routes: (home.lr || home.r).split(" ").filter(Boolean),
      tone: "worse",
      tag: "late nights",
      title: m.bld_hl_late_alt_title({ name: alt.c.n, anw: count(alt.nw), station: home.n, nw: count(nw) }),
      body: `${altLine} ${m.bld_hl_late_each()}`,
      href,
      go: m.bld_hl_go_stations(),
      score: 42,
    });

  // Crowding: only at the ends.
  const c = f.crowd;
  if (c && c.rank <= 20)
    out.push({
      key: "subway-crowd",
      routes: home.r.split(" ").filter(Boolean),
      tone: "typical",
      tag: "subway",
      title: m.bld_hl_crowd_busy({ station: home.n }),
      body: m.bld_hl_crowd_busy_body({ day: count(tens(c.day)), hour: hourWord(c.peakHour), peak: count(tens(c.peak)) }),
      href,
      go: m.bld_hl_go_busy(),
      score: 36,
    });
  else if (c && c.rank > c.of - 40)
    out.push({
      key: "subway-crowd",
      routes: home.r.split(" ").filter(Boolean),
      tone: "better",
      tag: "subway",
      title: m.bld_hl_crowd_quiet({ station: home.n }),
      body: m.bld_hl_crowd_quiet_body({ day: count(tens(c.day)), busiest: count(tens(c.busiest)) }),
      href,
      go: m.bld_hl_go_busy(),
      score: 34,
    });
  return out;
}

/** "3rd" in English; "3.ª" in Spanish, where it says la línea; the number alone in Chinese ("第3"). */
const ordinal = (n: number) => {
  const l = getLocale();
  if (l === "es") return `${n}.ª`;
  if (l !== "en") return String(n);
  return `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};
