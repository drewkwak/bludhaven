// W3.C: the lanes — names, one shared canvas (redrawn at most once a frame), and values.
// The plot is an ARIA slider over years with data; drag across years to compare a span.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, NO_VALUE, span, usd, type DatasetManifest, type ViewSearch } from "@bludhaven/schema";
import { usePalette } from "../../lib/theme";
import { loadCube, loadIds, loadProfile, useAsync } from "../../lib/data";
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { useEventLanes, type EventLane } from "./events";
import type { Trend } from "../../lib/stats";
import { nyYear, shortMonth } from "../../lib/calendar";
import { m } from "../../paraglide/messages.js";

const AXIS0 = 2000;
const NOW = nyYear();
const nearest = (ys: number[], y: number) => ys.reduce((p, q) => (Math.abs(q - y) < Math.abs(p - y) ? q : p), ys[0]!);
const KEY_STEP: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 };

interface RentLane {
  name: string;
  years: number[];
  value: (number | null)[];
  moe?: (number | null)[];
  oneYear?: boolean;
}

export function Lanes({ r, rent, search, nav, selId, oneLane, focus, area, maxEvents = 3, clock }: {
  r: Resolved; rent: DatasetManifest; search: ViewSearch; nav: Nav; selId?: string; oneLane: boolean; maxEvents?: number;
  clock?: { years: number[]; year: number; label: (y: number) => string };
  focus?: { name: string; trend: Trend; inside: Set<string> };
  area?: { id: string; kind: "nta" | "zip"; inside?: Set<string> };
}) {
  const pal = usePalette();
  const cv = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(false);
  const [brush, setBrush] = useState<{ a: number; b: number; x0: number; moved: boolean } | null>(null);
  const prof = useAsync(selId ? () => loadProfile(rent, selId) : null, [selId, rent.version]).data;
  const h = rent.headline as { city: { years: number[] } & Record<string, number[]>; latest: number } | undefined;

  const own = useAsync(area ? async () => {
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    const i = ids.indexOf(area.id);
    if (i < 0) return null;
    const at = (a: Uint16Array) => (a[i] === NO_VALUE ? null : a[i]!);
    return { id: area.id, years: cube.years.map((y) => y.year), value: cube.years.map((y) => at(y.value)), moe: cube.years.map((y) => (at(y.value) == null ? null : at(y.moe))) };
  } : null, [area?.id, r.basis, r.info.entry.ids]).data;

  const lane: RentLane | undefined = useMemo(() => {
    const name = m.app_lane_rent();
    if (area && own?.id === area.id) return { name, years: own.years, value: own.value, moe: own.moe };
    if (selId && prof?.id === selId) return { name, years: prof.years, value: prof.value[r.basis] ?? [], moe: prof.moe[r.basis] ?? [] };
    if (focus) return { name, years: focus.trend.years, value: focus.trend.area };
    if (h?.city) return { name, years: h.city.years, value: h.city[r.basis] ?? [], oneYear: true };
    return undefined;
  }, [selId, prof, h, r.basis, focus, area, own]);

  const inside = focus?.inside ?? area?.inside;
  const rentOn = search.layers.includes("rent");
  const overlayOn = search.layers.some((l) => l !== "rent" && l !== "boro");
  const events = useEventLanes(search, selId, inside, rentOn && !overlayOn ? [] : undefined);
  const lanes = oneLane || (area && !area.inside) ? [] : events.filter((e) => (selId ? e.scope === "this tract" : inside ? e.scope === "here" : true)).slice(0, maxEvents);
  const years = clock?.years ?? r.info.years;
  const cur = clock?.year ?? r.year;
  const validYears = !clock && r.lens === "change" ? years.filter((y) => y - r.from >= 5) : years;

  const yearAt = (e: React.PointerEvent) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.max(AXIS0, Math.min(NOW, Math.round(AXIS0 + ((e.clientX - b.left - 14) / (b.width - 28)) * (NOW - AXIS0))));
  };
  const step = (d: number) => {
    const n = validYears[Math.max(0, Math.min(validYears.length - 1, validYears.indexOf(cur) + d))];
    if (n !== undefined) nav({ year: n });
  };
  const brushRange = (a: number, b: number) => {
    if (!rentOn) return nav({ year: nearest(validYears, b) }, { push: true });
    const from = nearest(r.info.baselines, a);
    const to = nearest(years.filter((y) => y - from >= 5), b);
    if (from !== undefined && to !== undefined) nav({ lens: "change", from, year: to }, { push: true });
  };

  useEffect(() => {
    if (!playing) return;
    let i = validYears.indexOf(cur);
    if (i < 0 || i === validYears.length - 1) i = -1;
    const tick = () => (++i >= validYears.length ? setPlaying(false) : nav({ year: validYears[i]! }));
    tick();
    const id = setInterval(tick, 700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const drawRef = useRef<() => void>(() => {});
  drawRef.current = () => {
    const c = cv.current;
    const W = c?.clientWidth ?? 0, H = c?.clientHeight ?? 0;
    if (!c || !W || !H) return;
    const dpr = devicePixelRatio || 1;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const { hover: FG, lane: LANE, chart: CH } = pal;
    const off = rentOn ? 1 : 0, N = Math.max(1, off + lanes.length);
    const axis = innerWidth < 900 ? 26 : 40, lh = (H - axis) / N, px = 14;
    const X = (y: number) => px + ((y - AXIS0) * (W - 2 * px)) / (NOW - AXIS0);
    const font = getComputedStyle(c).fontFamily;
    const strokeLine = (x0: number, y0: number, x1: number, y1: number) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const hatch = (x0: number, x1: number, y: number, hh: number) => {
      g.save();
      g.beginPath();
      g.rect(x0, y, x1 - x0, hh);
      g.clip();
      g.strokeStyle = CH.hatch;
      for (let k = -hh; k < x1 - x0 + hh; k += 5) strokeLine(x0 + k, y + hh, x0 + k + hh, y);
      g.restore();
    };

    g.strokeStyle = CH.rule;
    g.lineWidth = 1;
    for (let l = 1; l <= N; l++) strokeLine(0, Math.round(l * lh) + 0.5, W, Math.round(l * lh) + 0.5);
    if (!clock && r.lens === "change") { g.fillStyle = CH.span; g.fillRect(X(r.from), 0, X(cur) - X(r.from), N * lh); }

    if (rentOn && lane?.years.length) {
      const pts: [number, number, number][] = [];
      lane.years.forEach((y, i) => { if (lane.value[i] != null) pts.push([y, lane.value[i]!, lane.moe?.[i] ?? 0]); });
      if (pts.length) {
        const hi = Math.max(...pts.map(([, v, e]) => v + e));
        const lo = Math.min(...pts.map(([, v, e]) => v - e)) * 0.98;
        const Y = (v: number) => lh - 6 - ((v - lo) / (hi - lo || 1)) * (lh - 14);
        for (let i = 1; i < pts.length; i++) if (pts[i]![0] - pts[i - 1]![0] > 1) hatch(X(pts[i - 1]![0]) + 3, X(pts[i]![0]) - 3, 3, lh - 6);
        if (lane.moe) {
          g.beginPath();
          pts.forEach(([y, v, e], i) => (i ? g.lineTo(X(y), Y(v + e)) : g.moveTo(X(y), Y(v + e))));
          for (let i = pts.length - 1; i >= 0; i--) g.lineTo(X(pts[i]![0]), Y(pts[i]![1] - pts[i]![2]));
          g.closePath();
          g.fillStyle = CH.band;
          g.fill();
        }
        g.beginPath();
        pts.forEach(([y, v], i) => (!i || y - pts[i - 1]![0] > 1 ? g.moveTo(X(y), Y(v)) : g.lineTo(X(y), Y(v))));
        g.strokeStyle = FG;
        g.lineWidth = 1.5;
        g.lineJoin = "round";
        g.stroke();
        for (const [y, v] of pts) {
          const sz = y === cur ? 5 : 2;
          g.fillStyle = y === cur ? FG : CH.point;
          g.fillRect(X(y) - sz / 2, Y(v) - sz / 2, sz, sz);
        }
        const last = pts[pts.length - 1]![0], nx = X(last) + 8;
        const month = lane.oneYear ? 8 : 11, year = last + 2, now = new Date(), nyNow = nyYear(now.getTime());
        if (year > nyNow || (year === nyNow && month > now.getMonth())) {
          g.font = `13px ${font}`;
          g.textAlign = "left";
          g.textBaseline = "middle";
          g.fillStyle = CH.fg3;
          const when = `${shortMonth(month)} ${year}`;
          for (const tx of [m.app_lane_release_acs({ when }), m.app_lane_release({ when })]) if (g.measureText(tx).width < W - nx - 6) { g.fillText(tx, nx, lh / 2); break; }
        }
      }
    }

    const bw = Math.max(2, Math.min(6, ((W - 2 * px) / (NOW - AXIS0)) * 0.22));
    lanes.forEach((ev, li) => {
      const top = (li + off) * lh, mx = Math.max(1, ...ev.values.filter((v): v is number => v != null));
      ev.years.forEach((y, i) => {
        const v = ev.values[i];
        if (v == null) return;
        const bh = Math.max(1, (v / mx) * (lh - 10));
        g.globalAlpha = y === cur ? 1 : y < cur ? 0.6 : 0.35;
        g.fillStyle = LANE;
        g.fillRect(Math.round(X(y) - bw / 2), top + lh - 4 - bh, bw, bh);
      });
      g.globalAlpha = 1;
      if (ev.partialYear) hatch(X(ev.partialYear) - 6, X(ev.partialYear) + 6, top + 3, lh - 6);
    });

    g.font = `13px ${font}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const narrow = W < 700, stepY = narrow ? 5 : 2;
    const txt = (y: number) => (narrow ? `'${String(y).slice(2)}` : String(y));
    const shown: [number, number][] = [], labeled = new Set<number>();
    const fits = (y: number) => {
      const w = g.measureText(txt(y)).width / 2 + 3;
      if (shown.some(([a, b]) => X(y) + w > a && X(y) - w < b)) return false;
      shown.push([X(y) - w, X(y) + w]);
      return true;
    };
    if (cur >= AXIS0 && cur <= NOW && fits(cur)) labeled.add(cur);
    for (let y = AXIS0; y <= NOW; y++) if (y !== cur && !(y % stepY) && fits(y)) labeled.add(y);
    for (let y = AXIS0; y <= NOW; y++) {
      if (!(y % stepY) || y === cur) { g.fillStyle = CH.rule2; g.fillRect(Math.round(X(y)), N * lh, 1, 4); }
      if (!labeled.has(y)) continue;
      g.fillStyle = y === cur ? FG : years.includes(y) ? CH.fg2 : CH.fg3;
      g.fillText(txt(y), X(y), H - axis / 2);
    }

    g.strokeStyle = CH.point;
    strokeLine(Math.round(X(cur)) + 0.5, 0, Math.round(X(cur)) + 0.5, N * lh);
    if (!clock && r.lens === "change") {
      g.strokeStyle = CH.baseline;
      g.setLineDash([2, 3]);
      strokeLine(Math.round(X(r.from)) + 0.5, 0, Math.round(X(r.from)) + 0.5, N * lh);
      g.setLineDash([]);
    }
  };

  useEffect(() => { const raf = requestAnimationFrame(() => drawRef.current()); return () => cancelAnimationFrame(raf); });
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => drawRef.current()); });
    ro.observe(c);
    return () => (cancelAnimationFrame(raf), ro.disconnect());
  }, []);

  const yi = lane ? lane.years.indexOf(cur) : -1;
  const per = (y: number) => (clock ? clock.label(y) : r.info.entry.periods[y] ?? span(y));
  const v = lane && yi >= 0 ? lane.value[yi] : lane ? lane.value[lane.years.indexOf(Math.min(cur, lane.years[lane.years.length - 1]!))] : null;

  return (
    <div {...stylex.props(s.tl)}>
      <div {...stylex.props(s.col)}>
        {rentOn ? <div {...stylex.props(s.name, oneLane && s.hideOnPhone)}>{lane?.name ?? m.app_lane_rent()}</div> : null}
        {lanes.map((l) => <div key={l.id} {...stylex.props(s.name, s.hideOnPhone)}>{l.name}</div>)}
        <div {...stylex.props(s.ax)}>
          <button type="button" aria-label={playing ? m.app_lane_pause() : m.app_lane_play()} title={playing ? m.app_lane_pause() : m.app_lane_play_title()} onClick={() => setPlaying(!playing)} {...stylex.props(s.play, s.playMain)}>
            <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true"><path d={playing ? "M2 1h2v8H2zM6 1h2v8H6z" : "M2 1l7 4-7 4z"} fill="currentColor" /></svg>
          </button>
          <button type="button" aria-label={m.app_lane_prev()} title={m.app_lane_prev_title()} onClick={() => step(-1)} {...stylex.props(s.play, s.yb)}>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M6.5 1.5 3 5l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
          <button type="button" aria-label={m.app_lane_next()} title={m.app_lane_next_title()} onClick={() => step(1)} {...stylex.props(s.play, s.yb)}>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 1.5 7 5 3.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
          <span {...stylex.props(s.yrl)}>{per(cur)}</span>
        </div>
      </div>
      <div {...stylex.props(s.plot)} tabIndex={0} role="slider" title={m.app_lane_plot_title()} aria-label={m.app_lens_year()} aria-valuemin={validYears[0]} aria-valuemax={validYears[validYears.length - 1]}
        aria-valuenow={cur} aria-valuetext={m.app_lane_estimate({ period: per(cur) })}
        onKeyDown={(e) => {
          const k = KEY_STEP[e.key];
          if (k) { e.preventDefault(); step(k); }
          else if (e.key === " ") { e.preventDefault(); setPlaying((x) => !x); }
          else if (e.key === "Home") { e.preventDefault(); nav({ year: validYears[0]! }); }
          else if (e.key === "End") { e.preventDefault(); nav({ year: validYears[validYears.length - 1]! }); }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          const y = yearAt(e);
          setBrush({ a: y, b: y, x0: e.clientX, moved: false });
        }}
        onPointerMove={(e) => brush && setBrush({ ...brush, b: yearAt(e), moved: brush.moved || Math.abs(e.clientX - brush.x0) > 6 })}
        onPointerUp={(e) => {
          if (!brush) return;
          const b = { ...brush, b: yearAt(e) };
          setBrush(null);
          if (!b.moved || b.a === b.b) { const ok = nearest(validYears, b.b); if (ok !== cur) nav({ year: ok }); }
          else brushRange(Math.min(b.a, b.b), Math.max(b.a, b.b));
        }}
        onPointerCancel={() => setBrush(null)}>
        <canvas ref={cv} aria-hidden="true" {...stylex.props(s.cv)} />
        {brush?.moved ? (
          <div {...stylex.props(s.brush)} style={{ left: `calc(14px + (100% - 28px) * ${(Math.min(brush.a, brush.b) - AXIS0) / (NOW - AXIS0)})`, width: `calc((100% - 28px) * ${Math.abs(brush.b - brush.a) / (NOW - AXIS0)})` }}>
            <span {...stylex.props(s.brushL)}>{Math.min(brush.a, brush.b)} → {Math.max(brush.a, brush.b)}</span>
          </div>
        ) : null}
      </div>
      <div {...stylex.props(s.col)}>
        {rentOn ? <div {...stylex.props(s.val)}>{v != null ? usd(v) : "–"}</div> : null}
        {lanes.map((l) => {
          const i = l.years.indexOf(cur), x = i >= 0 ? l.values[i] : null;
          return <div key={l.id} {...stylex.props(s.val, s.hideOnPhone)}>{x != null ? count(x, true) : "–"}</div>;
        })}
        <div {...stylex.props(s.val, s.axv)}>{per(cur)}</div>
      </div>
    </div>
  );
}

