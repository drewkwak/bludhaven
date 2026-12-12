// The Skyline (ADR 0027): tilted 3D city overview beside the guide, supporting both ZIP-level lenses
// (dots/tiles) and 250 m block views (changed/signature/city) rendered on a sharp screen-space canvas
// plus 3D towers for the busiest blocks.
import * as stylex from "@stylexjs/stylex";
import { useGlide, useSlide } from "@bludhaven/ui";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { ink, solid } from "@bludhaven/ui/tokens/ink";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { mark311 } from "../../lib/pill311";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { intlLocale } from "../../lib/i18n";
import { useScheme } from "../../lib/theme";
import { sideways } from "../../lib/swipe";
import { RUN_EVENT } from "../brief/Brief";
import { offsetOf } from "../poster/geometry";
import { KINDS, MEASURES, leaders, loadBlocks, moved, placeOf, type Block, type Blocks, type Measure } from "./blocks";
import { LENSES, isBlockForm, loadSkyline, perDot, type Column, type Lens, type SkylineData } from "./skylineData";
import { planeAt, projector } from "./tiltHit";
import { m as msg } from "../../paraglide/messages.js";

const TALL = 300;
const ROWS = 6;
export const CARD_MIN_W = 940;
export const CARD_MIN_H = 860;
const CARD_SHIFT = 0.04;
const CARD_ZOOM = 0.93;
const CARD_KEY = "skyline.card";
const TOWERS = 360;
const REACH = 7;
const PERSPECTIVE = 1400;

interface View { tilt: number; spin: number; zoom: number; dy: number; dx: number }
const HOME: View = { tilt: 56, spin: -24, zoom: 0.84, dy: 0, dx: 0 };
const tiltOf = (v: View) => `translate(${v.dx}px, ${v.dy}px) rotateX(${v.tilt}deg) rotateZ(${v.spin}deg) scale(${v.zoom})`;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

const P = ink;
const KIND_COLORS = [P.overlay, P.withinMarginDot, P.change[6]!, P.amount[6]!, P.amount[4]!] as const;
const CHANGE_STOPS = [-1.5, -0.75, -0.25, 0, 0.25, 0.75, 1.5];
const changeColor = (was: number, n: number) => {
  const r = Math.log2((n + 5) / (was + 5));
  let i = 0;
  while (i < CHANGE_STOPS.length - 1 && r > (CHANGE_STOPS[i]! + CHANGE_STOPS[i + 1]!) / 2) i++;
  return P.change[i]!;
};

const pct = (a: number, b: number) => Math.round((b / a - 1) * 100);
const signed = (n: number) => (n > 0 ? `+${n}%` : `${n}%`);
const fmt = (n: number) => n.toLocaleString(intlLocale());
const cap = (v: string) => `${v[0]?.toUpperCase() ?? ""}${v.slice(1)}`;
const money = (n: number) => (n >= 3501 ? "$3,500+" : `$${fmt(Math.round(n))}`);
const valueOf = (d: SkylineData, n: number) => (d.lens.money ? money(n) : fmt(n));
const shortName = (n: string) => n.split(/-(?=[A-Z])/)[0]!.replace(/\s*\(.*\)$/, "");

const SKY = new Map<string, SkylineData>();
const BLOCKS = new Map<string, Awaited<ReturnType<typeof loadBlocks>>>();
type BootLike = { root: Parameters<typeof loadSkyline>[0]; datasets: Parameters<typeof loadSkyline>[1] };
const skyRead = (boot: BootLike, places: Parameters<typeof loadSkyline>[2], lens: Lens) =>
  SKY.has(lens.id) ? Promise.resolve(SKY.get(lens.id)) : loadSkyline(boot.root, boot.datasets, places, lens).then((d) => (d && SKY.set(lens.id, d), d));
const blockRead = (boot: BootLike, form: Parameters<typeof loadBlocks>[2], measure: Measure) => {
  const k = `${form}:${measure.cat}`;
  return BLOCKS.has(k) ? Promise.resolve(BLOCKS.get(k)) : loadBlocks(boot.root, boot.datasets, form, measure).then((b) => (b && BLOCKS.set(k, b), b));
};

function cityRentOf(boot: Pick<Boot, "datasets">): { v: number; year: number } | null {
  const h = boot.datasets.rent?.headline as { latest?: number; city?: { years: number[]; "real-all"?: number[] } } | undefined;
  const v = h?.city && h.latest != null ? h.city["real-all"]?.[h.city.years.indexOf(h.latest)] : undefined;
  return v != null && v > 0 ? { v, year: h!.latest! } : null;
}

