// Hand-rolled SVG charts on d3-scale and d3-shape (A8). Neutral only: the map is the one place with
// hue. Line styles, not colors, tell series apart. Hover readouts are instant; nothing animates.
import * as stylex from "@stylexjs/stylex";
import { scaleLinear } from "d3-scale";
import { area as d3area, line as d3line } from "d3-shape";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

export interface Series {
  key: string;
  label: string;
  values: (number | null)[];
  style: "solid" | "dashed" | "dotted";
  strong?: boolean;
}

const DASH = { solid: undefined, dashed: "4 3", dotted: "1 3" } as const;

/** A line chart over years with an optional band, gap hatching and a hover crosshair. */
export function TrendChart({
  years, series, band, current, baseline, format, height = 150, gaps = [], onPick, summary,
}: {
  years: number[];
  series: Series[];
  band?: { lo: (number | null)[]; hi: (number | null)[]; label: string };
  current?: number;
  baseline?: number;
  format: (v: number) => string;
  height?: number;
  gaps?: [number, number][];
  onPick?: (year: number) => void;
  summary: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 4, r: 4, t: 8, b: 20 };
  const all = [...series.flatMap((s) => s.values), ...(band ? [...band.lo, ...band.hi] : [])].filter((v): v is number => v != null);
  const y = scaleLinear().domain([Math.min(...all) * 0.96, Math.max(...all) * 1.02]).range([height - pad.b, pad.t]).nice(4);
  const ticks = y.ticks(3);
  // Value labels sit in their own gutter on the right, so the lines end before them and never cross.
  const gutter = Math.max(...ticks.map((v) => format(v).length)) * 7 + 8;
  const x = scaleLinear().domain([Math.min(...years), Math.max(...years)]).range([pad.l, w - pad.r - gutter]);
  const pts = (vals: (number | null)[]) => years.map((yr, i) => [yr, vals[i] ?? null] as const);
  const path = (vals: (number | null)[]) =>
    d3line<readonly [number, number | null]>().defined((d) => d[1] != null).x((d) => x(d[0])).y((d) => y(d[1]!))(pts(vals)) ?? "";
  const bandPath = band
    ? d3area<number>().defined((i) => band.lo[i] != null && band.hi[i] != null).x((i) => x(years[i]!)).y0((i) => y(band.lo[i]!)).y1((i) => y(band.hi[i]!))(years.map((_, i) => i)) ?? ""
    : "";
  const hi = hover != null ? years.indexOf(hover) : -1;
  // First and last always; every fifth year between, unless it would crowd an end label.
  const y0 = years[0]!, y1 = years[years.length - 1]!;
  // A label is about 30px wide at the tick size, so keep 40px clear of either end's label.
  // A year label is about 30 px wide: a centered one needs half of that plus the whole end label
  // (anchored at the edge) and a gap before it, or "2025" and "2026" print as "20252026".
  const xticks = years.filter((yr) => yr === y0 || yr === y1 || (yr % 5 === 0 && x(yr) - x(y0) >= 56 && x(y1) - x(yr) >= 56));

  const pick = (clientX: number) => {
    const b = ref.current?.getBoundingClientRect();
    if (!b) return null;
    const yr = Math.round(x.invert(clientX - b.left));
    return years.reduce((a, c) => (Math.abs(c - yr) < Math.abs(a - yr) ? c : a));
  };

  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(s.legend)}>
        {series.map((se) => (
          <span key={se.key} {...stylex.props(s.key)}>
            <svg width="18" height="8" aria-hidden="true"><line x1="0" x2="18" y1="4" y2="4" strokeDasharray={DASH[se.style]} style={{ stroke: se.strong ? color.fg : color.fg3 }} strokeWidth={se.strong ? 1.5 : 1.25} /></svg>
            {se.label}
            {hi >= 0 && se.values[hi] != null ? <b {...stylex.props(s.kv)}>{format(se.values[hi]!)}</b> : null}
          </span>
        ))}
        {band ? <span {...stylex.props(s.key)}><i {...stylex.props(s.bandKey)} />{band.label}</span> : null}
      </div>
      <svg ref={(el) => {
        (ref as { current: SVGSVGElement | null }).current = el;
        if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
      }} width="100%" height={height} role="img" aria-label={summary} {...stylex.props(s.svg)}
        onPointerMove={(e) => setHover(pick(e.clientX))} onPointerLeave={() => setHover(null)}
        onClick={(e) => { const yr = pick(e.clientX); if (yr != null) onPick?.(yr); }}>
        <defs>
          <pattern id="bh-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="5" style={{ stroke: color.rule2 }} strokeWidth="1" />
          </pattern>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r - gutter + 4} y1={y(v)} y2={y(v)} style={{ stroke: color.rule }} />
          </g>
        ))}
        {gaps.map(([a, b]) => <rect key={a} x={x(a)} width={Math.max(0, x(b) - x(a))} y={pad.t} height={height - pad.t - pad.b} fill="url(#bh-hatch)" />)}
        {baseline != null && current != null ? <rect x={x(baseline)} width={Math.max(0, x(current) - x(baseline))} y={pad.t} height={height - pad.t - pad.b} style={{ fill: color.fg, opacity: 0.04 }} /> : null}
        {band ? <path d={bandPath} style={{ fill: color.fg, opacity: 0.09 }} /> : null}
        {series.map((se) => (
          <path key={se.key} d={path(se.values)} fill="none" strokeDasharray={DASH[se.style]} strokeLinejoin="round" strokeLinecap="round"
            style={{ stroke: se.strong ? color.fg : color.fg3 }} strokeWidth={se.strong ? 1.75 : 1.25} />
        ))}
        {ticks.map((v) => <text key={v} x={w - pad.r} y={y(v) + 4} textAnchor="end" {...stylex.props(s.tick)}>{format(v)}</text>)}
        {current != null ? <line x1={x(current)} x2={x(current)} y1={pad.t} y2={height - pad.b} style={{ stroke: color.fg2 }} strokeDasharray="2 2" /> : null}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={height - pad.b} style={{ stroke: color.fg }} strokeWidth="1" opacity="0.5" /> : null}
        {series.filter((se) => se.strong).map((se) => {
          const i = years.indexOf(hover ?? current ?? -1);
          const v = i >= 0 ? se.values[i] : null;
          return v != null ? <rect key={se.key} x={x(years[i]!) - 2.5} y={y(v) - 2.5} width="5" height="5" style={{ fill: color.fg }} /> : null;
        })}
        {xticks.map((yr) => (
          <text key={yr} x={x(yr)} y={height - 5} textAnchor={yr === years[0] ? "start" : yr === years[years.length - 1] ? "end" : "middle"} {...stylex.props(s.tick, yr === (hover ?? current) && s.tickOn)}>{yr}</text>
        ))}
      </svg>
      <figcaption {...stylex.props(s.sr)}>{summary}</figcaption>
    </figure>
  );
}