export type { EventLane };

const s = stylex.create({
  tl: { display: "grid", gridTemplateColumns: { default: `${layout.laneNames} minmax(0,1fr) ${layout.laneVals}`, [media.phone]: "148px minmax(0,1fr) 72px" }, minWidth: 0, borderTopWidth: { default: 0, [media.phone]: "1px" }, borderTopStyle: "solid", borderTopColor: color.rule },
  col: { display: "flex", flexDirection: "column" },
  name: { flex: 1, display: "flex", alignItems: "center", gap: "8px", paddingInline: "16px", fontSize: t.md, color: color.fg, minHeight: "28px" },
  hideOnPhone: { display: { default: "flex", [media.phone]: "none" } },
  ax: { flex: { default: "0 0 40px", [media.phone]: 1 }, display: "flex", alignItems: "center", gap: { default: "6px", [media.phone]: 0 }, paddingInline: { default: "16px", [media.phone]: "12px 0" }, color: color.fg3, fontSize: t.md },
  play: { borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } }, width: { default: "30px", [media.phone]: layout.touch }, height: { default: "30px", [media.phone]: layout.touch }, display: "grid", placeItems: "center", color: color.fg, padding: 0, borderColor: color.edge2, boxShadow: depth.lift, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, transform: { default: null, ":active:not(:focus-visible)": "scale(0.97)" } },
  playMain: { backgroundColor: { default: color.solid, [media.hover]: { default: color.solid, ":hover": color.fg } }, color: color.onSolid, borderColor: color.solid },
  yb: { fontSize: t.md, lineHeight: 1 },
  yrl: { whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: color.fg, fontWeight: t.w500, marginLeft: "4px", display: { default: "inline", [media.phone]: "none" } },
  brush: { position: "absolute", top: 0, bottom: "26px", backgroundColor: color.raise, borderRadius: shape.radiusSm, borderInlineWidth: "1px", borderInlineStyle: "solid", borderInlineColor: color.ice, pointerEvents: "none", opacity: 0.85 },
  brushL: { position: "absolute", top: "4px", left: "6px", fontSize: t.sm, color: color.fg, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
  plot: { position: "relative", touchAction: "pan-y", minWidth: 0, cursor: "crosshair", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-1px" },
  cv: { position: "absolute", inset: 0, width: "100%", height: "100%", fontFamily: t.family },
  val: { flex: 1, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingInline: { default: "14px", [media.phone]: "10px" }, fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums" },
  axv: { flex: { default: "0 0 40px", [media.phone]: "0 0 22px" }, color: color.fg3 },
});