function scatter(zip: string, n: number): [number, number][] {
  let h = 2166136261;
  for (const ch of zip) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const r = 4 + 3 * Math.sqrt(n);
  return Array.from({ length: n }, () => {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
}

function BlockCanvas({ blocks, placed, kindOn, hot, skip, plane, paintRef }: {
  blocks: Blocks; placed: { x: number; y: number }[]; kindOn: number | null; hot: number | null;
  skip: number; plane: RefObject<HTMLElement | null>; paintRef: { current: (() => void) | null };
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scheme = useScheme();
  const born = useMemo(() => performance.now(), [blocks]);
  const order = useMemo(() => {
    const list = blocks.blocks;
    return list.map((_, i) => i).sort((a, b) => Math.max(list[a]!.n, list[a]!.was ?? 0) - Math.max(list[b]!.n, list[b]!.was ?? 0));
  }, [blocks]);

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const list = blocks.blocks;
    const big = Math.sqrt(Math.max(1, ...list.map((b) => (blocks.form === "changed" ? Math.max(b.n, b.was ?? 0) : b.n))));
    const cityMax = list[skip]?.n ?? list[0]?.n ?? 1;

    const paint = () => {
      const pl = plane.current;
      if (!pl) return;
      const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const tf = getComputedStyle(pl).transform;
      const M = new DOMMatrix(tf === "none" ? undefined : tf);
      const at = projector({ transform: "", w, h, d: PERSPECTIVE, ox: 0.5, oy: 0.55 }, M);
      const squash = Math.max(0.15, Math.hypot(M.m22, M.m21) / Math.max(1e-6, Math.hypot(M.m11, M.m12, M.m13)));
      const now = still ? Infinity : performance.now() - born - MOTION_MS.city * 0.6;
      const grow = (rank: number) => {
        if (now === Infinity) return 1;
        const local = (now - (rank / list.length) * MOTION_MS.rise) / MOTION_MS.rise;
        return local <= 0 ? 0 : local >= 1 ? 1 : 1 - (1 - local) ** 3;
      };
      const dot = (i: number, r: number, fill: string, alpha: number, rank: number) => {
        const p = placed[i]!;
        const [x, y, k] = at(p.x, p.y);
        if (x < -10 || y < -10 || x > w + 10 || y > h + 10) return;
        const rr = r * k * grow(rank);
        if (rr <= 0.05) return;
        g.globalAlpha = alpha;
        g.fillStyle = solid(fill, scheme);
        g.beginPath();
        g.ellipse(x, y, rr, rr * squash, 0, 0, Math.PI * 2);
        g.fill();
      };
      if (blocks.form === "changed")
        order.forEach((i, rank) => { const b = list[i]!; dot(i, 1.0 + 2.6 * (Math.sqrt(Math.max(b.n, b.was ?? 0)) / big), changeColor(b.was ?? 0, b.n), 1, rank); });
      else if (blocks.form === "signature")
        list.forEach((b, i) => dot(i, (b.kind === 1 ? 1.2 : 1.8) + 0.5 * (Math.sqrt(b.n) / big), KIND_COLORS[b.kind ?? 0]!, kindOn === null || kindOn === b.kind ? 0.55 + 0.45 * Math.min(1, b.n / 40) : 0.08, i));
      else
        list.forEach((b, i) => {
          if (i < skip) return;
          const k = Math.sqrt(b.n / cityMax);
          dot(i, 1.7, P.count[Math.min(P.count.length - 1, Math.floor(k * P.count.length))]!, 0.5 + 0.5 * k, list.length - i);
        });
      if (hot !== null && placed[hot]) {
        const [x, y] = at(placed[hot].x, placed[hot].y);
        g.globalAlpha = 1;
        g.strokeStyle = solid(P.selection, scheme);
        g.lineWidth = 1.25;
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.stroke();
      }
    };

    paintRef.current = paint;
    let raf = 0;
    const until = born + MOTION_MS.city * 0.6 + MOTION_MS.rise * 2 + 100;
    const loop = () => { paint(); if (performance.now() < until) raf = requestAnimationFrame(loop); };
    if (!still) loop();
    else paint();
    const ro = new ResizeObserver(paint);
    ro.observe(c);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); if (paintRef.current) paintRef.current = null; };
  }, [blocks, placed, order, kindOn, hot, skip, plane, paintRef, born, scheme]);

  return <canvas ref={ref} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}

