// Rent over time for one place: the median as a line, the 90% margin of error as a band around it,
// and reference lines for the neighborhood it sits in and the typical place of its kind. ACS 5-year
// spans overlap, so the caption says neighboring points share years. Gaps (no estimate, or 2001 to
// 2008 when tracts have none) break both the line and the band. A pointer or the arrow keys move a
// cursor; the key above the plot reads every line at it. Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { usd } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { niceStep } from "./format";
import type { RentSeries } from "./types";

const W = 600,
  H = 160,
  PAD_T = 10,
  PAD_B = 22,
  PAD_R = 4;
const DASH = { parent: "5 3", typical: "1.5 3" } as const;

export function RentBand({
  rent,
  label = "This place",
}: {
  rent: RentSeries;
  label?: string;
}) {
  const pts = rent.points.filter((p) => p.year >= 2009);
  const have = pts.filter((p) => p.v != null);
  const [cur, setCur] = useState<number | null>(null);
  if (have.length < 2) return null;
  const idx = new Map(rent.points.map((p, i) => [p.year, i]));
  const refs = (rent.compare ?? []).map((c) => ({
    ...c,
    at: (y: number) => c.values[idx.get(y) ?? -1] ?? null,
  }));
  const refVals = refs
    .flatMap((r) => pts.map((p) => r.at(p.year)))
    .filter((v): v is number => v != null);
  const lo = Math.min(...have.map((p) => p.v! - (p.m ?? 0)), ...refVals);
  const hi = Math.max(...have.map((p) => p.v! + (p.m ?? 0)), ...refVals);
  const step = niceStep((hi - lo) / 3);
  const y0 = Math.floor(lo / step) * step,
    y1 = Math.ceil(hi / step) * step;
  const yr0 = pts[0]!.year,
    yr1 = pts[pts.length - 1]!.year;
  const X = (y: number) => ((y - yr0) / Math.max(1, yr1 - yr0)) * (W - PAD_R);
  const Y = (v: number) =>
    PAD_T + (1 - (v - y0) / (y1 - y0 || 1)) * (H - PAD_T - PAD_B);
  // Runs of consecutive years with a value.
  const runsOf = (get: (y: number) => number | null) => {
    const out: number[][] = [];
    let run: number[] = [];
    for (const p of pts) {
      if (get(p.year) == null) {
        if (run.length) out.push(run);
        run = [];
        continue;
      }
      if (run.length && p.year - run[run.length - 1]! > 1) {
        out.push(run);
        run = [];
      }
      run.push(p.year);
    }
    if (run.length) out.push(run);
    return out;
  };
  const byYear = new Map(pts.map((p) => [p.year, p]));
  const own = (y: number) => byYear.get(y)?.v ?? null;
  const runs = runsOf(own);
  const band = runs
    .map((r) => {
      const up = r.map((y) => {
        const p = byYear.get(y)!;
        return `${X(y).toFixed(1)},${Y(p.v! + (p.m ?? 0)).toFixed(1)}`;
      });
      const dn = [...r].reverse().map((y) => {
        const p = byYear.get(y)!;
        return `${X(y).toFixed(1)},${Y(p.v! - (p.m ?? 0)).toFixed(1)}`;
      });
      return `M${[...up, ...dn].join("L")}Z`;
    })
    .join("");
  const lineOf = (get: (y: number) => number | null) =>
    runsOf(get)
      .map(
        (r) =>
          `M${r.map((y) => `${X(y).toFixed(1)},${Y(get(y)!).toFixed(1)}`).join("L")}`,
      )
      .join("");
  const last = have[have.length - 1]!;
  const ticks: number[] = [];
  for (let v = y0; v <= y1 + 1; v += step) ticks.push(v);
  // First and last always; every fifth year between, unless it would crowd an end label.
  // Five years from either end at least: at panel width a year is about 9px, and a label about 30px.
  const yearTicks = pts.filter(
    (p) =>
      p.year === yr0 ||
      p.year === yr1 ||
      (p.year % 5 === 0 && p.year - yr0 >= 5 && yr1 - p.year >= 5),
  );

  // The cursor snaps to estimates this place has; with none chosen, the key reads the latest.
  const at = cur != null ? (byYear.get(cur) ?? last) : last;
  const years = have.map((p) => p.year);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const yr = yr0 + ((e.clientX - b.left) / b.width) * (yr1 - yr0);
    setCur(
      years.reduce((a, c) => (Math.abs(c - yr) < Math.abs(a - yr) ? c : a)),
    );
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = years.indexOf(at.year);
    if (e.key === "ArrowLeft") setCur(years[Math.max(0, i - 1)]!);
    else if (e.key === "ArrowRight")
      setCur(years[Math.min(years.length - 1, i + 1)]!);
    else if (e.key === "Home") setCur(years[0]!);
    else if (e.key === "End") setCur(years[years.length - 1]!);
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  const diff = (v: number | null) => {
    if (v == null || at.v == null) return null;
    const d = (at.v / v - 1) * 100;
    return Math.abs(d) < 0.5
      ? "is about the same"
      : `is ${Math.abs(d).toFixed(0)}% ${d > 0 ? "higher" : "lower"}`;
  };

  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(s.key)} aria-live="polite">
        <span {...stylex.props(s.when)}>{at.period}</span>
        <span {...stylex.props(s.item)}>
          <Swatch />
          {label}
          <b {...stylex.props(s.val)}>
            {usd(at.v!)}
            {at.top ? " or more" : ""}
          </b>
          {at.m != null ? (
            <span {...stylex.props(s.dim)}>± {usd(at.m)}</span>
          ) : null}
        </span>
        {refs.map((r) => {
          const v = r.at(at.year);
          return (
            <span key={r.key} {...stylex.props(s.item)}>
              <Swatch dash={DASH[r.key]} />
              {r.label}
              <b {...stylex.props(s.val, s.valRef)}>
                {v != null ? usd(v) : "–"}
              </b>
              {v != null && diff(v) ? (
                <span {...stylex.props(s.dim)}>
                  {label.charAt(0).toLowerCase() + label.slice(1)} {diff(v)}
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
      <div {...stylex.props(s.plot)}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          preserveAspectRatio="none"
          aria-hidden="true"
          {...stylex.props(s.svg)}
        >
          {ticks.map((v) => (
            <line
              key={v}
              x1="0"
              x2={W}
              y1={Y(v)}
              y2={Y(v)}
              vectorEffect="non-scaling-stroke"
              {...stylex.props(s.grid)}
            />
          ))}
          <path d={band} {...stylex.props(s.band)} />
          {refs.map((r) => (
            <path
              key={r.key}
              d={lineOf(r.at)}
              vectorEffect="non-scaling-stroke"
              strokeDasharray={DASH[r.key]}
              {...stylex.props(s.ref, r.key === "parent" && s.refParent)}
            />
          ))}
          <path
            d={lineOf(own)}
            vectorEffect="non-scaling-stroke"
            {...stylex.props(s.line)}
          />
          {cur != null ? (
            <line
              x1={X(at.year)}
              x2={X(at.year)}
              y1={PAD_T}
              y2={H - PAD_B}
              vectorEffect="non-scaling-stroke"
              {...stylex.props(s.cursor)}
            />
          ) : null}
        </svg>
        {ticks.map((v) => (
          <span
            key={v}
            {...stylex.props(s.yl)}
            style={{ top: `${Y(v) - 7}px` }}
          >
            {usd(v)}
          </span>
        ))}
        {have.map((p) => (
          <i
            key={p.year}
            {...stylex.props(s.dot, p === at && s.dotOn, p.top && s.dotTop)}
            style={{ left: `${(X(p.year) / W) * 100}%`, top: `${Y(p.v!)}px` }}
          />
        ))}
        {yearTicks.map((p) => (
          <span
            key={p.year}
            {...stylex.props(s.xl, p.year === at.year && s.xlOn)}
            style={{ left: `${(X(p.year) / W) * 100}%` }}
          >
            {p.period}
          </span>
        ))}
        <div
          {...stylex.props(s.hit)}
          tabIndex={0}
          role="slider"
          aria-label="Rent by five-year estimate"
          aria-valuemin={years[0]}
          aria-valuemax={years[years.length - 1]}
          aria-valuenow={at.year}
          aria-valuetext={`${at.period}: ${usd(at.v!)}${at.m != null ? ` plus or minus ${usd(at.m)}` : ""}`}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setCur(null)}
          onKeyDown={key}
          onBlur={() => setCur(null)}
        />
      </div>
    </figure>
  );
}

function Swatch({ dash }: { dash?: string }) {
  return (
    <svg width="18" height="8" aria-hidden="true" {...stylex.props(s.sw)}>
      <line
        x1="0"
        x2="18"
        y1="4"
        y2="4"
        strokeDasharray={dash}
        {...stylex.props(dash ? s.swRef : s.swOwn)}
      />
    </svg>
  );
}

const s = stylex.create({
  fig: { margin: 0 },
  key: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: "20px",
    rowGap: "4px",
    minHeight: "22px",
    marginBottom: "10px",
    fontSize: t.sm,
    color: color.fg2,
    fontVariantNumeric: "tabular-nums",
  },
  when: { color: color.fg, fontWeight: t.w500, minWidth: "56px" },
  item: {
    display: "inline-flex",
    alignItems: "baseline",
    gap: "6px",
    whiteSpace: "nowrap",
  },
  val: { color: color.fg, fontWeight: t.w500 },
  valRef: { color: color.fg2 },
  dim: { color: color.fg3 },
  sw: { alignSelf: "center", overflow: "visible" },
  swOwn: { stroke: color.fg, strokeWidth: 1.75 },
  swRef: { stroke: color.fg2, strokeWidth: 1.25 },
  plot: { position: "relative", height: `${H}px`, marginLeft: "52px" },
  svg: { display: "block", overflow: "visible" },
  grid: { stroke: color.rule, strokeWidth: 1 },
  band: { fill: color.rule2, opacity: 0.9 },
  line: {
    fill: "none",
    stroke: color.fg,
    strokeWidth: 1.75,
    strokeLinejoin: "round",
  },
  ref: {
    fill: "none",
    stroke: color.fg3,
    strokeWidth: 1.25,
    strokeLinejoin: "round",
  },
  refParent: { stroke: color.fg2 },
  cursor: { stroke: color.fg3, strokeWidth: 1 },
  yl: {
    position: "absolute",
    left: "-52px",
    width: "44px",
    textAlign: "right",
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  xl: {
    position: "absolute",
    bottom: 0,
    transform: "translateX(-50%)",
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  xlOn: { color: color.fg },
  dot: {
    position: "absolute",
    width: "5px",
    height: "5px",
    marginLeft: "-2.5px",
    marginTop: "-2.5px",
    borderRadius: "50%",
    backgroundColor: color.fg2,
    pointerEvents: "none",
  },
  dotOn: {
    width: "7px",
    height: "7px",
    marginLeft: "-3.5px",
    marginTop: "-3.5px",
    backgroundColor: color.fg,
  },
  dotTop: {
    backgroundColor: color.panel,
    boxShadow: `inset 0 0 0 1.5px ${color.fg2}`,
  },
  hit: {
    position: "absolute",
    inset: `0 0 ${PAD_B}px 0`,
    cursor: "crosshair",
    touchAction: "pan-y",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "4px",
  },
});
