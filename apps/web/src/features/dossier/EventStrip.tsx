// The event strip: one row per record type, one mark per month (or year), height by count on a
// square-root scale so a single record still shows. Before a source starts, the row is hatched, so
// "nothing" and "not collected" never look alike. A pointer or the arrow keys move a cursor; the
// readout above the rows names the period and every count in it. Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { data } from "@bludhaven/ui/tokens/data.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

export interface StripLane {
  key: string;
  label: string;
  group?: string;
  /** Period index -> count (months since 2000-01, or years). */
  cells: Map<number, number>;
  /** A brighter part of each count (HPD class C), drawn on top. */
  strong?: Map<number, number>;
  /** First period the source covers; earlier periods are hatched. null: not loaded at all. */
  from: number | null;
  /** Right-hand columns. */
  recent: number | null;
  total: number | null;
  /** Shown instead of the counts, dimmed (e.g. "not loaded yet"). */
  note?: string;
}

const ROW = 22;
const MARK_H = 16;

export function EventStrip({ lanes, start, end, label, recentLabel, totalLabel, ticks, fmt, unitWord, caption }: {
  lanes: StripLane[]; start: number; end: number; label: string;
  recentLabel: string; totalLabel: string;
  /** Axis ticks: [period, text]. */
  ticks: [number, string][];
  /** The readout's period name. */
  fmt: (p: number) => string;
  /** "month" or "year". */
  unitWord: string;
  caption: React.ReactNode;
}) {
  const n = end - start + 1;
  const hatch = useId().replace(/:/g, "");
  const [cur, setCur] = useState<number | null>(null);
  // Months pack tight; years get a thinner mark so a dozen of them still read as a series.
  const w = unitWord === "month" ? 0.72 : 0.4;
  const rows = useMemo(() => {
    let g: string | undefined;
    return lanes.map((l) => {
      const head = l.group && l.group !== g ? l.group : undefined;
      g = l.group;
      let max = 0;
      for (const [p, v] of l.cells) if (p >= start && p <= end && v > max) max = v;
      const bar = (map: Map<number, number> | undefined) => {
        if (!map || !max) return "";
        let d = "";
        for (const [p, v] of map) {
          if (p < start || p > end || v <= 0) continue;
          const h = Math.max(1.5, Math.sqrt(v / max) * MARK_H);
          d += `M${p - start + (1 - w) / 2} ${ROW - 3}h${w}v${-h}h${-w}z`;
        }
        return d;
      };
      return { l, head, max, d: bar(l.cells), ds: bar(l.strong) };
    });
  }, [lanes, start, end, w]);
  const atX = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = start + Math.floor(((e.clientX - r.left) / r.width) * n);
    setCur(Math.min(end, Math.max(start, p)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? (unitWord === "month" ? 12 : 5) : 1;
    if (e.key === "ArrowLeft") setCur((c) => Math.max(start, (c ?? end + 1) - step));
    else if (e.key === "ArrowRight") setCur((c) => Math.min(end, (c ?? start - 1) + step));
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  const readout = cur == null ? null : lanes.map((l) => ({ label: l.label, v: l.cells.get(cur) ?? 0, s: l.strong?.get(cur) ?? 0, covered: l.from != null && cur >= l.from })).filter((x) => x.v > 0);
  return (
    <figure {...stylex.props(s.fig)} aria-label={label}>
      <div {...stylex.props(s.readout)} aria-live="polite">
        {cur == null ? (
          <span {...stylex.props(s.hint)}>Point at the strip, or focus it and use the arrow keys, to read a {unitWord}.</span>
        ) : (
          <>
            <b {...stylex.props(s.when)}>{fmt(cur)}</b>
            {readout!.length ? readout!.map((x) => (
              <span key={x.label} {...stylex.props(s.ro)}>{x.label} <b {...stylex.props(s.rov)}>{count(x.v)}</b>{x.s ? <span {...stylex.props(s.dim)}> ({count(x.s)} class C)</span> : null}</span>
            )) : <span {...stylex.props(s.dim)}>No records this {unitWord}.</span>}
          </>
        )}
      </div>
      <div {...stylex.props(s.grid)}>
        <div {...stylex.props(s.colHead, s.names)} />
        <div {...stylex.props(s.colHead)} />
        <div {...stylex.props(s.num, s.colHead)}>{recentLabel}</div>
        <div {...stylex.props(s.num, s.colHead)}>{totalLabel}</div>
        {rows.map(({ l, head }, i) => (
          <Row key={l.key} head={head} first={i === 0}>
            <div {...stylex.props(s.name)} title={l.label}>{l.label}</div>
            <div {...stylex.props(s.track)}>
              <svg viewBox={`0 0 ${n} ${ROW}`} preserveAspectRatio="none" width="100%" height={ROW} aria-hidden="true" {...stylex.props(s.svg)}>
                <defs>
                  <pattern id={`${hatch}-${i}`} width="1.2" height="4" patternUnits="userSpaceOnUse" patternTransform="skewX(-20)">
                    <rect width="0.25" height="4" {...stylex.props(s.hatch)} />
                  </pattern>
                </defs>
                {l.from == null ? <rect x="0" y="3" width={n} height={ROW - 6} fill={`url(#${hatch}-${i})`} />
                  : l.from > start ? <rect x="0" y="3" width={Math.min(n, l.from - start)} height={ROW - 6} fill={`url(#${hatch}-${i})`} /> : null}
                <line x1="0" x2={n} y1={ROW - 2.5} y2={ROW - 2.5} vectorEffect="non-scaling-stroke" {...stylex.props(s.base)} />
                {rows[i]!.d ? <path d={rows[i]!.d} {...stylex.props(s.mark)} /> : null}
                {rows[i]!.ds ? <path d={rows[i]!.ds} {...stylex.props(s.strong)} /> : null}
              </svg>
            </div>
            {l.note ? <div {...stylex.props(s.num, s.dim, s.span2)}>{l.note}</div> : (
              <>
                <div {...stylex.props(s.num)}>{l.recent != null ? count(l.recent) : "–"}</div>
                <div {...stylex.props(s.num, s.dim)}>{l.total != null ? count(l.total) : "–"}</div>
              </>
            )}
          </Row>
        ))}
        <div />
        <div {...stylex.props(s.axis)}>
          {ticks.map(([p, txt]) => (
            <span key={p} {...stylex.props(s.tick)} style={{ left: `${((p - start) / n) * 100}%` }}>{txt}</span>
          ))}
        </div>
        <div />
        <div />
        {/* The cursor and the pointer surface sit over the tracks column only. */}
        <div {...stylex.props(s.hit)} tabIndex={0} role="slider" aria-label={`${label}: choose a ${unitWord}`}
          aria-valuemin={start} aria-valuemax={end} aria-valuenow={cur ?? end} aria-valuetext={cur == null ? "none" : fmt(cur)}
          onPointerMove={atX} onPointerDown={atX} onPointerLeave={() => setCur(null)} onKeyDown={onKey} onBlur={() => setCur(null)}>
          {cur != null ? <i {...stylex.props(s.cursor)} style={{ left: `${((cur - start + 0.5) / n) * 100}%` }} /> : null}
        </div>
      </div>
      <figcaption {...stylex.props(s.cap)}>{caption}</figcaption>
    </figure>
  );
}

function Row({ head, first, children }: { head?: string; first: boolean; children: React.ReactNode }) {
  return (
    <>
      {head ? <div {...stylex.props(s.group, !first && s.groupGap)}>{head}</div> : null}
      {children}
    </>
  );
}

const s = stylex.create({
  fig: { margin: 0 },
  readout: { minHeight: "38px", display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "16px", rowGap: "2px", paddingBottom: "10px",
    fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  hint: { color: color.fg3 },
  when: { color: color.fg, fontWeight: t.w500, minWidth: "88px" },
  ro: { whiteSpace: "nowrap" },
  rov: { color: color.fg, fontWeight: t.w500 },
  grid: { position: "relative", display: "grid", gridTemplateColumns: { default: `${layout.laneNames} minmax(0,1fr) 72px 72px`, [media.phone]: "112px minmax(0,1fr) 44px 0" },
    alignItems: "center", columnGap: "12px" },
  colHead: { fontSize: t.sm, color: color.fg3, paddingBottom: "4px" },
  names: {},
  group: { gridColumn: "1 / -1", fontSize: t.xs, color: color.fg3, letterSpacing: "0.06em", textTransform: "uppercase", paddingBottom: "2px", paddingTop: "2px" },
  groupGap: { paddingTop: "12px" },
  name: { fontSize: t.md, color: color.fg2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", height: "22px", lineHeight: "22px" },
  track: { height: "22px", minWidth: 0 },
  svg: { display: "block", overflow: "visible" },
  base: { stroke: color.rule, strokeWidth: 1 },
  mark: { fill: data.lane },
  strong: { fill: color.fg },
  hatch: { fill: data.noDataHatch },
  num: { textAlign: "right", fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  dim: { color: color.fg3 },
  span2: { gridColumn: "span 2", fontSize: t.sm },
  axis: { position: "relative", height: "22px", borderTop: `1px solid ${color.rule2}`, marginTop: "4px" },
  tick: { position: "absolute", top: "4px", transform: "translateX(-50%)", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
    "::before": { content: '""', position: "absolute", left: "50%", top: "-5px", width: "1px", height: "4px", backgroundColor: color.rule2 } },
  // Over the tracks column only: names + gap on the left, two number columns + gaps on the right.
  hit: { position: "absolute", top: "20px", bottom: "26px", left: { default: `calc(${layout.laneNames} + 12px)`, [media.phone]: "124px" },
    right: { default: "168px", [media.phone]: "68px" }, cursor: "crosshair", touchAction: "pan-y",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  cursor: { position: "absolute", top: 0, bottom: 0, width: "1px", backgroundColor: color.fg3, pointerEvents: "none" },
  cap: { marginTop: "10px", fontSize: t.sm, color: color.fg3, lineHeight: t.lh, maxWidth: "78ch" },
});