function Sparkline({ values, up }: { values: number[]; up: boolean }) {
  const lo = Math.min(...values), hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - ((v - lo) / (hi - lo || 1)) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" {...stylex.props(s.spark)}>
      <polyline points={pts} fill="none" stroke={up ? P.change[6] : P.change[0]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function TopList({ rows, inCard }: { rows: { key: string | number; zip?: string; label: string; pct: number; value: string; title?: string; disabled?: boolean; onPick: () => void; onHover?: () => void }[]; inCard?: boolean }) {
  return (
    <ol {...stylex.props(inCard ? s.cardList : s.list)}>
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" disabled={r.disabled} title={r.title} onClick={r.onPick} onPointerEnter={r.onHover} onFocus={r.onHover} {...stylex.props(s.row, !r.zip && s.row3)}>
            {r.zip ? <span {...stylex.props(s.zip)}>{r.zip}</span> : null}
            <span {...stylex.props(s.near)}>{r.label}</span>
            <span {...stylex.props(s.bar)}><i {...stylex.props(s.fill)} style={{ width: `${r.pct}%` }} /></span>
            <span {...stylex.props(s.n)}>{r.value}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function BlockRead({ blocks, kindOn, setKindOn, setMeasure, topOpen, setTopOpen, places }: {
  blocks: Blocks; kindOn: number | null; setKindOn: (k: number | null) => void; setMeasure: (m: Measure) => void;
  topOpen: boolean; setTopOpen: (f: (o: boolean) => boolean) => void; places: Places | undefined;
}) {
  if (blocks.form === "changed") {
    const cur = blocks.measure!;
    const line = blocks.trend?.find((x) => x.measure.cat === cur.cat)?.values ?? [];
    const a = line[0], b = line[line.length - 1];
    return (
      <>
        <p {...stylex.props(s.bCap)}>{msg.side_city_changed_cap({ from: blocks.from ?? "", year: blocks.year, label: cur.label })}</p>
        {a && b ? (
          <>
            <p {...stylex.props(s.bHead)}>{moved(cur.title, a, b, blocks.year - blocks.from!)}</p>
            <p {...stylex.props(s.bSub)}>{msg.side_city_changed_sub({ a: fmt(a), from: blocks.from ?? "", b: fmt(b), year: blocks.year })}</p>
          </>
        ) : null}
        <div role="radiogroup" aria-label={msg.side_city_lens_changed()} {...stylex.props(s.trends)}>
          {blocks.trend?.map((x) => {
            const p = pct(x.values[0]!, x.values[x.values.length - 1]!);
            const on = x.measure.cat === cur.cat;
            return (
              <button key={x.measure.cat} type="button" role="radio" aria-checked={on} onClick={() => setMeasure(x.measure)} {...stylex.props(s.trend, on && s.chipOn)}>
                <span>{x.measure.label}</span>
                <span {...stylex.props(s.trendV)}>{signed(p)}</span>
                <Sparkline values={x.values} up={p > 0} />
              </button>
            );
          })}
        </div>
      </>
    );
  }
  if (blocks.form === "signature") {
    return (
      <>
        <p {...stylex.props(s.bCap)}>{msg.side_city_sig_cap({ year: blocks.year })}</p>
        <p {...stylex.props(s.bHead)}>{msg.side_city_sig_head()}</p>
        <p {...stylex.props(s.bSub)}>{leaders(blocks.wins ?? [])}</p>
        <div role="group" aria-label={msg.side_city_sig_kinds()} {...stylex.props(s.kinds)}>
          {KINDS.map((k, i) => ({ k, i })).sort((a, b) => (blocks.wins?.[b.i] ?? 0) - (blocks.wins?.[a.i] ?? 0)).map(({ k, i }) => (
            <button key={k.id} type="button" aria-pressed={kindOn === i} onClick={() => setKindOn(kindOn === i ? null : i)} {...stylex.props(s.kind, kindOn === i && s.chipOn)}>
              <i {...stylex.props(s.swatch)} style={{ backgroundColor: KIND_COLORS[i] }} />
              {k.label}
              <span {...stylex.props(s.kindN)}>{fmt(blocks.wins?.[i] ?? 0)}</span>
            </button>
          ))}
        </div>
      </>
    );
  }
  const top = blocks.blocks.slice(0, ROWS);
  const max = top[0]?.n ?? 1;
  return (
    <>
      <p {...stylex.props(s.bCap)}>{msg.side_city_city_cap({ year: blocks.year })}</p>
      <p {...stylex.props(s.bHead)}>{msg.side_city_city_head({ n: fmt(blocks.blocks[0]?.n ?? 0), typical: fmt(blocks.median ?? 0) })}</p>
      <p {...stylex.props(s.bSub)}>{msg.side_city_city_sub({ total: fmt(blocks.total), blocks: fmt(blocks.blocks.length) })}</p>
      <button type="button" aria-expanded={topOpen} onClick={() => setTopOpen((o) => !o)} {...stylex.props(s.more)}>
        {msg.side_city_busiest()} <span aria-hidden="true">{topOpen ? "▴" : "▾"}</span>
      </button>
      {topOpen && places ? (
        <TopList rows={top.map((b, i) => {
          const at = placeOf(places, b.lon, b.lat);
          return { key: i, label: at.near, pct: (b.n / max) * 100, value: fmt(b.n), disabled: !at.zip, onPick: () => at.zip && dispatchEvent(new CustomEvent(RUN_EVENT, { detail: `311 requests in ${at.zip}` })) };
        })} />
      ) : null}
    </>
  );
}

export function Skyline({ boot, places, center, zoom, children }: {
  boot: Boot; places: Places | undefined; center: readonly [number, number]; zoom: number; children: ReactNode;
}) {
  const lenses = LENSES.filter((l) => boot.root.datasets[l.dataset]);
  const lensGlide = useGlide("div", true);
  const lensSlide = useSlide();
  const [lensId, setLens] = useState(lenses[0]?.id ?? "311");
  const lens: Lens = lenses.find((l) => l.id === lensId) ?? LENSES[0]!;
  const block = isBlockForm(lens.form) ? lens.form : null;
  const [measure, setMeasure] = useState<Measure>(MEASURES[0]!);
  const [kindOn, setKindOn] = useState<number | null>(null);
  const warm = (l: Lens) => { if (isBlockForm(l.form)) void blockRead(boot, l.form, MEASURES[0]!); else if (places) void skyRead(boot, places, l); };

  const loaded = useAsync(places && !block ? () => skyRead(boot, places, lens) : null, [!!places, lens.id]).data;
  const data = (!block && SKY.get(lens.id)) || loaded;
  const loadedB = useAsync(block ? () => blockRead(boot, block, measure) : null, [block, measure.cat]).data;
  const blocks = (block && BLOCKS.get(`${block}:${measure.cat}`)) || loadedB;
  const shown = blocks && blocks.form === block ? blocks : undefined;
  const pending = block ? !shown : !data || data.lens.id !== lens.id;
  const readBox = useRef<HTMLDivElement>(null);
  const heldH = useRef(0);
  useLayoutEffect(() => { if (!pending && readBox.current) heldH.current = readBox.current.offsetHeight; });

  const placed = useMemo(() => (shown?.blocks ?? []).map((b) => { const [x, y] = offsetOf(b.lon, b.lat, center, zoom); return { x, y }; }), [shown, center, zoom]);
  const grid = useMemo(() => {
    const g = new Map<string, number[]>();
    placed.forEach((p, i) => {
      const k = `${Math.floor(p.x / REACH)},${Math.floor(p.y / REACH)}`;
      const l = g.get(k);
      if (l) l.push(i); else g.set(k, [i]);
    });
    return g;
  }, [placed]);

  const [hotBlock, setHotBlock] = useState<{ i: number; x: number; y: number; flip: boolean } | null>(null);
  const hotB: Block | undefined = hotBlock ? shown?.blocks[hotBlock.i] : undefined;
  const hotPlace = useMemo(() => (hotB && places ? placeOf(places, hotB.lon, hotB.lat) : undefined), [hotB, places]);

  const plane = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const view = useRef({ ...HOME });

  const [roomy, setRoomy] = useState(false);
  const [shut, setShut] = useState(() => { try { return typeof localStorage !== "undefined" && localStorage.getItem(CARD_KEY) === "shut"; } catch { return false; } });
  const card = roomy && !shut && !block;
  const shutCard = (v: boolean) => {
    setShut(v);
    try { if (v) localStorage.setItem(CARD_KEY, "shut"); else localStorage.removeItem(CARD_KEY); } catch { /* storage off */ }
  };
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    const fit = () => setRoomy(el.clientWidth >= CARD_MIN_W && el.clientHeight >= CARD_MIN_H);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const home = useCallback((): View => {
    const w = scene.current?.clientWidth ?? 960, h = scene.current?.clientHeight ?? 800;
    return { ...HOME, zoom: HOME.zoom * clamp(w / 960, 0.5, 1) * (card ? CARD_ZOOM : 1), dy: w < 760 ? Math.round(h * 0.12) : 0, dx: card ? -Math.round(w * CARD_SHIFT) : 0 };
  }, [card]);

  const [topOpen, setTopOpen] = useState(false);
  const [hot, setHot] = useState<{ zip: string; x: number; y: number; flip: boolean } | null>(null);
  const paintMarks = useRef<(() => void) | null>(null);
  const settle = useRef(0);
  const draw = useCallback(() => {
    for (const el of [plane.current, floor.current]) if (el) el.style.transform = tiltOf(view.current);
    paintMarks.current?.();
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = ground.current?.firstElementChild as HTMLElement | null | undefined;
      if (el) el.style.opacity = el.style.opacity === "0.999" ? "0.998" : "0.999";
    }, MOTION_MS.fade * 4);
  }, []);
  useEffect(() => () => clearTimeout(settle.current), []);

  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    view.current = home();
    draw();
    let from: { x: number; y: number; v: View; id: number } | null = null;
    const down = (e: PointerEvent) => { if (e.button === 0 && !(e.target as HTMLElement).closest("[data-ui]")) from = { x: e.clientX, y: e.clientY, v: { ...view.current }, id: e.pointerId }; };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.abs(dx) + Math.abs(dy) > 3 && !el.hasPointerCapture(e.pointerId)) { el.setPointerCapture(e.pointerId); el.dataset.drag = ""; }
      view.current = { ...from.v, spin: from.v.spin + dx * 0.3, tilt: clamp(from.v.tilt - dy * 0.25, 0, 72) };
      draw();
    };
    const up = (e: PointerEvent) => { if (from && e.pointerId === from.id) { from = null; if (el.hasPointerCapture(e.pointerId)) setTimeout(() => delete el.dataset.drag, 0); } };
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-ui]") || sideways(e)) return;
      e.preventDefault();
      view.current = { ...view.current, zoom: clamp(view.current.zoom * Math.exp(-e.deltaY * 0.0015), 0.6, 2.4) };
      draw();
    };
    const reset = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-ui]")) { view.current = home(); draw(); } };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", reset);
    return () => {
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel); el.removeEventListener("dblclick", reset);
    };
  }, [draw, home]);

  useEffect(() => {
    const el = plane.current;
    if (!el || !data || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const first = !entered.current;
    entered.current = true;
    if (first)
      for (const p of [el, floor.current])
        p?.animate([{ transform: tiltOf({ ...view.current, tilt: 0, spin: 0 }) }, { transform: tiltOf(view.current) }], { duration: MOTION_MS.city, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "backwards" });
    const start = first ? MOTION_MS.city * 0.6 : 0;
    const marks = el.querySelectorAll<HTMLElement>("[data-beam], [data-mark]");
    marks.forEach((b, i) => b.animate(
      b.dataset.beam !== undefined ? [{ transform: "rotateX(-90deg) scaleY(0)" }, { transform: "rotateX(-90deg) scaleY(1)" }] : [{ scale: 0, opacity: 0 }, { scale: 1 }],
      { duration: MOTION_MS.rise, delay: start + (i / marks.length) * MOTION_MS.rise, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "backwards" },
    ));
  }, [data, shown]);

  const findBlock = (e: React.PointerEvent) => {
    const el = scene.current;
    if (!el || !shown || el.dataset.drag !== undefined) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const at = planeAt({ transform: tiltOf(view.current), w: r.width, h: r.height, d: PERSPECTIVE, ox: 0.5, oy: 0.55 }, x, y);
    let best = -1, bd = REACH * REACH;
    if (at) {
      const gx = Math.floor(at[0] / REACH), gy = Math.floor(at[1] / REACH);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const k of grid.get(`${gx + i},${gy + j}`) ?? []) {
            const p = placed[k]!, d = (p.x - at[0]) ** 2 + (p.y - at[1]) ** 2;
            if (d < bd && (kindOn === null || shown.blocks[k]!.kind === kindOn)) { bd = d; best = k; }
          }
    }
    setHotBlock(best < 0 ? null : { i: best, x, y, flip: x > r.width / 2 });
  };

  const ask = (zip: string) => { if (scene.current?.dataset.drag === undefined) dispatchEvent(new CustomEvent(RUN_EVENT, { detail: lens.ask(zip) })); };
  const askBlock = () => {
    if (!hotB || !hotPlace?.zip || scene.current?.dataset.drag !== undefined) return;
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: `${shown?.form === "changed" ? shown.measure?.noun ?? "311 requests" : "311 requests"} in ${hotPlace.zip}` }));
  };
  const hit = (zip: string) => {
    const pt = (e: React.PointerEvent) => {
      const r = scene.current?.getBoundingClientRect();
      if (r && scene.current?.dataset.drag === undefined) setHot({ zip, x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width / 2 });
    };
    return { onPointerEnter: pt, onPointerMove: pt, onPointerLeave: () => setHot(null), onClick: () => ask(zip) };
  };

  const max = data?.columns[0]?.count ?? 1;
  const min = data?.columns[data.columns.length - 1]?.count ?? 0;
  const per = data?.lens.form === "dots" ? perDot(data.total) : 1;
  const hotCol = hot ? data?.columns.find((c) => c.zip === hot.zip) : undefined;
  const rank = hotCol && data ? data.columns.indexOf(hotCol) + 1 : 0;
  const when = !data ? "" : data.period ? msg.side_city_when_census({ period: data.period }) : data.through ? msg.side_city_when_through({ through: data.through, year: data.year }) : String(data.year);
  const median = data?.columns[Math.floor(data.columns.length / 2)]?.count ?? 0;
  const cityRent = cityRentOf(boot);
  const zipN = data?.columns.length ?? 0;
  const rentV = money(cityRent?.v ?? median);

  const zipRows = data && !data.lens.money
    ? data.columns.slice(0, ROWS).map((c) => ({
        key: c.zip, zip: c.zip, label: shortName(c.near), pct: (c.count / max) * 100, value: valueOf(data, c.count),
        title: data.lens.ask(c.zip), onPick: () => ask(c.zip), onHover: () => setHot(null),
      }))
    : [];

  const tip = hotBlock && hotB && shown ? {
    x: hotBlock.x, y: hotBlock.y, flip: hotBlock.flip,
    head: `${hotPlace?.near ?? ""}${hotPlace?.zip ? ` · ${hotPlace.zip}` : ""}`,
    val: shown.form === "changed" ? msg.side_city_tip_changed({ was: fmt(hotB.was ?? 0), from: shown.from ?? "", n: fmt(hotB.n), year: shown.year })
      : shown.form === "signature" ? msg.side_city_tip_kind({ kind: KINDS[hotB.kind ?? 0]!.label, top: fmt(hotB.top ?? 0), n: fmt(hotB.n) })
      : msg.side_city_tip_requests({ n: hotB.n, year: shown.year }),
    sub: `${shown.form === "changed" && hotB.was ? `${signed(pct(hotB.was, hotB.n))} · ` : ""}${shown.form === "city" ? `${msg.side_city_tip_busiest({ rank: hotBlock.i + 1, n: fmt(shown.blocks.length) })} · ` : ""}${msg.side_city_tip_ask()}`,
  } : hot && hotCol && data ? {
    x: hot.x, y: hot.y, flip: hot.flip,
    head: `${hotCol.zip} · ${hotCol.near}`,
    val: data.lens.money ? msg.side_city_tip_rent({ money: money(hotCol.count) }) : mark311(msg.side_city_tip_count({ n: fmt(hotCol.count), noun: data.lens.noun })),
    sub: `${data.lens.money ? (hotCol.capped ? msg.side_city_tip_capped() : rank === 1 ? msg.side_city_tip_highest_zip() : msg.side_city_tip_highest({ rank, n: data.columns.length })) : (rank === 1 ? msg.side_city_tip_most_zip() : msg.side_city_tip_most({ rank, n: data.columns.length }))} · ${msg.side_city_tip_ask()}`,
  } : null;

  const keyWords = shown
    ? shown.form === "changed" ? msg.side_city_key_changed({ from: shown.from ?? "", year: shown.year })
      : shown.form === "signature" ? msg.side_city_key_signature({ year: shown.year })
      : msg.side_city_key_city({ towers: fmt(TOWERS), n: fmt(shown.blocks[0]?.n ?? 0) })
    : !data ? ""
    : data.lens.form === "dots" ? (per === 1 ? msg.side_city_key_each({ n: fmt(data.total), noun: data.lens.noun }) : msg.side_city_key_every({ per: fmt(per), noun: data.lens.noun }))
    : msg.side_city_key_rent({ min: money(min), max: money(max) });

  const mark = (c: Column) => {
    const m = hot ? (hot.zip === c.zip ? s.hot : s.dim) : null;
    if (data!.lens.form === "dots") {
      const n = Math.round(c.count / per);
      return (
        <>
          <span data-mark="" {...stylex.props(s.dots)}>
            {scatter(c.zip, n).map(([x, y], i) => (
              <i key={i} {...stylex.props(s.dot, data!.lens.id === "rats" ? s.dotRat : data!.lens.id === "crime" ? s.dotCrime : s.dotShot, m)} style={{ left: `${x}px`, top: `${y}px` }} />
            ))}
          </span>
          {n > 0 ? <i {...stylex.props(s.hit)} {...hit(c.zip)} /> : null}
        </>
      );
    }
    return <i data-mark="" {...stylex.props(s.tile, m)} style={{ opacity: 0.12 + 0.88 * (max > min ? (c.count - min) / (max - min) : 1) }} {...hit(c.zip)} />;
  };

  return (
    <div ref={scene} {...stylex.props(s.scene)} onPointerMove={shown ? findBlock : undefined} onPointerLeave={() => setHotBlock(null)} onClick={shown ? askBlock : undefined}>
      <div ref={floor} {...stylex.props(s.plane, s.floor)}><div ref={ground} {...stylex.props(s.ground)}>{children}</div></div>
      {shown ? <BlockCanvas blocks={shown} placed={placed} kindOn={kindOn} hot={hotBlock?.i ?? null} skip={shown.form === "city" ? TOWERS : 0} plane={plane} paintRef={paintMarks} /> : null}
      <div ref={plane} {...stylex.props(s.plane)} aria-hidden="true">
        {shown?.form === "city" ? shown.blocks.slice(0, TOWERS).map((b, i) => {
          const k = b.n / (shown.blocks[0]?.n || 1);
          const m = hotBlock && hotBlock.i < TOWERS ? (hotBlock.i === i ? s.hot : s.dim) : null;
          return (
            <span key={i} {...stylex.props(s.col)} style={{ left: `calc(50% + ${placed[i]!.x}px)`, top: `calc(50% + ${placed[i]!.y}px)` }}>
              <i {...stylex.props(s.foot, m)} style={{ opacity: 0.25 + 0.5 * k }} />
              <i data-beam="" {...stylex.props(s.beam)} style={{ height: `${Math.max(3, Math.round(k * TALL))}px` }}>
                <i {...stylex.props(s.line, m)} style={{ opacity: 0.35 + 0.65 * k }} />
              </i>
            </span>
          );
        }) : null}
        {data?.columns.map((c) => {
          const [dx, dy] = offsetOf(c.lon, c.lat, center, zoom);
          return <span key={c.zip} {...stylex.props(s.col)} style={{ left: `calc(50% + ${dx}px)`, top: `calc(50% + ${dy}px)` }}>{mark(c)}</span>;
        })}
      </div>

      {tip ? (
        <p role="status" {...stylex.props(s.tip, tip.flip && s.tipFlip)} style={{ left: `${tip.x}px`, top: `${tip.y}px` }}>
          <b {...stylex.props(s.tipH)}>{tip.head}</b>
          <span {...stylex.props(s.tipV)}>{tip.val}</span>
          <span {...stylex.props(s.tipS)}>{tip.sub}</span>
        </p>
      ) : null}

      <div data-ui="" {...stylex.props(s.top)}>
        {lenses.length > 1 ? (
          <div role="radiogroup" aria-label={msg.side_city_lenses()} {...lensGlide.on} ref={(el) => { lensGlide.on.ref(el); lensSlide.ref(el); }} {...stylex.props(s.lenses, lensGlide.box)}>
            {lensGlide.layer}
            {lensSlide.mark}
            {lenses.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={l.id === lens.id} data-glide=""
                onClick={() => { setHot(null); setHotBlock(null); setKindOn(null); setTopOpen(false); setLens(l.id); }}
                onPointerEnter={() => warm(l)} onFocus={() => warm(l)} {...stylex.props(s.lens, l.id === lens.id && s.lensOn)}>
                {l.label}
              </button>
            ))}
          </div>
        ) : null}
        <div ref={readBox} {...stylex.props(s.readBox)} style={pending && heldH.current ? { minHeight: `${heldH.current}px` } : undefined}>
          {shown ? <BlockRead blocks={shown} kindOn={kindOn} setKindOn={setKindOn} setMeasure={setMeasure} topOpen={topOpen} setTopOpen={setTopOpen} places={places} /> : null}
          {data && !block ? <p {...stylex.props(s.cap)}>{data.lens.money ? msg.side_city_cap_rent({ when }) : mark311(msg.side_city_cap({ noun: data.lens.noun, when }))}</p> : null}
          {data && !block && !card ? (
            <section aria-label={data.lens.money ? msg.side_city_rent_by_zip() : msg.side_city_by_zip({ noun: data.lens.noun })} {...stylex.props(s.read)}>
              <p {...stylex.props(s.readLine)}>
                <span {...stylex.props(s.readV)}>{data.lens.money ? rentV : fmt(data.total)}</span>{" "}
                {data.lens.money ? (cityRent ? msg.side_city_read_rent_city({ year: String(cityRent.year) }) : msg.side_city_read_rent({ n: zipN })) : msg.side_city_read_total({ n: zipN })}
              </p>
              {data.lens.money ? null : (
                <button type="button" aria-expanded={roomy ? false : topOpen} onClick={() => (roomy ? shutCard(false) : setTopOpen((o) => !o))} {...stylex.props(s.more)}>
                  {msg.side_city_most_zips()} <span aria-hidden="true">{topOpen ? "▴" : "▾"}</span>
                </button>
              )}
              {topOpen && !roomy && zipRows.length ? <TopList rows={zipRows} /> : null}
            </section>
          ) : null}
        </div>
      </div>

      {data && !block && card ? (
        <section data-ui="" aria-label={data.lens.money ? msg.side_city_rent_by_zip() : msg.side_city_by_zip({ noun: data.lens.noun })} {...stylex.props(s.card)}>
          <div {...stylex.props(s.cardHead)}>
            <h2 {...stylex.props(s.cardK)}>{data.lens.money ? (cityRent ? msg.side_city_card_rent_city() : msg.side_city_card_rent()) : msg.side_city_card_total()}</h2>
            <button type="button" onClick={() => shutCard(true)} aria-label={msg.side_city_hide_panel()} {...stylex.props(s.more)}>{msg.side_hide()}</button>
          </div>
          <p {...stylex.props(s.cardV)}>{data.lens.money ? rentV : fmt(data.total)}</p>
          <p {...stylex.props(s.readLine)}>
            {data.lens.money ? (cityRent ? msg.side_city_card_rent_line_city({ year: String(cityRent.year) }) : msg.side_city_card_rent_line({ n: zipN })) : mark311(msg.side_city_card_total_line({ noun: cap(data.lens.noun), n: zipN }))}
          </p>
          {zipRows.length ? <TopList rows={zipRows} inCard /> : null}
        </section>
      ) : null}

      {data || shown ? (
        <div data-ui="" {...stylex.props(s.key)}>
          <span {...stylex.props(s.keyRow)}>
            {shown?.form === "city" ? <><i {...stylex.props(s.keyTall)} /><i {...stylex.props(s.keyMid)} /><i {...stylex.props(s.keyLow)} /></> : null}
            <span>{mark311(keyWords)}</span>
          </span>
          <span {...stylex.props(s.hint)}>{msg.side_city_hint()}</span>
        </div>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  scene: { position: "absolute", inset: 0, overflow: "hidden", perspective: `${PERSPECTIVE}px`, backgroundColor: color.void, zIndex: 1, cursor: { default: "grab", ":active": "grabbing" }, touchAction: "none", userSelect: "none" },
  plane: { position: "absolute", inset: 0, pointerEvents: "none", transformStyle: "preserve-3d", transform: tiltOf(HOME), transformOrigin: "50% 55%" },
  ground: { position: "absolute", left: "-50%", top: "-50%", width: "200%", height: "200%", transform: "scale(0.5)", filter: "sepia(calc(1 - var(--bh-light))) hue-rotate(calc(165deg - 165deg * var(--bh-light))) saturate(calc(1.4 - 0.4 * var(--bh-light))) brightness(calc(0.85 + 0.15 * var(--bh-light)))" },
  floor: { transformStyle: "flat", pointerEvents: "none" },
  col: { position: "absolute", width: 0, height: 0, transformStyle: "preserve-3d" },
  hot: { filter: "brightness(calc(1.8 - 1.2 * var(--bh-light)))" },
  dim: { filter: "brightness(calc(0.35 + 1.4 * var(--bh-light))) saturate(calc(1 - 0.6 * var(--bh-light)))" },
  hit: { position: "absolute", left: "-9px", top: "-9px", width: "18px", height: "18px", borderRadius: "50%", cornerShape: "round", cursor: "pointer", pointerEvents: "auto" },
  dots: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  dot: { position: "absolute", width: "2px", height: "2px", marginLeft: "-1px", marginTop: "-1px", borderRadius: "50%", cornerShape: "round" },
  dotShot: { width: "4px", height: "4px", marginLeft: "-2px", marginTop: "-2px", backgroundColor: color.worse, boxShadow: `0 0 6px ${color.worse}` },
  dotCrime: { width: "3px", height: "3px", marginLeft: "-1.5px", marginTop: "-1.5px", backgroundColor: color.worse },
  dotRat: { width: "3px", height: "3px", marginLeft: "-1.5px", marginTop: "-1.5px", backgroundColor: color.typical },
  tile: { position: "absolute", left: "-9px", top: "-9px", width: "18px", height: "18px", backgroundColor: color.ice, outlineWidth: "1px", outlineStyle: "solid", outlineColor: color.void, cursor: "pointer", pointerEvents: "auto" },
  foot: { position: "absolute", left: "-1.5px", top: "-1.5px", width: "3px", height: "3px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.ice },
  beam: { position: "absolute", left: "-6px", bottom: 0, width: "12px", transformOrigin: "bottom center", transform: "rotateX(-90deg)", cursor: "pointer", pointerEvents: "auto" },
  line: { position: "absolute", left: "5px", top: 0, bottom: 0, width: "2px", pointerEvents: "none", backgroundImage: `linear-gradient(to top, transparent, ${color.ice})`, boxShadow: `0 0 6px ${color.ice}` },
  tip: { position: "absolute", zIndex: 3, margin: 0, transform: `translate(${space.s3}, -50%)`, display: "grid", rowGap: space.s1, paddingBlock: space.s2, paddingInline: space.s3, pointerEvents: "none", backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, whiteSpace: "nowrap" },
  tipFlip: { transform: `translate(calc(-100% - ${space.s3}), -50%)` },
  tipH: { fontSize: t.sm, fontWeight: t.w600, color: color.fg },
  tipV: { fontSize: t.sm, color: color.fg, fontVariantNumeric: "tabular-nums" },
  tipS: { fontSize: t.sm, color: color.fg3 },
  key: { position: "absolute", left: `calc(${space.s5} + ${space.s6})`, bottom: `calc(${space.s5} + ${space.s2})`, zIndex: 2, display: "grid", rowGap: space.s1, fontSize: t.sm, color: color.fg2, maxWidth: `calc(100% - 2 * (${space.s5} + ${space.s6}))`, marginInlineStart: `calc(-1 * ${space.s3})`, padding: space.s3, backgroundColor: color.void, cursor: "default" },
  keyRow: { display: "flex", alignItems: "flex-end", columnGap: space.s1 },
  keyTall: { width: "2px", height: "18px", backgroundColor: color.ice, marginInlineEnd: "1px" },
  keyMid: { width: "2px", height: "11px", backgroundColor: color.ice, opacity: 0.7, marginInlineEnd: "1px" },
  keyLow: { width: "2px", height: "5px", backgroundColor: color.ice, opacity: 0.45, marginInlineEnd: space.s2 },
  hint: { color: color.fg3 },
  top: { position: "absolute", left: `calc(${space.s5} + ${space.s6})`, top: space.s5, zIndex: 2, display: "grid", rowGap: space.s2, width: "fit-content", maxWidth: `calc(100% - 2 * (${space.s5} + ${space.s6}))`, marginInlineStart: `calc(-1 * ${space.s3})`, padding: space.s3, backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderRadius: shape.radiusMd, boxShadow: depth.float, cursor: "default" },
  lenses: { display: "flex", flexWrap: "wrap", justifySelf: "start", gap: "2px", padding: "4px", borderRadius: shape.radiusTrack, cornerShape: "round", backgroundColor: color.window, boxShadow: `inset 0 0 0 1px ${color.edge}` },
  lens: { position: "relative", paddingBlock: "5px", paddingInline: { default: "12px", [media.narrow]: space.s2 }, font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: { default: color.fg2, ":hover": color.fg }, backgroundColor: "transparent", borderRadius: shape.round, cornerShape: "round", borderWidth: 0, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  lensOn: { color: color.fg },
  cap: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg2, "::first-letter": { textTransform: "uppercase" } },
  bCap: { margin: 0, fontSize: t.xs, fontWeight: t.w500, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  bHead: { margin: 0, fontSize: t.xl, fontWeight: t.w600, lineHeight: t.lhTight, letterSpacing: t.trackTitle, color: color.fg, maxWidth: "34rem" },
  bSub: { margin: 0, fontSize: t.sm, color: color.fg2, maxWidth: "34rem" },
  trends: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 7.5rem))", columnGap: space.s1 },
  trend: { display: "grid", justifyItems: "start", rowGap: "2px", paddingBlock: space.s1, paddingInline: space.s2, font: "inherit", fontSize: t.xs, color: { default: color.fg3, ":hover": color.fg }, backgroundColor: "transparent", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, cursor: "pointer", textAlign: "start", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  trendV: { fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums" },
  spark: { display: "block", width: "100%", height: "20px" },
  kinds: { display: "flex", flexWrap: "wrap", gap: space.s1, maxWidth: "40rem" },
  kind: { display: "inline-flex", alignItems: "center", columnGap: space.s1, paddingBlock: space.s1, paddingInline: space.s2, font: "inherit", fontSize: t.sm, color: { default: color.fg2, ":hover": color.fg }, backgroundColor: "transparent", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  chipOn: { color: color.fg, borderColor: color.edge2, backgroundColor: color.select, boxShadow: depth.lift },
  kindN: { color: color.fg3, fontVariantNumeric: "tabular-nums" },
  swatch: { width: "8px", height: "8px", borderRadius: "50%", cornerShape: "round" },
  read: { display: "grid", justifyItems: "start", rowGap: space.s1 },
  readBox: { display: { default: "grid", ":empty": "none" }, rowGap: "inherit" },
  card: { position: "absolute", right: `calc(${space.s5} + ${space.s6})`, bottom: `calc(${space.s5} + ${space.s6})`, width: "18.5rem", zIndex: 2, display: "grid", rowGap: space.s1, paddingBlock: space.s3, paddingInline: space.s4, backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderRadius: shape.radiusMd, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, cursor: "default" },
  cardHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", columnGap: space.s3 },
  cardK: { margin: 0, fontSize: t.xs, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.fg3 },
  cardV: { margin: 0, fontSize: t.xl, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums" },
  cardList: { listStyle: "none", margin: 0, marginTop: space.s2, padding: 0, paddingTop: space.s2, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  readLine: { margin: 0, fontSize: t.sm, color: color.fg3 },
  readV: { fontSize: t.md, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums" },
  more: { justifySelf: "start", padding: 0, font: "inherit", fontSize: t.sm, color: { default: color.ice, ":hover": color.fg }, backgroundColor: "transparent", borderWidth: 0, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  list: { listStyle: "none", margin: 0, padding: space.s2, width: "min(20rem, 100%)", backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2 },
  row: { display: "grid", gridTemplateColumns: "3rem minmax(0,1fr) 2.5rem 3.5rem", alignItems: "center", columnGap: space.s2, width: "100%", minHeight: "28px", padding: 0, font: "inherit", fontSize: t.sm, color: { default: color.fg2, ":hover": color.fg }, backgroundColor: { default: "transparent", ":hover": color.raise }, borderWidth: 0, cursor: "pointer", textAlign: "start", fontVariantNumeric: "tabular-nums", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  row3: { gridTemplateColumns: "minmax(0,1fr) 2.5rem 3.5rem" },
  zip: { color: color.fg3 },
  near: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  bar: { position: "relative", height: "3px", backgroundColor: color.rule2 },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.ice },
  n: { textAlign: "end" },
});
