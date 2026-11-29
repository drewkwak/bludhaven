// Compare, over time: each compared place's median rent as its own line (solid, dashed, dotted,
// dash-dot), each with its 90% margin as a faint band. Where bands overlap, the survey can't tell
// the places apart that year; where they separate, it can. The key reads every line at the cursor
// (the map's year until a pointer or the arrow keys move it). Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { CubeFlag, NO_VALUE, usd } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { loadCube, loadIds, useAsync } from "../../lib/data";
import { niceStep } from "../dossier/format";
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";

const W = 600,
  H = 150,
  PAD_T = 8,
  PAD_B = 20;
const DASH = ["", "5 3", "1.5 3", "7 2 1.5 2"] as const;
/** Tract series start with Census 2000, then a gap to 2005–09; the chart starts after the gap. */
const FIRST = 2009;

type Line = {
  id: string;
  v: (number | null)[];
  m: (number | null)[];
  top: boolean[];
};

export function CompareTrend({
  r,
  ids,
  names,
  nav,
}: {
  r: Resolved;
  ids: string[];
  names: string[];
  nav: Nav;
}) {
  const data = useAsync(async () => {
    const [all, cube] = await Promise.all([
      loadIds(r.info.entry.ids),
      loadCube(r.info.entry.series[r.basis]!),
    ]);
    const ys = cube.years.filter((y) => y.year >= FIRST);
    const lines: Line[] = ids.map((id) => {
      const i = all.indexOf(id);
      const at = (a: Uint16Array) =>
        i < 0 || a[i] === NO_VALUE ? null : a[i]!;
      return {
        id,
        v: ys.map((y) => at(y.value)),
        m: ys.map((y) => (at(y.value) == null ? null : at(y.moe))),
        top: ys.map((y) => i >= 0 && (y.flags[i]! & CubeFlag.topCoded) !== 0),
      };
    });
    return { years: ys.map((y) => y.year), lines };
  }, [ids.join(), r.basis, r.info.entry.ids]).data;
  const [cur, setCur] = useState<number | null>(null);
  if (!data) return <div {...stylex.props(s.sk)} />;
  const { years } = data;
  const lines = data.lines.map((l, k) => ({ ...l, name: names[k] ?? l.id }));
  // Years at least one place has a value, so the cursor never lands on an empty column.
  const have = years.filter((_, j) => lines.some((l) => l.v[j] != null));
  if (have.length < 2) return null;
  const y0 = have[0]!,
    y1 = have[have.length - 1]!;
  const span = years
    .map((y, j) => [y, j] as const)
    .filter(([y]) => y >= y0 && y <= y1);
  // The scale follows the estimates, with room for typical margins; a very wide band is cut off at
  // the plot's edge rather than squashing every line flat.
  const vals = lines.flatMap((l) =>
    span.flatMap(([, j]) => (l.v[j] == null ? [] : [l.v[j]!])),
  );
  const room = Math.max(1, (Math.max(...vals) - Math.min(...vals)) * 0.2);
  const lo = Math.max(0, Math.min(...vals) - room),
    hi = Math.max(...vals) + room;
  const step = niceStep((hi - lo) / 3);
  const v0 = Math.max(0, Math.floor(lo / step) * step),
    v1 = Math.ceil(hi / step) * step;
  const X = (y: number) => ((y - y0) / Math.max(1, y1 - y0)) * W;
  const Y = (v: number) =>
    PAD_T + (1 - (v - v0) / (v1 - v0 || 1)) * (H - PAD_T - PAD_B);
  const runs = (l: Line) => {
    const out: number[][] = [];
    let run: number[] = [];
    for (const [, j] of span) {
      if (l.v[j] == null) {
        if (run.length) out.push(run);
        run = [];
      } else run.push(j);
    }
    if (run.length) out.push(run);
    return out;
  };
  const linePath = (l: Line) =>
    runs(l)
      .map(
        (r) =>
          `M${r.map((j) => `${X(years[j]!).toFixed(1)},${Y(l.v[j]!).toFixed(1)}`).join("L")}`,
      )
      .join("");
  const bandPath = (l: Line) =>
    runs(l)
      .map((r) => {
        const up = r.map(
          (j) =>
            `${X(years[j]!).toFixed(1)},${Y(l.v[j]! + (l.m[j] ?? 0)).toFixed(1)}`,
        );
        const dn = [...r]
          .reverse()
          .map(
            (j) =>
              `${X(years[j]!).toFixed(1)},${Y(l.v[j]! - (l.m[j] ?? 0)).toFixed(1)}`,
          );
        return `M${[...up, ...dn].join("L")}Z`;
      })
      .join("");
  const ticks: number[] = [];
  for (let v = v0; v <= v1 + 1; v += step) ticks.push(v);
  const at = cur ?? (have.includes(r.year) ? r.year : y1);
  const j = years.indexOf(at);
  const per = (y: number) => r.info.entry.periods[y] ?? String(y);
  const xTicks = have.filter(
    (y) => y === y0 || y === y1 || (y % 5 === 0 && y - y0 >= 3 && y1 - y >= 3),
  );

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const yr = y0 + ((e.clientX - b.left) / b.width) * (y1 - y0);
    setCur(
      have.reduce((a, c) => (Math.abs(c - yr) < Math.abs(a - yr) ? c : a)),
    );
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = have.indexOf(at);
    if (e.key === "ArrowLeft") setCur(have[Math.max(0, i - 1)]!);
    else if (e.key === "ArrowRight")
      setCur(have[Math.min(have.length - 1, i + 1)]!);
    else if (e.key === "Home") setCur(y0);
    else if (e.key === "End") setCur(y1);
    else if (e.key === "Enter") nav({ year: at });
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };

  return (
    <figure {...stylex.props(s.fig)}>
      <figcaption {...stylex.props(s.title)}>Median rent over time</figcaption>
      <div {...stylex.props(s.key)} aria-live="polite">
        <span {...stylex.props(s.when)}>{per(at)}</span>
        {lines.map((l, k) => (
          <span key={l.id} {...stylex.props(s.item)}>
            <svg
              width="18"
              height="8"
              aria-hidden="true"
              {...stylex.props(s.sw)}
            >
              <line
                x1="0"
                x2="18"
                y1="4"
                y2="4"
                strokeDasharray={DASH[k]}
                {...stylex.props(s.swLine)}
              />
            </svg>
            <span {...stylex.props(s.name)}>{l.name}</span>
            <b {...stylex.props(s.val)}>
              {j >= 0 && l.v[j] != null
                ? `${usd(l.v[j]!)}${l.top[j] ? "+" : ""}`
                : "–"}
            </b>
          </span>
        ))}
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
          <clipPath id="cmp-clip">
            <rect x="0" y="0" width={W} height={H - PAD_B} />
          </clipPath>
          <g clipPath="url(#cmp-clip)">
            {lines.map((l) => (
              <path
                key={`b${l.id}`}
                d={bandPath(l)}
                {...stylex.props(s.band)}
              />
            ))}
          </g>
          {lines.map((l, k) => (
            <path
              key={l.id}
              d={linePath(l)}
              strokeDasharray={DASH[k]}
              vectorEffect="non-scaling-stroke"
              {...stylex.props(s.line, k > 0 && s.lineRest)}
            />
          ))}
          <line
            x1={X(at)}
            x2={X(at)}
            y1={PAD_T}
            y2={H - PAD_B}
            vectorEffect="non-scaling-stroke"
            {...stylex.props(s.cursor)}
          />
        </svg>
        {/* Dots: the cursor year, a year standing alone between gaps, and top-coded years (hollow). */}
        {lines.flatMap((l) =>
          span.flatMap(([y, i]) => {
            if (l.v[i] == null) return [];
            const alone = l.v[i - 1] == null && l.v[i + 1] == null;
            if (y !== at && !alone && !l.top[i]) return [];
            return [
              <i
                key={`${l.id}${y}`}
                {...stylex.props(
                  s.dot,
                  y === at && s.dotOn,
                  l.top[i] && s.dotTop,
                )}
                style={{ left: `${(X(y) / W) * 100}%`, top: `${Y(l.v[i]!)}px` }}
              />,
            ];
          }),
        )}
        {ticks.map((v) => (
          <span
            key={v}
            {...stylex.props(s.yl)}
            style={{ top: `${Y(v) - 7}px` }}
          >
            {usd(v)}
          </span>
        ))}
        {xTicks.map((y) => (
          <span
            key={y}
            {...stylex.props(s.xl, y === at && s.xlOn)}
            style={{ left: `${(X(y) / W) * 100}%` }}
          >
            {y}
          </span>
        ))}
        <div
          {...stylex.props(s.hit)}
          tabIndex={0}
          role="slider"
          aria-label="Year of the comparison"
          aria-valuemin={y0}
          aria-valuemax={y1}
          aria-valuenow={at}
          aria-valuetext={`${per(at)}: ${lines.map((l) => `${l.name} ${j >= 0 && l.v[j] != null ? usd(l.v[j]!) : "no estimate"}`).join(", ")}`}
          onPointerMove={move}
          onPointerDown={move}
          onClick={() => nav({ year: at })}
          onPointerLeave={() => setCur(null)}
          onKeyDown={key}
          onBlur={() => setCur(null)}
        />
      </div>
      <p {...stylex.props(s.note)}>
        Each band is a place's 90% margin of error. Where the bands overlap, the
        survey can't tell the places apart that year. A hollow dot and a + mark
        the survey's ceiling: the true median is higher. Click to move the map's
        year.
      </p>
    </figure>
  );
}

