// Event strip + LaneFocus drill-down: monthly/yearly record strip with sqrt-scaled bars & keyboard cursor.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { data } from "@bludhaven/ui/tokens/data.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { ratioText } from "./format";
import { labelSides } from "./markLabels";
import { thinTicks } from "./thinTicks";
import { busiestPeriods, readoutItems } from "./stripReadout";
import { Caption } from "./stage/Workspace";
import { mark311 } from "../../lib/pill311";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface StripLane {
  key: string; label: string; title?: string; group?: string;
  cells: Map<number, number>; strong?: Map<number, number>;
  from: number | null; recent: number | null; total: number | null;
  ref?: Map<number, number>; note?: string;
}

const ROW = 22, MARK_H = 16;

export function EventStrip({ lanes, start, end, label, recentLabel, totalLabel, ticks, fmt, unitWord, caption, ratio = false, marks, focus, laneHref }: {
  lanes: StripLane[]; start: number; end: number; label: string;
  focus?: string | undefined; laneHref?: ((key: string) => string) | undefined;
  marks?: { at: number; label: string }[]; recentLabel: string; totalLabel: string;
  ratio?: boolean; ticks: [number, string][]; fmt: (p: number) => string; unitWord: string; caption: React.ReactNode;
}) {
  const n = end - start + 1;
  const shown = (marks ?? []).filter((mk) => mk.at >= start && mk.at <= end).map((mk) => ({ ...mk, f: (mk.at - start + 0.5) / n }));
  const sides = labelSides(shown.map((mk) => mk.f));
  const axisRef = useRef<HTMLDivElement>(null);
  const [axisW, setAxisW] = useState(0), [cur, setCur] = useState<number | null>(null);
  const hatch = useId().replace(/:/g, "");
  useEffect(() => {
    const el = axisRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAxisW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
      let dr = "";
      if (l.ref && max) {
        let open = false;
        for (let p = start; p <= end; p++) {
          const v = l.ref.get(p);
          if (v == null || (l.from != null && p < l.from)) { open = false; continue; }
          dr += `${open ? "L" : "M"}${p - start} ${(ROW - 3 - Math.max(0, Math.sqrt(v / max) * MARK_H)).toFixed(2)}H${p - start + 1}`;
          open = true;
        }
      }
      return { l, head, d: bar(l.cells), ds: bar(l.strong), dr };
    });
  }, [lanes, start, end, w]);

  const atX = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCur(Math.min(end, Math.max(start, start + Math.floor(((e.clientX - r.left) / r.width) * n))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? (unitWord === "month" ? 12 : 5) : 1;
    if (e.key === "ArrowLeft") setCur((c) => Math.max(start, (c ?? end + 1) - step));
    else if (e.key === "ArrowRight") setCur((c) => Math.min(end, (c ?? start - 1) + step));
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  const sizers = useMemo(() => busiestPeriods(lanes, start, end, fmt), [lanes, start, end, fmt]);
  const body = (c: number | null) => {
    if (c == null) return <span {...stylex.props(s.hint)}>{unitWord === "month" ? m.bld_strip_point_month() : m.bld_strip_point_year()}</span>;
    const items = readoutItems(lanes, c);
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
    <figure {...stylex.props(s.fig)} aria-label={label}>
      <div {...stylex.props(s.readoutBox)}>
        {sizers.map((c) => <div key={c} aria-hidden="true" {...stylex.props(s.readout, s.sizer)}>{body(c)}</div>)}
        <div {...stylex.props(s.readout, cur != null && s.readoutOn)} aria-live="polite">{body(cur)}</div>
      </div>
      <div {...stylex.props(s.grid, ratio && s.gridRatio)}>
        <div {...stylex.props(s.colHead)} /><div {...stylex.props(s.colHead)} />
        <div {...stylex.props(s.num, s.colHead)}>{recentLabel}</div>
        <div {...stylex.props(s.num, s.colHead, s.totalCol)}>{totalLabel}</div>
        {ratio ? <div {...stylex.props(s.num, s.colHead, s.ratioCol)}>{m.bld_strip_vs_typical()}</div> : null}
        {rows.map(({ l, head, d, ds, dr }, i) => (
          <div key={l.key} {...stylex.props(s.contents)}>
            {head ? <div {...stylex.props(s.group, i > 0 && s.groupGap)}>{head}</div> : null}
            <div {...stylex.props(s.name, focus === l.key && s.nameOn, !!focus && focus !== l.key && s.faded)} title={l.title ?? l.label}>
              {focus === l.key ? <i aria-hidden="true" {...stylex.props(s.flag)} /> : null}
              {laneHref && !l.note
                ? <a href={localHref(laneHref(l.key))} {...stylex.props(s.laneLink, s.laneName)} aria-label={focus === l.key ? m.bld_strip_lane_all({ label: l.label }) : m.bld_strip_lane_show({ label: l.label })}>{mark311(l.label)}</a>
                : mark311(l.label)}
            </div>
            <div {...stylex.props(s.track, !!focus && focus !== l.key && s.faded)}>
              <svg viewBox={`0 0 ${n} ${ROW}`} preserveAspectRatio="none" width="100%" height={ROW} aria-hidden="true" {...stylex.props(s.svg)}>
                <defs><pattern id={`${hatch}-${i}`} width="1.2" height="4" patternUnits="userSpaceOnUse" patternTransform="skewX(-20)"><rect width="0.25" height="4" {...stylex.props(s.hatch)} /></pattern></defs>
                {l.from == null ? <rect x="0" y="3" width={n} height={ROW - 6} fill={`url(#${hatch}-${i})`} />
                  : l.from > start ? <rect x="0" y="3" width={Math.min(n, l.from - start)} height={ROW - 6} fill={`url(#${hatch}-${i})`} /> : null}
                <line x1="0" x2={n} y1={ROW - 2.5} y2={ROW - 2.5} vectorEffect="non-scaling-stroke" {...stylex.props(s.base)} />
                {d ? <path d={d} {...stylex.props(s.mark)} /> : null}
                {ds ? <path d={ds} {...stylex.props(s.strong)} /> : null}
                {dr ? <path d={dr} vectorEffect="non-scaling-stroke" {...stylex.props(s.refLine)} /> : null}
              </svg>
            </div>
            {l.note ? <div {...stylex.props(s.num, s.dim, ratio ? s.span3 : s.span2)}>{l.note}</div> : (
              <>
                <div {...stylex.props(s.num, !!focus && focus !== l.key && s.faded, focus === l.key && s.numOn)}>{laneHref && l.recent ? <a href={localHref(laneHref(l.key))} tabIndex={-1} {...stylex.props(s.laneA)}>{count(l.recent)}</a> : l.recent != null ? count(l.recent) : "–"}</div>
                <div {...stylex.props(s.num, s.dim, s.totalCol)}>{l.total != null ? count(l.total) : "–"}</div>
                {ratio ? <Ratio v={l.recent} typical={l.total} /> : null}
              </>
            )}
          </div>
        ))}
        <div />
        <div ref={axisRef} {...stylex.props(s.axis)}>
          {thinTicks(ticks, n, axisW).map(([p, txt]) => <span key={p} {...stylex.props(s.tick)} style={{ left: `${((p - start) / n) * 100}%` }}>{txt}</span>)}
        </div>
        <div /><div />
        {ratio ? (
          <div {...stylex.props(s.ratioAxis, s.ratioCol)} aria-hidden="true">
            <svg width="76" height="14" {...stylex.props(s.ratioSvg)}><text x={38} y="11" textAnchor="middle" {...stylex.props(s.ratioTick)}>1×</text></svg>
          </div>
        ) : null}
        <div {...stylex.props(s.hit, ratio && s.hitRatio)} tabIndex={0} role="slider"
          aria-label={unitWord === "month" ? m.bld_strip_choose_month({ label }) : m.bld_strip_choose_year({ label })}
          aria-valuemin={start} aria-valuemax={end} aria-valuenow={cur ?? end} aria-valuetext={cur == null ? m.bld_strip_none() : fmt(cur)}
          onPointerMove={atX} onPointerDown={atX} onPointerLeave={(e) => { if (e.pointerType === "mouse") setCur(null); }} onKeyDown={onKey} onBlur={() => setCur(null)}>
          {shown.map((mk, i) => (
            <i key={mk.at} {...stylex.props(s.mk)} style={{ left: `${mk.f * 100}%` }} title={mk.label}>
              {sides[i] ? <span {...stylex.props(s.mkL, sides[i] === "left" && s.mkLeft)}>{mk.label}</span> : null}
            </i>
          ))}
          {cur != null ? <i {...stylex.props(s.cursor)} style={{ left: `${((cur - start + 0.5) / n) * 100}%` }} /> : null}
        </div>
      </div>
      <figcaption {...stylex.props(s.cap)}><Caption>{caption}</Caption></figcaption>
    </figure>
  );
}

function Ratio({ v, typical }: { v: number | null; typical: number | null }) {
  const txt = ratioText(v, typical);
  if (!txt) return <div {...stylex.props(s.num, s.dim, s.ratioCol)}>–</div>;
  const r = v! / typical!, L = Math.max(-2, Math.min(2, Math.log2(Math.max(r, 1 / 64))));
  const shown = Number.parseFloat(txt), strong = Number.isFinite(shown) ? shown >= 2 || shown <= 0.5 : txt === "none";
  const C = 38, U = 17, x = C + L * U;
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

const s = stylex.create({
  contents: { display: "contents" },
  fig: { margin: 0 },
  readoutBox: { display: "grid", paddingBottom: "10px", minHeight: { default: null, [media.phone]: "38px" } },
  sizer: { visibility: "hidden", pointerEvents: "none", display: { default: "flex", [media.phone]: "none" } },
  readout: { gridArea: "1 / 1", minHeight: "28px", alignContent: "flex-start", display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "16px", rowGap: "2px", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  readoutOn: { position: { default: null, [media.phone]: "fixed" }, left: { default: null, [media.phone]: "8px" }, right: { default: null, [media.phone]: "8px" }, bottom: { default: null, [media.phone]: "calc(8px + env(safe-area-inset-bottom))" }, zIndex: { default: null, [media.phone]: 3 }, paddingBlock: { default: null, [media.phone]: "10px" }, paddingInline: { default: null, [media.phone]: "14px" }, borderRadius: { default: null, [media.phone]: shape.radiusMd }, backgroundColor: { default: null, [media.phone]: color.glass }, backdropFilter: { default: null, [media.phone]: depth.blur }, WebkitBackdropFilter: { default: null, [media.phone]: depth.blur }, boxShadow: { default: null, [media.phone]: depth.float }, borderWidth: { default: null, [media.phone]: "1px" }, borderStyle: { default: null, [media.phone]: "solid" }, borderColor: { default: null, [media.phone]: color.glassRule } },
  hint: { color: color.fg3 },
  when: { color: color.fg, fontWeight: t.w500, minWidth: "88px" },
  ro: { whiteSpace: "nowrap" },
  rov: { color: color.fg, fontWeight: t.w500 },
  grid: { position: "relative", display: "grid", gridTemplateColumns: { default: `${layout.laneNames} minmax(0,1fr) 72px 72px`, [media.phone]: "112px minmax(0,1fr) 44px 0" }, alignItems: "center", columnGap: "12px" },
  colHead: { fontSize: t.sm, color: color.fg3, paddingBottom: "4px" },
  gridRatio: { gridTemplateColumns: { default: `${layout.laneNames} minmax(0,1fr) 72px 72px 128px`, [media.phone]: "112px minmax(0,1fr) 44px 0" } },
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
  group: { gridColumn: "1 / -1", fontSize: t.xs, color: color.fg3, paddingBlock: "2px", "::first-letter": { textTransform: "uppercase" } },
  groupGap: { paddingTop: "12px" },
  name: { position: "relative", fontSize: t.md, color: color.fg2, overflowWrap: "anywhere", minHeight: "22px", lineHeight: t.lhTight, paddingBlock: "2px", display: "flex", alignItems: "center" },
  nameOn: { color: color.fg, fontWeight: t.w500, paddingLeft: "10px" },
  flag: { position: "absolute", left: 0, top: "5px", bottom: "5px", width: "2px", backgroundColor: color.ice },
  numOn: { fontWeight: t.w600 },
  faded: { opacity: 0.38 },
  laneLink: { color: "inherit", textDecorationLine: "underline", textDecorationStyle: { default: "dotted", ":hover": "solid" }, textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  laneName: { display: "inline-flex", alignItems: "center", minHeight: "24px" },
  laneA: { color: "inherit", textDecoration: { default: "none", ":hover": "underline" }, textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  track: { height: "22px", minWidth: 0 },
  svg: { display: "block", overflow: "visible" },
  base: { stroke: color.rule, strokeWidth: 1 },
  mark: { fill: data.lane },
  strong: { fill: color.fg },
  refLine: { fill: "none", stroke: color.fg, strokeWidth: 1, opacity: 0.55, strokeLinejoin: "round" },
  hatch: { fill: data.noDataHatch },
  num: { textAlign: "right", fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  dim: { color: color.fg3 },
  totalCol: { overflow: { default: null, [media.phone]: "hidden" }, visibility: { default: null, [media.phone]: "hidden" } },
  span2: { gridColumn: "span 2", fontSize: t.sm },
  span3: { gridColumn: { default: "span 3", [media.phone]: "span 2" }, fontSize: t.sm },
  axis: { position: "relative", height: "22px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule2, marginTop: "4px" },
  tick: { position: "absolute", top: "4px", transform: "translateX(-50%)", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", "::before": { content: '""', position: "absolute", left: "50%", top: "-5px", width: "1px", height: "4px", backgroundColor: color.rule2 } },
  hit: { position: "absolute", top: "20px", bottom: "26px", left: { default: `calc(${layout.laneNames} + 12px)`, [media.phone]: "124px" }, right: { default: "168px", [media.phone]: "68px" }, cursor: "crosshair", touchAction: "pan-y", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  cursor: { position: "absolute", top: 0, bottom: 0, width: "1px", backgroundColor: color.fg3, pointerEvents: "none" },
  mk: { position: "absolute", top: 0, bottom: 0, width: 0, borderLeftWidth: "1px", borderLeftStyle: "dashed", borderLeftColor: color.ice, opacity: 0.55, pointerEvents: "none" },
  mkL: { position: "absolute", bottom: "100%", left: "4px", fontSize: t.xs, color: color.ice, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
  mkLeft: { left: "auto", right: "4px" },
  cap: { maxWidth: "78ch" },
});
