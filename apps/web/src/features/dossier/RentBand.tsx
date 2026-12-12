import * as stylex from "@stylexjs/stylex";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { usd } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { RentSeries } from "./types";
import { niceStep } from "./format";
import { m } from "../../paraglide/messages.js";

const RB_W = 600, RB_H = 160, RB_PAD_T = 10, RB_PAD_B = 22, RB_PAD_R = 4;
const DASH = { parent: "5 3", typical: "1.5 3" } as const;

export function RentBand({ rent, label = m.bld_this_place(), typical }: { rent: RentSeries; label?: string; typical?: string }) {
  const pts = rent.points.filter((p) => p.year >= 2009), have = pts.filter((p) => p.v != null);
  const [cur, setCur] = useState<number | null>(null);
  if (have.length < 2) return null;
  const idx = new Map(rent.points.map((p, i) => [p.year, i]));
  const refs = (rent.compare ?? []).map((c) => ({ ...c, label: c.key === "typical" && typical ? typical : c.label, at: (y: number) => c.values[idx.get(y) ?? -1] ?? null }));
  const refVals = refs.flatMap((r) => pts.map((p) => r.at(p.year))).filter((v): v is number => v != null);
  const low = (p: { v: number | null; m?: number | null }) => Math.max(0, p.v! - (p.m ?? 0));
  const lo = Math.min(...have.map(low), ...refVals), hi = Math.max(...have.map((p) => p.v! + (p.m ?? 0)), ...refVals);
  const step = niceStep((hi - lo) / 3), y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
  const yr0 = pts[0]!.year, yr1 = pts.at(-1)!.year;
  const X = (y: number) => ((y - yr0) / Math.max(1, yr1 - yr0)) * (RB_W - RB_PAD_R);
  const Y = (v: number) => RB_PAD_T + (1 - (v - y0) / (y1 - y0 || 1)) * (RB_H - RB_PAD_T - RB_PAD_B);
  const runsOf = (get: (y: number) => number | null) => {
    const out: number[][] = [];
    let run: number[] = [];
    for (const p of pts) {
      if (get(p.year) == null) { if (run.length) out.push(run); run = []; continue; }
      if (run.length && p.year - run.at(-1)! > 1) { out.push(run); run = []; }
      run.push(p.year);
    }
    if (run.length) out.push(run);
    return out;
  };
  const byYear = new Map(pts.map((p) => [p.year, p])), own = (y: number) => byYear.get(y)?.v ?? null;
  const band = runsOf(own).map((r) => {
    const up = r.map((y) => { const p = byYear.get(y)!; return `${X(y).toFixed(1)},${Y(p.v! + (p.m ?? 0)).toFixed(1)}`; });
    const dn = [...r].reverse().map((y) => { const p = byYear.get(y)!; return `${X(y).toFixed(1)},${Y(low(p)).toFixed(1)}`; });
    return `M${[...up, ...dn].join("L")}Z`;
  }).join("");
  const lineOf = (get: (y: number) => number | null) =>
    runsOf(get).map((r) => `M${r.map((y) => `${X(y).toFixed(1)},${Y(get(y)!).toFixed(1)}`).join("L")}`).join("");
  const last = have.at(-1)!, ticks: number[] = [];
  for (let v = y0; v <= y1 + 1; v += step) ticks.push(v);
  const yearTicks = pts.filter((p) => p.year === yr0 || p.year === yr1 || (p.year % 5 === 0 && p.year - yr0 >= 5 && yr1 - p.year >= 5));
  const at = cur != null ? byYear.get(cur) ?? last : last, years = have.map((p) => p.year);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const yr = yr0 + ((e.clientX - b.left) / b.width) * (yr1 - yr0);
    setCur(years.reduce((a, c) => (Math.abs(c - yr) < Math.abs(a - yr) ? c : a)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = years.indexOf(at.year);
    if (e.key === "ArrowLeft") setCur(years[Math.max(0, i - 1)]!);
    else if (e.key === "ArrowRight") setCur(years[Math.min(years.length - 1, i + 1)]!);
    else if (e.key === "Home") setCur(years[0]!);
    else if (e.key === "End") setCur(years.at(-1)!);
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  const lower = label.charAt(0).toLowerCase() + label.slice(1);
  const diff = (v: number | null) => {
    if (v == null || at.v == null) return null;
    const d = (at.v / v - 1) * 100, p = Math.abs(d).toFixed(0);
    return Math.abs(d) < 0.5 ? m.bld_band_same({ place: lower }) : d > 0 ? m.bld_band_higher({ place: lower, p }) : m.bld_band_lower({ place: lower, p });
  };
  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(s.rbKey)} aria-live="polite">
        <span {...stylex.props(s.when)}>{at.period}</span>
        <span {...stylex.props(s.rbItem)}>
          <svg width="18" height="8" aria-hidden="true" {...stylex.props(s.sw)}><line x1="0" x2="18" y1="4" y2="4" {...stylex.props(s.swOwn)} /></svg>
          {label}<b {...stylex.props(s.val)}>{at.top ? m.bld_or_more({ v: usd(at.v!) }) : usd(at.v!)}</b>
          {at.m != null ? <span {...stylex.props(s.dim)}>± {usd(at.m)}</span> : null}
        </span>
        {refs.map((r) => {
          const v = r.at(at.year);
          return (
            <span key={r.key} {...stylex.props(s.rbItem)}>
              <svg width="18" height="8" aria-hidden="true" {...stylex.props(s.sw)}><line x1="0" x2="18" y1="4" y2="4" strokeDasharray={DASH[r.key]} {...stylex.props(s.swRef)} /></svg>
              {r.label}<b {...stylex.props(s.val, s.valRef)}>{v != null ? usd(v) : "–"}</b>
              {v != null && diff(v) ? <span {...stylex.props(s.dim)}>{diff(v)}</span> : null}
            </span>
          );
        })}
      </div>
      <div {...stylex.props(s.rbPlot)}>
        <svg viewBox={`0 0 ${RB_W} ${RB_H}`} width="100%" height={RB_H} preserveAspectRatio="none" aria-hidden="true" {...stylex.props(s.svg)}>
          {ticks.map((v) => <line key={v} x1="0" x2={RB_W} y1={Y(v)} y2={Y(v)} vectorEffect="non-scaling-stroke" {...stylex.props(s.rbGrid)} />)}
          <path d={band} {...stylex.props(s.rbBand)} />
          {refs.map((r) => <path key={r.key} d={lineOf(r.at)} vectorEffect="non-scaling-stroke" strokeDasharray={DASH[r.key]} {...stylex.props(s.rbRef, r.key === "parent" && s.rbRefP)} />)}
          <path d={lineOf(own)} vectorEffect="non-scaling-stroke" {...stylex.props(s.rbLine)} />
          {cur != null ? <line x1={X(at.year)} x2={X(at.year)} y1={RB_PAD_T} y2={RB_H - RB_PAD_B} vectorEffect="non-scaling-stroke" {...stylex.props(s.rbCursor)} /> : null}
        </svg>
        {ticks.map((v) => <span key={v} {...stylex.props(s.yl)} style={{ top: `${Y(v) - 7}px` }}>{usd(v)}</span>)}
        {have.map((p) => <i key={p.year} {...stylex.props(s.rbDot, p === at && s.rbDotOn, p.top && s.rbDotTop)} style={{ left: `${(X(p.year) / RB_W) * 100}%`, top: `${Y(p.v!)}px` }} />)}
        {yearTicks.map((p) => <span key={p.year} {...stylex.props(s.xl, p.year === yr0 && s.xlFirst, p.year === yr1 && s.xlLast, p.year === at.year && s.xlOn)} style={{ left: `${(X(p.year) / RB_W) * 100}%` }}>{p.period}</span>)}
        <div {...stylex.props(s.rbHit)} tabIndex={0} role="slider" aria-label={m.bld_band_slider()}
          aria-valuemin={years[0]} aria-valuemax={years.at(-1)} aria-valuenow={at.year}
          aria-valuetext={at.m != null ? m.bld_band_value_moe({ period: at.period, v: usd(at.v!), moe: usd(at.m) }) : m.bld_band_value({ period: at.period, v: usd(at.v!) })}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setCur(null)} onKeyDown={onKey} onBlur={() => setCur(null)} />
      </div>
    </figure>
  );
}