/**
 * A histogram of one place's tracts against the city's, both as shares so they compare. Drag across
 * it (or use the arrow keys after focusing it) to brush a range; the parent highlights those tracts.
 */
export function Histogram({
  values, cityValues, breaks, format, brush, onBrush, onHoverBin, summary, height = 72,
}: {
  values: number[];
  cityValues: number[];
  breaks: readonly number[];
  format: (v: number) => string;
  brush: [number, number] | null;
  onBrush: (b: [number, number] | null) => void;
  onHoverBin?: (b: [number, number] | null) => void;
  summary: string;
  height?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(320);
  const drag = useRef<number | null>(null);
  const [lo, hi] = useMemo(() => {
    const all = [...cityValues].sort((a, b) => a - b);
    return [all[Math.floor(all.length * 0.01)] ?? 0, all[Math.floor(all.length * 0.99)] ?? 1];
  }, [cityValues]);
  const bins = 24;
  const step = (hi - lo) / bins || 1;
  const count = (vs: number[]) => {
    const c: number[] = Array.from({ length: bins }, () => 0);
    for (const v of vs) c[Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / step)))]!++;
    return c.map((n) => n / Math.max(1, vs.length));
  };
  const mine = count(values);
  const city = count(cityValues);
  const top = Math.max(...mine, ...city, 0.0001);
  const x = scaleLinear().domain([lo, hi]).range([0, w]);
  const y = scaleLinear().domain([0, top]).range([height - 16, 2]);
  const at = (clientX: number) => {
    const b = ref.current?.getBoundingClientRect();
    return b ? x.invert(Math.max(0, Math.min(w, clientX - b.left))) : lo;
  };
  const bw = w / bins;
  return (
    <figure {...stylex.props(s.fig)}>
      <svg ref={(el) => {
        (ref as { current: SVGSVGElement | null }).current = el;
        if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
      }} width="100%" height={height} role="img" aria-label={summary} tabIndex={0} {...stylex.props(s.svg, s.brushable)}
        onPointerDown={(e) => {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
          drag.current = at(e.clientX);
          onBrush([drag.current, drag.current]);
        }}
        onPointerMove={(e) => {
          const v = at(e.clientX);
          if (drag.current != null) onBrush([Math.min(drag.current, v), Math.max(drag.current, v)]);
          else {
            const i = Math.floor((v - lo) / step);
            onHoverBin?.([lo + i * step, lo + (i + 1) * step]);
          }
        }}
        onPointerUp={() => {
          if (brush && Math.abs(brush[1] - brush[0]) < step / 4) onBrush([lo + Math.floor((brush[0] - lo) / step) * step, lo + (Math.floor((brush[0] - lo) / step) + 1) * step]);
          drag.current = null;
        }}
        onPointerLeave={() => onHoverBin?.(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onBrush(null);
        }}>
        {breaks.map((b) => (b > lo && b < hi ? <line key={b} x1={x(b)} x2={x(b)} y1={0} y2={height - 16} style={{ stroke: color.rule }} /> : null))}
        {city.map((v, i) => <rect key={`c${i}`} x={i * bw + 1} width={Math.max(0, bw - 2)} y={y(v)} height={height - 16 - y(v)} style={{ fill: "none", stroke: color.rule2 }} />)}
        {mine.map((v, i) => {
          const b0 = lo + i * step;
          const inBrush = brush ? b0 + step > brush[0] && b0 < brush[1] : true;
          return v > 0 ? <rect key={`m${i}`} x={i * bw + 1.5} width={Math.max(0, bw - 3)} y={y(v)} height={height - 16 - y(v)} style={{ fill: inBrush ? color.fg : color.fg3 }} /> : null;
        })}
        {brush ? <rect x={x(brush[0])} width={Math.max(1, x(brush[1]) - x(brush[0]))} y={0} height={height - 16} style={{ fill: color.ice, opacity: 0.12, stroke: color.ice }} strokeWidth="1" /> : null}
        <text x={0} y={height - 3} {...stylex.props(s.tick)}>{format(lo)}</text>
        <text x={w} y={height - 3} textAnchor="end" {...stylex.props(s.tick)}>{format(hi)}</text>
        {brush ? <text x={w / 2} y={height - 3} textAnchor="middle" {...stylex.props(s.tick, s.tickOn)}>{format(brush[0])} to {format(brush[1])}</text> : null}
      </svg>
      <figcaption {...stylex.props(s.sr)}>{summary}</figcaption>
    </figure>
  );
}

