// Under the stage in the sun view (ADR 0023): the day, a clock you drag or play, one lane per floor
// showing when it has direct sun, and the hours by floor and side of the building.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { clock, floorsShown, hoursText, SUN_STEP } from "./sun";
import type { DaySummary } from "./sunwork";
import type { SunDayChoice, SunKey } from "./days";

/** How long a played day takes, sunrise to sunset. */
const PLAY_MS = MOTION_MS.play * 12;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export default function SunPanel({
  days,
  chosen,
  onDay,
  minute,
  onMinute,
  d,
}: {
  days: SunDayChoice[];
  chosen: SunKey;
  onDay: (k: SunKey) => void;
  minute: number;
  onMinute: (m: number) => void;
  /** The chosen day worked out; null while it is being worked out. */
  d: DaySummary | null;
}) {
  const [playing, setPlaying] = useState(false);
  const [still] = useState(
    () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const now = useRef(minute);
  now.current = minute;
  useEffect(() => {
    if (!playing || !d) return;
    let id = 0,
      last = -1,
      m = now.current >= d.sunset - SUN_STEP ? d.sunrise : now.current;
    const span = d.sunset - d.sunrise;
    const tick = (ts: number) => {
      if (last >= 0) m += ((ts - last) / PLAY_MS) * span;
      last = ts;
      if (m >= d.sunset) {
        onMinute(d.sunset);
        setPlaying(false);
        return;
      }
      onMinute(Math.round(m));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, d]); // eslint-disable-line react-hooks/exhaustive-deps

  const choice = days.find((x) => x.key === chosen)!;
  const span = d ? d.sunset - d.sunrise : 1;
  const x = (m: number) => `${(((m - (d?.sunrise ?? 0)) / span) * 100).toFixed(3)}%`;
  const shown = d ? floorsShown(d.floors.length) : [];
  const lane = (f: number) => {
    const row = d!.floors[f - 1] ?? [];
    const segs: [number, number][] = [];
    row.forEach((v, k) => {
      if (!v) return;
      const m = d!.minutes[k]!;
      const last = segs.at(-1);
      if (last && last[1] === m) last[1] = m + SUN_STEP;
      else segs.push([m, m + SUN_STEP]);
    });
    return { segs, hours: (row.reduce((a, v) => a + v, 0) * SUN_STEP) / 60 };
  };
  const ticks = d
    ? [
        d.sunrise,
        ...[8, 10, 12, 14, 16, 18, 20].map((h) => h * 60).filter((m) => m > d.sunrise + 50 && m < d.sunset - 50),
        d.sunset,
      ]
    : [];
  const sides = d ? d.sides.filter((s) => s.hours.some((h) => h != null) || d.sides.length <= 4) : [];

  return (
    <section aria-labelledby="sun-h" {...stylex.props(s.wrap)}>
      <h2 id="sun-h" {...stylex.props(s.h2)}>
        <span {...stylex.props(s.h2L)}>Direct sun</span>
        <span>
          {d
            ? `${choice.label}${choice.note ? `, ${choice.note}` : ""} · sunrise ${clock(d.sunrise)}, sunset ${clock(d.sunset)}`
            : "Working out the day…"}
        </span>
      </h2>
      <div {...stylex.props(s.bar)}>
        <div role="group" aria-label="Day" {...stylex.props(s.chips)}>
          {days.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={c.key === chosen}
              onClick={() => onDay(c.key)}
              {...stylex.props(s.chip, c.key === chosen && s.chipOn)}
            >
              {c.label}
            </button>
          ))}
        </div>
        {d && !still ? (
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-pressed={playing}
            {...stylex.props(s.chip, playing && s.chipOn)}
          >
            {playing ? "Pause" : "Play the day"}
          </button>
        ) : null}
      </div>
      {d ? (
        <>
          <div {...stylex.props(s.grid)}>
            <span aria-hidden="true" {...stylex.props(s.time)}>
              {clock(minute)}
            </span>
            <input
              aria-label="Time of day"
              type="range"
              min={d.sunrise}
              max={d.sunset}
              step={1}
              value={Math.min(d.sunset, Math.max(d.sunrise, minute))}
              aria-valuetext={clock(minute)}
              onChange={(e) => {
                setPlaying(false);
                onMinute(Number(e.currentTarget.value));
              }}
              {...stylex.props(s.range)}
            />
            <span />
            {shown.map((f) => {
              const l = lane(f);
              return (
                <div key={f} {...stylex.props(s.row)}>
                  <span {...stylex.props(s.fl)}>Floor {f}</span>
                  <div
                    {...stylex.props(s.track)}
                    aria-label={`Floor ${f}: ${hoursText(l.hours)} of direct sun`}
                    role="img"
                  >
                    {l.segs.map(([a, b]) => (
                      <i key={a} {...stylex.props(s.seg, s.at(x(a), x(b)))} />
                    ))}
                    <i {...stylex.props(s.now, s.left(x(Math.min(d.sunset, Math.max(d.sunrise, minute)))))} />
                  </div>
                  <span {...stylex.props(s.hrs)}>{hoursText(l.hours)}</span>
                </div>
              );
            })}
            <span />
            <div {...stylex.props(s.axis)} aria-hidden="true">
              {ticks.map((m) => (
                <span key={m} {...stylex.props(s.tick, s.left(x(m)))}>
                  {clock(m).replace(":00", "")}
                </span>
              ))}
            </div>
            <span />
          </div>
          {sides.length ? (
            <table {...stylex.props(s.table)}>
              <caption {...stylex.props(s.tcap)}>
                Hours of direct sun on {choice.label}, on the sunniest part of each side
              </caption>
              <thead>
                <tr>
                  <th scope="col" {...stylex.props(s.th, s.thL)}>
                    Floor
                  </th>
                  {sides.map((x) => (
                    <th key={x.side} scope="col" {...stylex.props(s.th)}>
                      {cap(x.side)} side
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr key={f}>
                    <th scope="row" {...stylex.props(s.td, s.thL)}>
                      {f}
                    </th>
                    {sides.map((x) => {
                      const h = x.hours[f - 1];
                      return (
                        <td key={x.side} {...stylex.props(s.td, (h == null || h === 0) && s.dim)}>
                          {h == null ? "shared wall" : hoursText(h)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <p {...stylex.props(s.cap)}>
            Worked out from the sun's path over this spot and every building outline and roof height within about 500 m,
            every {SUN_STEP} minutes. City records don't say which way an apartment faces, so each side is shown on its
            own. Roofs are flat in the data, and trees, awnings and window recesses are not in it, so real direct light
            is a little less than shown, never more.
          </p>
        </>
      ) : null}
    </section>
  );
}

const s = stylex.create({
  wrap: { paddingTop: "4px", paddingBottom: "14px", paddingInline: "20px", borderBottom: `1px solid ${color.rule}` },
  h2: {
    marginTop: "10px",
    marginBottom: "10px",
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: "12px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
  },
  h2L: { color: color.fg, fontWeight: t.w500 },
  bar: { display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", marginBottom: "12px" },
  chips: { display: "flex", gap: "6px", flexWrap: "wrap" },
  chip: {
    appearance: "none",
    font: "inherit",
    fontSize: t.sm,
    color: color.fg2,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingBlock: "3px",
    paddingInline: "10px",
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
  chipOn: { backgroundColor: color.raise, color: color.fg, borderColor: color.fg3 },
  grid: {
    display: "grid",
    gridTemplateColumns: "72px minmax(0, 1fr) 56px",
    columnGap: "12px",
    rowGap: "4px",
    alignItems: "center",
  },
  time: { fontSize: t.md, color: color.sun, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  range: { width: "100%", margin: 0, accentColor: color.sun, cursor: "pointer" },
  row: { display: "contents" },
  fl: { fontSize: t.sm, color: color.fg2 },
  track: { position: "relative", height: "10px", backgroundColor: color.raise },
  seg: { position: "absolute", top: 0, bottom: 0, backgroundColor: color.sun, opacity: 0.85 },
  at: (l: string, r: string) => ({ left: l, right: `calc(100% - ${r})` }),
  left: (l: string) => ({ left: l }),
  now: { position: "absolute", top: "-3px", bottom: "-3px", width: "1px", backgroundColor: color.fg },
  hrs: { fontSize: t.sm, color: color.fg, textAlign: "right", fontVariantNumeric: "tabular-nums" },
  axis: { position: "relative", height: "18px", fontSize: t.xs, color: color.fg3 },
  tick: { position: "absolute", transform: "translateX(-50%)", whiteSpace: "nowrap" },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    marginTop: "14px",
    fontSize: t.sm,
    fontVariantNumeric: "tabular-nums",
  },
  tcap: { captionSide: "top", textAlign: "left", color: color.fg3, paddingBottom: "6px" },
  th: {
    textAlign: "right",
    fontWeight: t.w500,
    color: color.fg3,
    paddingBlock: "3px",
    paddingInline: "6px",
    borderBottom: `1px solid ${color.rule}`,
  },
  thL: { textAlign: "left", color: color.fg2, fontWeight: t.w400 },
  td: { textAlign: "right", color: color.fg, paddingBlock: "3px", paddingInline: "6px" },
  dim: { color: color.fg3 },
  cap: { marginTop: "12px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
