// The event strip: one row per record type, one mark per month (or year), height by count on a
// square-root scale so a single record still shows. Before a source starts, the row is hatched, so
// "nothing" and "not collected" never look alike. A pointer or the arrow keys move a cursor; the
// readout above the rows names the period and every count in it, in a box sized to its busiest period
// so the rows never move. Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { count } from "@bludhaven/schema/format";
import { ratioText } from "./format";
import { labelSides } from "./markLabels";
import { thinTicks } from "./thinTicks";
import { busiestPeriods, readoutItems } from "./stripReadout";
import { Caption } from "./stage/Caption";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { data } from "@bludhaven/ui/tokens/data.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { mark311 } from "../../lib/pill311";
import { scrub as scrubOf } from "../../lib/scrub";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface StripLane {
  key: string;
  label: string;
  /** A fuller name for the tooltip, e.g. the agency's own name for the record type. */
  title?: string;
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
  /** The typical place's count per period, drawn as a thin step line on the same scale. */
  ref?: Map<number, number>;
  /** Shown instead of the counts, dimmed (e.g. "not loaded yet"). */
  note?: string;
}

const ROW = 22;
const MARK_H = 16;

export function EventStrip({ lanes, start, end, label, recentLabel, totalLabel, ticks, fmt, unitWord, caption, ratio = false, marks, focus, laneHref }: {
  lanes: StripLane[]; start: number; end: number; label: string;
  /** The lane someone came here for (a clicked count elsewhere): lit, the others dimmed. */
  focus?: string | undefined;
  /** Each lane's name and count open its records (the building page: #lane-<key>). */
  laneHref?: ((key: string) => string) | undefined;
  /** Moments drawn across every row, labeled at the top (a sale, a change of owner). */
  marks?: { at: number; label: string }[];
  recentLabel: string; totalLabel: string;
  /** Add a column comparing recent with total on a log scale ("2.3×"), when total is a typical place. */
  ratio?: boolean;
  /** Axis ticks: [period, text]. */
  ticks: [number, string][];
  /** The readout's period name. */
  fmt: (p: number) => string;
  /** "month" or "year". */
  unitWord: string;
  caption: React.ReactNode;
}) {
  const n = end - start + 1;
  const shown = (marks ?? []).filter((m) => m.at >= start && m.at <= end).map((m) => ({ ...m, f: (m.at - start + 0.5) / n }));
  const sides = labelSides(shown.map((m) => m.f));
  // The axis keeps only as many year labels as fit its width, so they never run into each other.
  const axisRef = useRef<HTMLDivElement>(null);
  const [axisW, setAxisW] = useState(0);
  useEffect(() => {
    const el = axisRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAxisW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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
      if (l.ref) for (const [p, v] of l.ref) if (p >= start && p <= end && v > max) max = v;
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
      // The typical place as a step line: one flat segment per period, joined.
      let dr = "";
      if (l.ref && max) {
        let open = false;
        for (let p = start; p <= end; p++) {
          const v = l.ref.get(p);
          if (v == null || (l.from != null && p < l.from)) { open = false; continue; }
          const y = ROW - 3 - Math.max(0, Math.sqrt(v / max) * MARK_H);
          dr += `${open ? "L" : "M"}${p - start} ${y.toFixed(2)}H${p - start + 1}`;
          open = true;
        }
      }
      return { l, head, max, d: bar(l.cells), ds: bar(l.strong), dr };
    });
  }, [lanes, start, end, w]);
  const atX = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = start + Math.floor(((e.clientX - r.left) / r.width) * n);
    setCur(Math.min(end, Math.max(start, p)));
  };
  const scrub = scrubOf(atX, () => setCur(null));
  // The phone's card sits at the foot of the screen; once the strip is scrolled away it would cover
  // whatever the reader moved on to, so it closes.
  const figRef = useRef<HTMLElement>(null);
  const on = cur != null;
  useEffect(() => {
    const f = figRef.current;
    if (!on || !f || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([en]) => { if (en && !en.isIntersecting) setCur(null); });
    io.observe(f);
    return () => io.disconnect();
  }, [on]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? (unitWord === "month" ? 12 : 5) : 1;
    if (e.key === "ArrowLeft") setCur((c) => Math.max(start, (c ?? end + 1) - step));
    else if (e.key === "ArrowRight") setCur((c) => Math.min(end, (c ?? start - 1) + step));
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  const itemsAt = (c: number) => readoutItems(lanes, c);
  // The readout's height must not follow the cursor, or every row below it jumps when a busy
  // period wraps onto another line. The busiest periods are rendered invisibly in the same grid
  // cell, so the box is always as tall as its tallest state at the current width.
  const sizers = useMemo(() => busiestPeriods(lanes, start, end, fmt), [lanes, start, end, fmt]);
  const body = (c: number | null) => {
    if (c == null) return <span {...stylex.props(s.hint)}>{unitWord === "month" ? m.bld_strip_point_month() : m.bld_strip_point_year()}</span>;
    const items = itemsAt(c);
    return (
      <>
        <b {...stylex.props(s.when)}>{fmt(c)}</b>
        {items.length ? items.map((x) => (
          <span key={x.label} {...stylex.props(s.ro)}>{x.label} <b {...stylex.props(s.rov)}>{count(x.v)}</b>{x.s ? <span {...stylex.props(s.dim)}> {m.bld_strip_hazard({ n: count(x.s) })}</span> : null}{x.r != null ? <span {...stylex.props(s.dim)}> / {count(Math.round(x.r))}</span> : null}</span>
        )) : <span {...stylex.props(s.dim)}>{unitWord === "month" ? m.bld_strip_none_month() : m.bld_strip_none_year()}</span>}
      </>
    );
  };
  return (
    <figure ref={figRef} {...stylex.props(s.fig)} aria-label={label}>
      <div {...stylex.props(s.readoutBox)}>
        {sizers.map((c) => <div key={c} aria-hidden="true" {...stylex.props(s.readout, s.sizer)}>{body(c)}</div>)}
        <div {...stylex.props(s.readout, cur != null && s.readoutOn)} aria-live="polite">{body(cur)}</div>
      </div>
      <div {...stylex.props(s.grid, ratio && s.gridRatio)}>
        <div {...stylex.props(s.colHead, s.names)} />
        <div {...stylex.props(s.colHead)} />
        <div {...stylex.props(s.num, s.colHead)}>{recentLabel}</div>
        <div {...stylex.props(s.num, s.colHead, s.totalCol)}>{totalLabel}</div>
        {ratio ? <div {...stylex.props(s.num, s.colHead, s.ratioCol)}>{m.bld_strip_vs_typical()}</div> : null}
        {rows.map(({ l, head }, i) => (
          <Row key={l.key} head={head} first={i === 0}>
            <div {...stylex.props(s.name, focus === l.key && s.nameOn, !!focus && focus !== l.key && s.faded)} title={l.title ?? l.label}>{focus === l.key ? <i aria-hidden="true" {...stylex.props(s.flag)} /> : null}{laneHref && !l.note ? <a href={localHref(laneHref(l.key))} {...stylex.props(s.laneLink, s.laneName)} aria-label={focus === l.key ? m.bld_strip_lane_all({ label: l.label }) : m.bld_strip_lane_show({ label: l.label })}>{mark311(l.label)}</a> : mark311(l.label)}</div>
            <div {...stylex.props(s.track, !!focus && focus !== l.key && s.faded)}>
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
                {rows[i]!.dr ? <path d={rows[i]!.dr} vectorEffect="non-scaling-stroke" {...stylex.props(s.refLine)} /> : null}
              </svg>
            </div>
            {l.note ? <div {...stylex.props(s.num, s.dim, ratio ? s.span3 : s.span2)}>{l.note}</div> : (
              <>
                <div {...stylex.props(s.num, !!focus && focus !== l.key && s.faded, focus === l.key && s.numOn)}>{laneHref && l.recent ? <a href={localHref(laneHref(l.key))} tabIndex={-1} {...stylex.props(s.laneA)}>{count(l.recent)}</a> : l.recent != null ? count(l.recent) : "–"}</div>
                <div {...stylex.props(s.num, s.dim, s.totalCol)}>{l.total != null ? count(l.total) : "–"}</div>
                {ratio ? <Ratio v={l.recent} typical={l.total} /> : null}
              </>
            )}
          </Row>
        ))}
        <div />
        <div ref={axisRef} {...stylex.props(s.axis)}>
          {thinTicks(ticks, n, axisW).map(([p, txt]) => (
            <span key={p} {...stylex.props(s.tick)} style={{ left: `${((p - start) / n) * 100}%` }}>{txt}</span>
          ))}
        </div>
        <div />
        <div />
        {ratio ? (
          <div {...stylex.props(s.ratioAxis, s.ratioCol)} aria-hidden="true">
            <svg width="76" height="14" {...stylex.props(s.ratioSvg)}>
              {([[38, "1×"]] as const).map(([x, l]) => <text key={x} x={x} y="11" textAnchor="middle" {...stylex.props(s.ratioTick)}>{l}</text>)}
            </svg>
          </div>
        ) : null}
        {/* The cursor and the pointer surface sit over the tracks column only. */}
        <div {...stylex.props(s.hit, ratio && s.hitRatio)} tabIndex={0} role="slider" aria-label={unitWord === "month" ? m.bld_strip_choose_month({ label }) : m.bld_strip_choose_year({ label })}
          aria-valuemin={start} aria-valuemax={end} aria-valuenow={cur ?? end} aria-valuetext={cur == null ? m.bld_strip_none() : fmt(cur)}
          {...scrub} onKeyDown={onKey} onBlur={() => setCur(null)}>
          {shown.map((m, i) => (
            <i key={m.at} {...stylex.props(s.mk)} style={{ left: `${m.f * 100}%` }} title={m.label}>
              {sides[i] ? <span {...stylex.props(s.mkL, sides[i] === "left" && s.mkLeft)}>{m.label}</span> : null}
            </i>
          ))}
          {cur != null ? <i {...stylex.props(s.cursor)} style={{ left: `${((cur - start + 0.5) / n) * 100}%` }} /> : null}
        </div>
      </div>
      <figcaption {...stylex.props(s.cap)}><Caption>{caption}</Caption></figcaption>
    </figure>
  );
}