const s = stylex.create({
  fig: { margin: 0 },
  rbKey: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "20px", rowGap: "4px", minHeight: "22px", marginBottom: "10px", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  when: { color: color.fg, fontWeight: t.w500, minWidth: "56px" },
  rbItem: { display: "inline-flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "6px", rowGap: "2px", minWidth: 0 },
  val: { color: color.fg, fontWeight: t.w500, whiteSpace: "nowrap" },
  valRef: { color: color.fg2 },
  dim: { color: color.fg3, whiteSpace: "nowrap" },
  sw: { alignSelf: "center", overflow: "visible" },
  swOwn: { stroke: color.fg, strokeWidth: 1.75 },
  swRef: { stroke: color.fg2, strokeWidth: 1.25 },
  rbPlot: { position: "relative", height: `${RB_H}px`, marginLeft: "52px" },
  svg: { display: "block", overflow: "visible" },
  rbGrid: { stroke: color.rule, strokeWidth: 1 },
  rbBand: { fill: color.rule2, opacity: 0.9 },
  rbLine: { fill: "none", stroke: color.fg, strokeWidth: 1.75, strokeLinejoin: "round" },
  rbRef: { fill: "none", stroke: color.fg3, strokeWidth: 1.25, strokeLinejoin: "round" },
  rbRefP: { stroke: color.fg2 },
  rbCursor: { stroke: color.fg3, strokeWidth: 1 },
  yl: { position: "absolute", left: "-52px", width: "44px", textAlign: "right", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  xl: { position: "absolute", bottom: 0, transform: "translateX(-50%)", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  xlFirst: { transform: "none" },
  xlLast: { transform: "translateX(-100%)" },
  xlOn: { color: color.fg },
  rbDot: { position: "absolute", width: "5px", height: "5px", marginLeft: "-2.5px", marginTop: "-2.5px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.fg2, pointerEvents: "none" },
  rbDotOn: { width: "7px", height: "7px", marginLeft: "-3.5px", marginTop: "-3.5px", backgroundColor: color.fg },
  rbDotTop: { backgroundColor: color.panel, boxShadow: `inset 0 0 0 1.5px ${color.fg2}` },
  rbHit: { position: "absolute", inset: `0 0 ${RB_PAD_B}px 0`, cursor: "crosshair", touchAction: "pan-y", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
});
