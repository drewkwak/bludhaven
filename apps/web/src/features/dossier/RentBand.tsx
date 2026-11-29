// Rent over time for one place: the median as a line, the 90% margin of error as a band around it.
// ACS 5-year spans overlap, so the caption says neighboring points share years. Gaps (no estimate,
// or 2001 to 2008 when tracts have none) break both the line and the band.
import * as stylex from "@stylexjs/stylex";
import { usd } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { RentSeries } from "./types";

const W = 600, H = 150, PAD_T = 10, PAD_B = 22, PAD_R = 4;

export function RentBand({ rent }: { rent: RentSeries }) {
  const pts = rent.points.filter((p) => p.year >= 2009);
  const have = pts.filter((p) => p.v != null);
  if (have.length < 2) return null;
  const lo = Math.min(...have.map((p) => p.v! - (p.m ?? 0)));
  const hi = Math.max(...have.map((p) => p.v! + (p.m ?? 0)));
  const step = niceStep((hi - lo) / 3);
  const y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
  const yr0 = pts[0]!.year, yr1 = pts[pts.length - 1]!.year;
  const X = (y: number) => ((y - yr0) / Math.max(1, yr1 - yr0)) * (W - PAD_R);
  const Y = (v: number) => PAD_T + (1 - (v - y0) / (y1 - y0 || 1)) * (H - PAD_T - PAD_B);
  // Runs of consecutive years with a value.
  const runs: (typeof have)[] = [];
  let run: typeof have = [];
  for (const p of pts) {
    if (p.v == null) { if (run.length) runs.push(run); run = []; continue; }
    if (run.length && p.year - run[run.length - 1]!.year > 1) { runs.push(run); run = []; }
    run.push(p);
  }
  if (run.length) runs.push(run);
  const band = runs.map((r) => {
    const up = r.map((p) => `${X(p.year).toFixed(1)},${Y(p.v! + (p.m ?? 0)).toFixed(1)}`);
    const dn = [...r].reverse().map((p) => `${X(p.year).toFixed(1)},${Y(p.v! - (p.m ?? 0)).toFixed(1)}`);
    return `M${[...up, ...dn].join("L")}Z`;
  }).join("");
  const line = runs.map((r) => `M${r.map((p) => `${X(p.year).toFixed(1)},${Y(p.v!).toFixed(1)}`).join("L")}`).join("");
  const last = have[have.length - 1]!;
  const ticks: number[] = [];
  for (let v = y0; v <= y1 + 1; v += step) ticks.push(v);
  // First and last always; every fifth year between, unless it would crowd an end label.
  const yearTicks = pts.filter((p) => p.year === yr0 || p.year === yr1 || (p.year % 5 === 0 && p.year - yr0 >= 3 && yr1 - p.year >= 3));
  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(s.plot)}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" aria-hidden="true" {...stylex.props(s.svg)}>
          {ticks.map((v) => <line key={v} x1="0" x2={W} y1={Y(v)} y2={Y(v)} vectorEffect="non-scaling-stroke" {...stylex.props(s.grid)} />)}
          <path d={band} {...stylex.props(s.band)} />
          <path d={line} vectorEffect="non-scaling-stroke" {...stylex.props(s.line)} />
        </svg>
        {ticks.map((v) => <span key={v} {...stylex.props(s.yl)} style={{ top: `${Y(v) - 7}px` }}>{usd(v)}</span>)}
        {have.map((p) => (
          <i key={p.year} title={`${p.period}: ${usd(p.v!, p.m)}${p.m != null ? ` ± ${usd(p.m)}` : ""}${p.top ? " or more (top-coded)" : ""}`}
            {...stylex.props(s.dot, p === last && s.dotLast, p.top && s.dotTop)} style={{ left: `${(X(p.year) / W) * 100}%`, top: `${Y(p.v!)}px` }} />
        ))}
        {yearTicks.map((p) => <span key={p.year} {...stylex.props(s.xl)} style={{ left: `${(X(p.year) / W) * 100}%` }}>{p.period}</span>)}
      </div>
    </figure>
  );
}

function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, x)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= x) return m * p;
  return 10 * p;
}

const s = stylex.create({
  fig: { margin: 0 },
  plot: { position: "relative", height: `${H}px`, marginLeft: "52px" },
  svg: { display: "block", overflow: "visible" },
  grid: { stroke: color.rule, strokeWidth: 1 },
  band: { fill: color.rule2, opacity: 0.9 },
  line: { fill: "none", stroke: color.fg2, strokeWidth: 1.5, strokeLinejoin: "round" },
  yl: { position: "absolute", left: "-52px", width: "44px", textAlign: "right", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  xl: { position: "absolute", bottom: 0, transform: "translateX(-50%)", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  dot: { position: "absolute", width: "5px", height: "5px", marginLeft: "-2.5px", marginTop: "-2.5px", borderRadius: "50%", backgroundColor: color.fg2 },
  dotLast: { width: "7px", height: "7px", marginLeft: "-3.5px", marginTop: "-3.5px", backgroundColor: color.fg },
  dotTop: { backgroundColor: color.panel, boxShadow: `inset 0 0 0 1.5px ${color.fg2}` },
});