/**
 * The recent count against the typical place, on a log scale centered on 1× and clipped at ¼× and 4×,
 * so twice as many and half as many sit the same distance from the center. Twice or more, or half
 * or less, is drawn bright; everything nearer typical stays gray.
 */
function Ratio({ v, typical }: { v: number | null; typical: number | null }) {
  const txt = ratioText(v, typical);
  if (!txt) return <div {...stylex.props(s.num, s.dim, s.ratioCol)}>–</div>;
  const r = v! / typical!;
  const L = Math.max(-2, Math.min(2, Math.log2(Math.max(r, 1 / 64))));
  // Bright from the number as printed, so "0.5×" is never gray beside another "0.5×".
  const shown = Number.parseFloat(txt);
  const strong = Number.isFinite(shown) ? shown >= 2 || shown <= 0.5 : txt === "none";
  const C = 38, U = 17; // center, units per doubling
  const x = C + L * U;
  return (
    <div {...stylex.props(s.ratio, s.ratioCol)} title={txt === "same" ? m.bld_ratio_same_title() : txt === "none" ? m.bld_ratio_none_title() : m.bld_ratio_title({ x: txt })}>
      <svg width="76" height="12" viewBox="0 0 76 12" aria-hidden="true" {...stylex.props(s.ratioSvg)}>
        <line x1={C - 2 * U} x2={C + 2 * U} y1="6" y2="6" {...stylex.props(s.ratioBase)} />
        <line x1={C} x2={C} y1="1" y2="11" {...stylex.props(s.ratioMid)} />
        <rect x={Math.min(C, x)} width={Math.max(1, Math.abs(x - C))} y="3.5" height="5" {...stylex.props(strong ? s.ratioStrong : s.ratioBar)} />
        {Math.abs(Math.log2(Math.max(r, 1 / 64))) > 2 ? <path d={r > 1 ? "M73 3L76 6L73 9Z" : "M3 3L0 6L3 9Z"} {...stylex.props(s.ratioStrong)} /> : null}
      </svg>
      <span {...stylex.props(s.ratioTxt, strong && s.ratioTxtOn)}>{txt === "same" ? m.bld_ratio_same() : txt === "none" ? m.bld_ratio_none() : txt}</span>
    </div>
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

/** The names column on a phone: room for a record type's name on two lines at most. */
const PHONE_NAMES = "132px";

const s = stylex.create({
  fig: { margin: 0 },
  // One grid cell holds the live readout and its invisible sizers, stacked.
  // On a phone a busy period wraps onto five lines, and sizing the box for it left that much empty
  // space above the rows. There the box is one line tall, and a chosen period's readout is a card
  // held at the foot of the screen, under the thumb and clear of the bar at the top, so the rows
  // being read stay in view and nothing on the page moves. A finger lifting keeps the period;
  // tapping elsewhere clears it.
  readoutBox: { display: "grid", paddingBottom: "10px", minHeight: { default: null, [media.phone]: "38px" } },
  sizer: { visibility: "hidden", pointerEvents: "none", display: { default: "flex", [media.phone]: "none" } },
  readout: { gridArea: "1 / 1", minHeight: "28px", alignContent: "flex-start", display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "16px", rowGap: "2px",
    fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  readoutOn: { position: { default: null, [media.phone]: "fixed" }, left: { default: null, [media.phone]: "8px" }, right: { default: null, [media.phone]: "8px" },
    bottom: { default: null, [media.phone]: "calc(8px + env(safe-area-inset-bottom))" }, zIndex: { default: null, [media.phone]: 3 },
    paddingBlock: { default: null, [media.phone]: "10px" }, paddingInline: { default: null, [media.phone]: "14px" }, borderRadius: { default: null, [media.phone]: shape.radiusMd },
    backgroundColor: { default: null, [media.phone]: color.glass }, backdropFilter: { default: null, [media.phone]: depth.blur },
    WebkitBackdropFilter: { default: null, [media.phone]: depth.blur }, boxShadow: { default: null, [media.phone]: depth.float },
    borderWidth: { default: null, [media.phone]: "1px" }, borderStyle: { default: null, [media.phone]: "solid" }, borderColor: { default: null, [media.phone]: color.glassRule } },
  hint: { color: color.fg3 },
  when: { color: color.fg, fontWeight: t.w500, minWidth: "88px" },
  ro: { whiteSpace: "nowrap" },
  rov: { color: color.fg, fontWeight: t.w500 },
  grid: { position: "relative", display: "grid", gridTemplateColumns: { default: `${layout.laneNames} minmax(0,1fr) 72px 72px`, [media.phone]: `${PHONE_NAMES} minmax(0,1fr) 44px 0` },
    alignItems: "center", columnGap: "12px" },
  colHead: { fontSize: t.sm, color: color.fg3, paddingBottom: "4px" },
  names: {},
  // On a phone the ratio column is display: none, so it takes no track: a fifth track would shift
  // every row by one cell and squeeze the next row's name into a zero-wide column.
  gridRatio: { gridTemplateColumns: { default: `${layout.laneNames} minmax(0,1fr) 72px 72px 128px`, [media.phone]: `${PHONE_NAMES} minmax(0,1fr) 44px 0` } },
  ratioCol: { display: { default: "flex", [media.phone]: "none" } },
  ratio: { alignItems: "center", justifyContent: "flex-end", gap: "8px", fontSize: t.md, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  ratioSvg: { display: "block", flexShrink: 0, overflow: "visible" },
  ratioBase: { stroke: color.rule2, strokeWidth: 1 },
  ratioMid: { stroke: color.fg3, strokeWidth: 1 },
  ratioBar: { fill: color.fg3 },
  ratioStrong: { fill: color.fg },
  ratioTxt: { color: color.fg3, minWidth: "36px", textAlign: "right" },
  ratioTxtOn: { color: color.fg, fontWeight: t.w500 },
  ratioAxis: { justifyContent: "flex-end", paddingTop: "4px", paddingRight: "44px", alignSelf: "start" },
  ratioTick: { fontSize: t.xs, fill: color.fg3, fontVariantNumeric: "tabular-nums" },
  hitRatio: { right: { default: "308px", [media.phone]: "68px" } },
  group: { gridColumn: "1 / -1", fontSize: t.xs, color: color.fg3, paddingBottom: "2px", paddingTop: "2px", "::first-letter": { textTransform: "uppercase" } },
  groupGap: { paddingTop: "12px" },
  // A long name ("Permits issued (DOB NOW)") wraps onto a second line rather than ending in an ellipsis.
  // 13 px on a phone, in a wider column, so "Housing problems reported" takes two lines, not three.
  name: { position: "relative", fontSize: { default: t.md, [media.phone]: t.sm }, color: color.fg2, overflowWrap: "anywhere", minHeight: "22px", lineHeight: t.lhTight, paddingBlock: "2px", display: "flex", alignItems: "center" },
  // The lane someone came for: its name bright with an ice tick before it; the others step back.
  nameOn: { color: color.fg, fontWeight: t.w500, paddingLeft: "10px" },
  flag: { position: "absolute", left: 0, top: "5px", bottom: "5px", width: "2px", backgroundColor: color.ice },
  numOn: { fontWeight: t.w600 },
  faded: { opacity: 0.38 },
  // A touch target at least 24 px tall (WCAG 2.5.8), however short the name.
  // The record type's name: a dotted underline at rest, so a first-timer sees it opens its records.
  laneLink: { color: "inherit", textDecorationLine: "underline", textDecorationStyle: { default: "dotted", [media.hover]: { default: "dotted", ":hover": "solid" } }, textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  laneName: { display: "inline-flex", alignItems: "center", minHeight: "24px" },
  laneA: { color: "inherit", textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } }, textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  track: { height: "22px", minWidth: 0 },
  svg: { display: "block", overflow: "visible" },
  base: { stroke: color.rule, strokeWidth: 1 },
  mark: { fill: data.lane },
  strong: { fill: color.fg },
  refLine: { fill: "none", stroke: color.fg, strokeWidth: 1, opacity: 0.55, strokeLinejoin: "round" },
  hatch: { fill: data.noDataHatch },
  num: { textAlign: "right", fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  dim: { color: color.fg3 },
  // On a phone the total column is 0 wide; its text is hidden rather than spilling past the page.
  totalCol: { overflow: { default: null, [media.phone]: "hidden" }, visibility: { default: null, [media.phone]: "hidden" } },
  span2: { gridColumn: "span 2", fontSize: t.sm },
  span3: { gridColumn: { default: "span 3", [media.phone]: "span 2" }, fontSize: t.sm },
  axis: { position: "relative", height: "22px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule2, marginTop: "4px" },
  tick: { position: "absolute", top: "4px", transform: "translateX(-50%)", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
    "::before": { content: '""', position: "absolute", left: "50%", top: "-5px", width: "1px", height: "4px", backgroundColor: color.rule2 } },
  // Over the tracks column only: names + gap on the left, two number columns + gaps on the right.
  hit: { position: "absolute", top: "20px", bottom: "26px", left: { default: `calc(${layout.laneNames} + 12px)`, [media.phone]: `calc(${PHONE_NAMES} + 12px)` },
    right: { default: "168px", [media.phone]: "68px" }, cursor: "crosshair", touchAction: "pan-y",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  cursor: { position: "absolute", top: 0, bottom: 0, width: "1px", backgroundColor: color.fg3, pointerEvents: "none" },
  mk: { position: "absolute", top: 0, bottom: 0, width: 0, borderLeftWidth: "1px", borderLeftStyle: "dashed", borderLeftColor: `color-mix(in srgb, ${color.ice} 55%, transparent)`, pointerEvents: "none" },
  mkL: { position: "absolute", bottom: "100%", left: "4px", fontSize: t.xs, color: color.ice, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
  mkLeft: { left: "auto", right: "4px" },
  cap: { maxWidth: "78ch" },
});
