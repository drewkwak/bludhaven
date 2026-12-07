// The visitors page's top cards: the last half hour, today against yesterday, and the trend by day.
// Each leads with one number; the line under it names whatever the pointer rests on in the chart.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { DayBars, HourSpark, MinuteBars, hourText } from "./charts";
import { changeOf, countText, type Day, type Range, type Visits } from "./report";

const plural = (n: number, one: string, many: string) => `${countText(n)} ${n === 1 ? one : many}`;
const dayText = (day: string, o: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

/** A number still loading: a block the size of the number it stands for. */
const Skel = ({ wide = false }: { wide?: boolean }) => (
  <span aria-hidden {...stylex.props(s.skel, wide && s.skelWide)} />
);

function Change({ pct, than }: { pct: number | undefined; than: string }) {
  if (pct === undefined) return null;
  return (
    <span {...stylex.props(s.change, pct > 0 && s.up)}>
      {pct > 0 ? "+" : ""}
      {pct}% {than}
    </span>
  );
}

function Head({ label, aside }: { label: string; aside?: ReactNode }) {
  return (
    <div {...stylex.props(s.head)}>
      <h2 {...stylex.props(s.label)}>{label}</h2>
      {aside}
    </div>
  );
}

export function LiveCard({ live }: { live: Visits["live"] | undefined }) {
  return (
    <section aria-live="polite" {...stylex.props(part.card, s.live)}>
      <span aria-hidden {...stylex.props(s.dot, live !== undefined && live.views + live.visits > 0 && s.dotOn)} />
      <p {...stylex.props(s.liveText)}>
        {live ? <strong {...stylex.props(s.liveNum)}>{plural(live.visits, "visit", "visits")}</strong> : <Skel />}
        <span {...stylex.props(s.liveRest)}>
          {" "}
          in the last 30 minutes{live ? ` · ${plural(live.views, "page view", "page views")}` : ""}
        </span>
      </p>
      <div {...stylex.props(s.liveBars)}>
        <MinuteBars minutes={live?.minutes ?? Array.from({ length: 30 }, () => 0)} />
      </div>
    </section>
  );
}

export function TodayCard({ today }: { today: Visits["today"] | undefined }) {
  const [hour, setHour] = useState<number | null>(null);
  const at = hour ?? -1;
  const line =
    today && hour !== null
      ? `${hourText(hour)} · ${plural(today.hours[at] ?? 0, "visit", "visits")} · yesterday ${countText(today.yesterday[at] ?? 0)}`
      : today && plural(today.views, "page view", "page views");
  return (
    <section {...stylex.props(part.card, s.card)}>
      <Head
        label="Today"
        aside={today && <Change pct={changeOf(today.visits, today.yesterdaySoFar)} than="vs. yesterday" />}
      />
      <div {...stylex.props(s.figure)}>
        {today ? <span {...stylex.props(s.big)}>{countText(today.visits)}</span> : <Skel wide />}
        <span {...stylex.props(s.unit)}>visits</span>
      </div>
      <p {...stylex.props(s.sub)}>{line ?? <Skel />}</p>
      <HourSpark today={today?.hours ?? [0]} yesterday={today?.yesterday ?? []} onScrub={setHour} />
    </section>
  );
}

const sum = (days: Day[], k: "visits" | "views") => days.reduce((a, d) => a + d[k], 0);

/** The days a trend card shows, the same number before them, and whether some predate direct visits. */
function trendOf(days: Day[] | undefined, range: Range, since: string | undefined) {
  const n = range === "30d" ? 30 : 7;
  const shown = days?.slice(-n) ?? [];
  const early = since !== undefined && (shown[0]?.day ?? "") < since;
  const change =
    n === 7 && !early ? changeOf(sum(shown, "visits"), sum(days?.slice(-2 * n, -n) ?? [], "visits")) : undefined;
  const bars = shown.length ? shown : Array.from({ length: n }, (_, k) => ({ day: String(k), visits: 0, views: 0 }));
  return { n, shown, early, change, bars };
}

function trendLine(pick: Day | undefined, shown: Day[]): string {
  if (pick) return `${dayText(pick.day)} · ${plural(pick.visits, "visit", "visits")} · ${countText(pick.views)} views`;
  return plural(sum(shown, "views"), "page view", "page views");
}

export function TrendCard({ days, range, since }: { days: Day[] | undefined; range: Range; since?: string }) {
  const [i, setI] = useState<number | null>(null);
  const { n, shown, early, change, bars } = trendOf(days, range, since);
  const line = days && trendLine(i === null ? undefined : shown[i], shown);
  return (
    <section {...stylex.props(part.card, s.card)}>
      <Head label={`Last ${n} days`} aside={days && <Change pct={change} than="vs. week before" />} />
      <div {...stylex.props(s.figure)}>
        {days ? <span {...stylex.props(s.big)}>{countText(sum(shown, "visits"))}</span> : <Skel wide />}
        <span {...stylex.props(s.unit)}>visits</span>
      </div>
      <p {...stylex.props(s.sub)}>{line ?? <Skel />}</p>
      <DayBars days={bars} {...(since ? { since } : {})} onScrub={setI} />
      {early && since && (
        <p {...stylex.props(s.foot)}>
          Direct visits counted since {dayText(since, { month: "short", day: "numeric" })}
        </p>
      )}
    </section>
  );
}

const s = stylex.create({
  card: {
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
    padding: { default: space.s4, [media.phone]: space.s3 },
  },
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.s2, minHeight: "24px" },
  label: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg2 },
  change: {
    fontSize: t.sm,
    fontWeight: t.w500,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    paddingInline: space.s2,
    lineHeight: "22px",
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: color.raise,
  },
  up: { color: color.better, backgroundColor: color.betterTint },
  figure: { display: "flex", alignItems: "baseline", gap: space.s2 },
  // The one hero number per card: larger than the type scale's top step on purpose.
  big: {
    fontSize: "2.5rem",
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    lineHeight: 1.05,
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
  },
  unit: { fontSize: t.md, color: color.fg3 },
  sub: {
    margin: 0,
    minHeight: "20px",
    fontSize: t.sm,
    color: color.fg2,
    fontVariantNumeric: "tabular-nums",
    marginBottom: space.s2,
  },
  foot: { margin: 0, marginTop: space.s1, fontSize: t.xs, color: color.fg3 },
  skel: {
    display: "inline-block",
    width: "4em",
    height: "0.9em",
    verticalAlign: "middle",
    borderRadius: shape.radiusSm,
    backgroundColor: color.raise,
  },
  skelWide: { width: "3.2rem", height: "2.4rem" },
  live: {
    display: "grid",
    gridTemplateColumns: { default: "auto 1fr minmax(120px, 220px)", [media.phone]: "auto 1fr" },
    alignItems: "center",
    columnGap: space.s3,
    rowGap: space.s2,
    paddingInline: { default: space.s4, [media.phone]: space.s3 },
  },
  dot: {
    width: "10px",
    height: "10px",
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: color.fg3,
  },
  dotOn: {
    backgroundColor: color.better,
    boxShadow: `0 0 0 4px ${color.betterTint}`,
    animationName: stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.45 } }),
    animationDuration: motion.working,
    animationIterationCount: "infinite",
    animationTimingFunction: "ease-in-out",
  },
  liveText: { margin: 0, fontSize: t.md, color: color.fg, minWidth: 0 },
  liveNum: { fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  liveRest: { color: color.fg2 },
  liveBars: { gridColumn: { default: "auto", [media.phone]: "1 / -1" } },
});