/** Every neighborhood as a tick on one axis, the focused one raised. */
export function RankStrip({ values, mine, format, onPick, height = 34 }: {
  values: { id: string; v: number; name: string }[]; mine?: string; format: (v: number) => string; onPick?: (id: string) => void; height?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(320);
  const [hover, setHover] = useState<{ id: string; v: number; name: string } | null>(null);
  const vs = values.map((d) => d.v);
  const x = scaleLinear().domain([Math.min(...vs), Math.max(...vs)]).range([4, w - 4]);
  const me = values.find((d) => d.id === mine);
  const show = hover ?? me;
  return (
    <div>
      <svg ref={(el) => {
        (ref as { current: SVGSVGElement | null }).current = el;
        if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
      }} width="100%" height={height} {...stylex.props(s.svg)} role="img" aria-label={`${values.length} neighborhoods`}
        onPointerMove={(e) => {
          const b = ref.current!.getBoundingClientRect();
          const v = x.invert(e.clientX - b.left);
          setHover(values.reduce((a, c) => (Math.abs(c.v - v) < Math.abs(a.v - v) ? c : a)));
        }}
        onPointerLeave={() => setHover(null)}
        onClick={() => hover && onPick?.(hover.id)}>
        <line x1="0" x2={w} y1={height - 10} y2={height - 10} style={{ stroke: color.rule2 }} />
        {values.map((d) => (
          <line key={d.id} x1={x(d.v)} x2={x(d.v)} y1={height - 16} y2={height - 4} style={{ stroke: d.id === mine ? color.fg : d.id === hover?.id ? color.fg2 : color.fg3 }}
            strokeWidth={d.id === mine ? 2 : 1} opacity={d.id === mine || d.id === hover?.id ? 1 : 0.45} />
        ))}
        {me ? <rect x={x(me.v) - 3} y={height - 24} width="6" height="6" style={{ fill: color.fg }} /> : null}
      </svg>
      <div {...stylex.props(s.stripLabel)}>{show ? <><span>{show.name}</span><b {...stylex.props(s.kv)}>{format(show.v)}</b></> : <span>&nbsp;</span>}</div>
    </div>
  );
}

/** A two- or three-way text toggle (plain controls: text and a 1 px underline). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} {...stylex.props(s.seg)}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} {...stylex.props(s.segBtn, v === value && s.segOn)}>{l}</button>
      ))}
    </div>
  );
}

const s = stylex.create({
  fig: { margin: 0 },
  svg: { display: "block", overflow: "visible", touchAction: "none", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  brushable: { cursor: "col-resize" },
  legend: { display: "flex", flexWrap: "wrap", columnGap: "14px", rowGap: "2px", fontSize: t.sm, color: color.fg3, marginBottom: "6px", minHeight: "18px" },
  key: { display: "inline-flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" },
  kv: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums", marginLeft: "4px" },
  bandKey: { width: "14px", height: "8px", display: "block", backgroundColor: color.fg, opacity: 0.12 },
  tick: { fontSize: t.xs, fill: color.fg3, fontVariantNumeric: "tabular-nums" },
  tickOn: { fill: color.fg },
  sr: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
  stripLabel: { display: "flex", justifyContent: "space-between", fontSize: t.sm, color: color.fg2, marginTop: "2px" },
  seg: { display: "flex", gap: 0, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2 },
  segBtn: {
    borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, paddingInline: "8px", paddingBlock: 0, minHeight: "22px", fontSize: t.sm, color: { default: color.fg2, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, transform: { default: null, ":active:not(:focus-visible)": "scale(0.97)" },
  },
  segOn: { color: { default: color.fg, ":hover": color.fg }, backgroundColor: { default: color.rule2, ":hover": color.rule2 } },
});