const s = stylex.create({
  fig: {
    margin: 0,
    paddingBlock: "10px",
    borderTop: `1px solid ${color.rule}`,
  },
  title: { fontSize: t.sm, color: color.fg3, marginBottom: "6px" },
  key: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: "14px",
    rowGap: "4px",
    marginBottom: "10px",
    fontSize: t.sm,
    color: color.fg2,
    fontVariantNumeric: "tabular-nums",
  },
  when: { color: color.fg, fontWeight: t.w500, flexBasis: "100%" },
  item: {
    display: "inline-flex",
    alignItems: "baseline",
    gap: "6px",
    minWidth: 0,
    maxWidth: "100%",
  },
  name: {
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: "120px",
  },
  val: { color: color.fg, fontWeight: t.w500 },
  sw: { alignSelf: "center", flexShrink: 0, overflow: "visible" },
  swLine: { stroke: color.fg, strokeWidth: 1.5 },
  plot: {
    position: "relative",
    height: `${H}px`,
    marginLeft: "44px",
    marginBottom: "4px",
  },
  svg: { display: "block", overflow: "visible" },
  grid: { stroke: color.rule, strokeWidth: 1 },
  band: { fill: color.fg, opacity: 0.08 },
  line: {
    fill: "none",
    stroke: color.fg,
    strokeWidth: 1.5,
    strokeLinejoin: "round",
  },
  lineRest: { stroke: color.fg2 },
  cursor: { stroke: color.fg3, strokeWidth: 1, strokeDasharray: "2 2" },
  yl: {
    position: "absolute",
    left: "-44px",
    width: "38px",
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
  },
  xlOn: { color: color.fg },
  hit: {
    position: "absolute",
    inset: `0 0 ${PAD_B}px 0`,
    cursor: "crosshair",
    touchAction: "pan-y",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "4px",
  },
  note: {
    margin: "8px 0 0",
    fontSize: t.sm,
    color: color.fg3,
    lineHeight: 1.45,
  },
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
  sk: { height: "220px", backgroundColor: color.raise, marginBlock: "10px" },
});
