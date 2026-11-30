// The home report's subway headlines (server only, imported by headlines.ts): from the subway set's
// facts for one address, the few that would surprise someone about to live there. Each fires only
// past a threshold (trains in the open next door, no elevator, a line's delays in the worst third,
// no late-night trains, one of the busiest or quietest stations).
import { count } from "@bludhaven/schema/format";
import {
  hourName,
  NIGHT_WAIT_LONG,
  routeLabel,
  STEP_FREE_EXTRA_MIN,
  theLines,
  walkMinutes,
  type SubwayFacts,
} from "../../lib/subway";
import type { Headline } from "./headlines";

const MON = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const monthYear = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const tens = (v: number) => (v >= 100 ? Math.round(v / 10) * 10 : v);
const mins = (m: number) => `${walkMinutes(m)}-minute walk`;
const lines = (r: string) => theLines(r.split(" ").filter(Boolean));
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
    const m = Math.max(10, Math.round(t.m / 10) * 10);
    out.push({
      key: "subway-track",
      routes: t.routes,
      tone: "worse",
      tag: "trains",
      title: raised
        ? `An elevated train runs about ${count(m)} m from this building.`
        : `Subway trains run in the open about ${count(m)} m from this building.`,
      body: `About ${count(tens(t.trains))} trains pass on a weekday on ${theLines(t.routes)}${t.night ? `, ${count(tens(t.night))} of them between 11 pm and 6 am` : ""}, by the MTA's schedule.`,
      href,
      go: "See the trains and stations",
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
      title: `${home.n}, the nearest station, has no elevator; the nearest that does is a ${mins(f.stepFree.m)}.`,
      body: `It's stairs only, which matters with a stroller, a suitcase or a bad knee. The nearest step-free station is ${f.stepFree.c.n} (${lines(f.stepFree.c.r)})${f.stepFree.c.ada === 2 ? ", though only some of its platforms are" : ""}.`,
      href,
      go: "See the stations near here",
      score: 50,
    });
  } else if (home.el && home.el.worst < ELEVATOR_OUT) {
    const days = Math.round((1 - home.el.worst) * 365);
    const one = home.el.n === 1 ? "The elevator" : `One of the ${count(home.el.n)} elevators`;
    out.push({
      key: "subway-elevator",
      routes: home.r.split(" ").filter(Boolean),
      tone: "worse",
      tag: "subway",
      title:
        days >= 355
          ? `${one} at ${home.n} has been out of service all year.`
          : `${one} at ${home.n} was out of service about ${count(days)} days in the last year.`,
      body: `By the MTA's own count, through ${monthYear(`${f.asOf.elevators}-01`)}${f.elevatorAvail ? `; across the system elevators work about ${Math.round(f.elevatorAvail * 100)}% of the time` : ""}.`,
      href,
      go: "See the station's elevators",
      score: 52,
    });
  }

  // What delays cost: the best line at the station, since that's the one a commuter would ride.
  const best = f.delays.length ? f.delays.reduce((a, b) => (b.d.hours < a.d.hours ? b : a)) : null;
  if (best) {
    const { d, rank, of, route } = best;
    const name = routeLabel(route);
    // One number a commuter feels, not waiting and riding split apart (review, Nov 30).
    const per = `about ${fmt1(d.apt + d.att)} minutes to each rush-hour trip`;
    if (rank <= Math.ceil(of / 3))
      out.push({
        key: "subway-delays",
        routes: [route],
        tone: "worse",
        tag: "commute",
        title: `Delays on the ${name} cost a weekday commuter about ${count(Math.round(d.hours))} hours a year.`,
        body: `Late trains add ${per}, the ${rank === 1 ? "most" : `${ordinal(rank)} most`} of ${count(of)} lines, over the year to ${monthYear(`${f.asOf.delays}-01`)}.`,
        href,
        go: "See each line's delays",
        score: 46 + Math.max(0, Math.ceil(of / 3) - rank),
      });
    else if (rank > of - Math.ceil(of / 4))
      out.push({
        key: "subway-delays",
        routes: [route],
        tone: "better",
        tag: "commute",
        title: `The ${name} is one of the most reliable lines: delays cost a commuter about ${count(Math.max(1, Math.round(d.hours)))} hours a year.`,
        body: `Late trains add only ${per}. ${rank === of ? `No other line of the ${count(of)} does better` : `Only ${count(of - rank)} of ${count(of)} lines do better`}, over the year to ${monthYear(`${f.asOf.delays}-01`)}.`,
        href,
        go: "See each line's delays",
        score: 40,
      });
  }

  // Late nights: how long the wait is after 1 am. Said when it's notably long (most of the city waits
  // 20 minutes), or when a station within a walk has trains half again as often.
  const nw = home.late > 0 ? home.nw : undefined;
  const alt = f.nightAlt?.c.nw != null ? { ...f.nightAlt, nw: f.nightAlt.c.nw } : null;
  const altLine = alt ? `${alt.c.n} (${lines(alt.c.lr || alt.c.r)}) is a ${mins(alt.m)}.` : "";
  if (nw != null && nw >= NIGHT_WAIT_LONG)
    out.push({
      key: "subway-late",
      routes: (home.lr || home.r).split(" ").filter(Boolean),
      tone: "worse",
      tag: "late nights",
      title: `After 1 am, trains at ${home.n} come only about every ${count(nw)} minutes.`,
      body: `Each way, on a weeknight from 1 to 5 am, by the MTA's schedule.${alt ? ` ${alt.c.n} (${lines(alt.c.lr || alt.c.r)}), a ${mins(alt.m)}, has one about every ${count(alt.nw)}.` : ""}`,
      href,
      go: "See the stations near here",
      score: 48,
    });
  else if (nw != null && alt)
    out.push({
      key: "subway-late",
      routes: (home.lr || home.r).split(" ").filter(Boolean),
      tone: "worse",
      tag: "late nights",
      title: `After 1 am, ${alt.c.n} has a train about every ${count(alt.nw)} minutes; ${home.n} only every ${count(nw)}.`,
      body: `${altLine} Each way, on a weeknight from 1 to 5 am, by the MTA's schedule.`,
      href,
      go: "See the stations near here",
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
      title: `${home.n} is one of the 20 busiest stations in the city.`,
      body: `About ${count(tens(c.day))} people come in on a weekday, the most at ${hourName(c.peakHour)} (${count(tens(c.peak))} in that hour).`,
      href,
      go: "See the station's busy hours",
      score: 36,
    });
  else if (c && c.rank > c.of - 40)
    out.push({
      key: "subway-crowd",
      routes: home.r.split(" ").filter(Boolean),
      tone: "better",
      tag: "subway",
      title: `${home.n} is one of the quietest stations in the city.`,
      body: `About ${count(tens(c.day))} people come in on a weekday; the busiest station sees ${count(tens(c.busiest))}.`,
      href,
      go: "See the station's busy hours",
      score: 34,
    });
  return out;
}

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
