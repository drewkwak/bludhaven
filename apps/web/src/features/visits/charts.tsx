// The visitors page's three small charts: today's visits by hour against yesterday's, visits by
// day, and page views by minute for the last half hour. Each one is scrubbable: the pointer (or a
// finger) on a chart names the hour or day under it in the card's line above, instead of a tooltip.
import * as stylex from "@stylexjs/stylex";
import { useState, type PointerEvent } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Day } from "./report";

const W = 240;
const H = 64;

/** The index under the pointer, for `n` evenly spaced slots across the element. */
function slotAt(e: PointerEvent<HTMLElement>, n: number): number {
  const r = e.currentTarget.getBoundingClientRect();
  return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
}

function linePath(vals: number[], max: number): string {
  return vals
    .map((v, i) => `${i ? "L" : "M"}${((i / 23) * W).toFixed(1)},${(H - (v / max) * (H - 4)).toFixed(1)}`)
    .join("");
}

export const hourText = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** Today's visits by hour (a line with a soft fill) over yesterday's (dashed), 24 hours wide. */
export function HourSpark({
  today,
  yesterday,
  onScrub,
}: {
  today: number[];
  yesterday: number[];
  onScrub: (h: number | null) => void;
}) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(1, ...today, ...yesterday);
  const line = linePath(today, max);
  const last = today.length - 1;
  const area = `${line}L${((last / 23) * W).toFixed(1)},${H}L0,${H}Z`;
  const pick = (h: number | null) => {
    setAt(h);
    onScrub(h);
  };
  // The line's end, as a share of the chart's height (the SVG's y over H).
  const endY = 1 - ((today[last] ?? 0) / max) * ((H - 4) / H);
  return (
    <div
      {...stylex.props(s.spark)}
      onPointerMove={(e) => pick(slotAt(e, 24))}
      onPointerDown={(e) => pick(slotAt(e, 24))}
      onPointerLeave={() => pick(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden {...stylex.props(s.svg)}>
        <path d={linePath(yesterday, max)} vectorEffect="non-scaling-stroke" {...stylex.props(s.ghost)} />
        <path d={area} {...stylex.props(s.area)} />
        <path d={line} vectorEffect="non-scaling-stroke" {...stylex.props(s.line)} />
      </svg>
      <span
        aria-hidden
        {...stylex.props(s.now)}
        style={{ left: `${(last / 23) * 100}%`, top: `calc(${endY.toFixed(3)} * (100% - 20px))` }}
      />
      {at !== null && <span aria-hidden {...stylex.props(s.cursor)} style={{ left: `${(at / 23) * 100}%` }} />}
      <div aria-hidden {...stylex.props(s.ticks)}>
        <span>12 AM</span>
        <span>6 AM</span>
        <span>12 PM</span>
        <span>6 PM</span>
        <span />
      </div>
    </div>
  );
}

const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" });

/** Visits per day as columns, today strongest; days before visits were counted are faint. */
export function DayBars({
  days,
  since,
  onScrub,
}: {
  days: Day[];
  since?: string;
  onScrub: (i: number | null) => void;
}) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.visits));
  const pick = (i: number | null) => {
    setAt(i);
    onScrub(i);
  };
  const few = days.length <= 7;
  return (
    <div
      {...stylex.props(s.bars)}
      onPointerMove={(e) => pick(slotAt(e, days.length))}
      onPointerDown={(e) => pick(slotAt(e, days.length))}
      onPointerLeave={() => pick(null)}
    >
      {days.map((d, i) => (
        <div key={d.day} {...stylex.props(s.col)}>
          <div {...stylex.props(s.barBox)}>
            <div
              {...stylex.props(
                s.bar,
                i === days.length - 1 && s.barToday,
                since !== undefined && d.day < since && s.barEarly,
                at === i && s.barOn,
              )}
              style={{ height: `${Math.max(2, (d.visits / max) * 100)}%` }}
            />
          </div>
          {few && <span {...stylex.props(s.day, i === days.length - 1 && s.dayToday)}>{weekday(d.day)}</span>}
        </div>
      ))}
    </div>
  );
}

/** Page views per minute, the last 30 minutes, newest on the right. */
export function MinuteBars({ minutes }: { minutes: number[] }) {
  const max = Math.max(1, ...minutes);
  return (
    <div aria-hidden {...stylex.props(s.mins)}>
      {minutes.map((n, i) => (
        <span
          key={i}
          {...stylex.props(s.min, n > 0 && s.minOn)}
          style={{ height: `${Math.max(8, (n / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

const s = stylex.create({
  spark: { position: "relative", height: "88px", paddingBottom: "20px", touchAction: "pan-y", cursor: "crosshair" },
  svg: { display: "block", width: "100%", height: "100%", overflow: "visible" },
  ghost: { fill: "none", stroke: color.fg3, strokeWidth: 1.25, strokeDasharray: "3 3", opacity: 0.7 },
  area: { fill: color.fg, fillOpacity: 0.07 },
  line: { fill: "none", stroke: color.fg, strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round" },
  now: {
    position: "absolute",
    width: "8px",
    height: "8px",
    marginLeft: "-4px",
    marginTop: "-4px",
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: color.better,
    boxShadow: `0 0 0 3px ${color.betterTint}`,
  },
  cursor: {
    position: "absolute",
    top: 0,
    bottom: "20px",
    width: "1px",
    backgroundColor: color.fg3,
    pointerEvents: "none",
  },
  ticks: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    display: "flex",
    justifyContent: "space-between",
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  bars: {
    display: "flex",
    alignItems: "stretch",
    gap: "4px",
    height: "88px",
    touchAction: "pan-y",
    cursor: "crosshair",
  },
  col: { flex: "1 1 0", display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 },
  barBox: { flex: 1, display: "flex", alignItems: "flex-end" },
  bar: {
    width: "100%",
    // Square-ish tops: a column's height is the value, so a big round cap would blur it.
    borderRadius: "4px",
    cornerShape: "round",
    backgroundColor: color.fg3,
    opacity: 0.55,
    transitionProperty: "height, opacity",
    transitionDuration: motion.glide,
    transitionTimingFunction: motion.easeOut,
  },
  barToday: { backgroundColor: color.fg, opacity: 1 },
  barEarly: { opacity: 0.22 },
  barOn: { opacity: 1 },
  day: { textAlign: "center", fontSize: t.xs, color: color.fg3, lineHeight: "16px" },
  dayToday: { color: color.fg, fontWeight: t.w600 },
  mins: { display: "flex", alignItems: "flex-end", gap: "2px", height: "24px", width: "100%" },
  min: { flex: "1 1 0", borderRadius: shape.round, backgroundColor: color.rule2, minHeight: "2px" },
  minOn: { backgroundColor: color.better },
});
