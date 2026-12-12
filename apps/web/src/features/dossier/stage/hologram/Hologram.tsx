// 3D building & sunlight hologram stage (ADRs 0022, 0023, 0025), lazy-loaded on its own chunk.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { hologram } from "@bludhaven/ui/tokens/hologram";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion, MOTION_MS, TURN_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { count } from "@bludhaven/schema/format";
import { footCellKey, type FootCell } from "@bludhaven/schema/footprints";
import { ZOOM_STEP } from "../panView";
import { pubJson } from "../../../../lib/pub";
import { buildScene, cellsAround, restOpen, ring, type LitFloor } from "./scene";
import { clock, floorsText, nyInstant, sideOf, stepAt, SUN_STEP, sunAt } from "./sun";
import { dobJobUrl, floorWords, lossWords, planLoss } from "./days";
import type { DaySummary, SunBrief } from "./sunwork";
import type { Anchors, Hit, Palette } from "./draw";
import { listOf, NY_DATE, sideWord } from "../../format";
import type { In } from "./loop";
import type { BriefMsg, Init, SunMsg } from "./worker";
import type { PlanNear } from "../../types";
import { localHref } from "../../../../lib/i18n";
import { m } from "../../../../paraglide/messages.js";
import { openPage } from "../../../../lib/instantLinks";
import { useScheme, type Scheme } from "../../../../lib/theme";

export interface HologramProps {
  bbl: string; lon: number; lat: number; floors: number | null; year: number | null; name: string; cells: string;
  onFloors: { cls: string; story: number }[]; open: number; onState: (ok: boolean) => void;
  sun?: { day: string; minute: number; plans: boolean } | null; planned?: PlanNear[];
  onSunDay?: (d: DaySummary) => void; brief?: string; briefSummer?: string; onBrief?: (b: SunBrief) => void;
  onTurned?: (turned: boolean) => void; reset?: number; zoom?: { n: number; by: number };
  mark?: string | null; markName?: string | null;
}

const MARKS = { dash: hologram.planDash, gap: hologram.hatchGap, width: hologram.hatchWidth };
const PALS: Record<Scheme, Palette> = { dark: { ...hologram.dark, marks: MARKS }, light: { ...hologram.light, marks: MARKS } };
const CLASS: Record<string, () => string> = { C: m.bld_3d_cls_c, B: m.bld_3d_cls_b, A: m.bld_3d_cls_a, I: m.bld_3d_cls_i };
const TURN_KEY = Math.PI / 12, WHEEL_ZOOM = 0.002, FT = 0.3048, CLICK_SLOP = 5;
const LABEL_RIGHT = 16, LABEL_W = 240, LABEL_TOP = 56, LABEL_TOP_PHONE = 88, LABEL_STEP = 62, LABEL_GAP = 24;
const PHONE_KEEP = new Set(["roof", "sun-roof", "sun-now", "plan"]);
const PHONE_Q = "(max-width: 899.98px)";
type At = "roof" | "f0" | "f1" | "base" | "plan" | null;
type Info = { top: number; floors: number; lit: LitFloor[] };
type Label = { key: string; head: string; sub: string; hot?: "danger" | "sun"; at: At };

const loadCells = (base: string, keys: [number, number][]) =>
  Promise.all(keys.map((k) => pubJson<FootCell>(`${base}${footCellKey(...k)}.json`).catch(() => null))).then((x) => x.filter((c): c is FootCell => !!c));
const planHead = (q: PlanNear) => m.bld_3d_planned({ stories: count(q.stories), ft: count(Math.round(q.heightM / FT)) });
const titleCase = (str: string) => str.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const floorHours = (fl: readonly (readonly number[])[]) => fl.map((f) => (f.reduce((a, v) => a + v, 0) * SUN_STEP) / 60);

function buildLabels(p: HologramProps, info: Info, sunOn: boolean, day: DaySummary | null, plan: PlanNear | undefined): Label[] {
  const planPart = (d: DaySummary | null): Label[] => {
    if (!plan) return [];
    const out: Label[] = [{
      key: "plan", at: "plan", head: planHead(plan),
      sub: [plan.address ? titleCase(plan.address) : null, plan.status === "permitted" ? m.bld_3d_permit() : m.bld_3d_approved()].filter(Boolean).join(" · "),
    }];
    if (!d?.kept) return out;
    const loss = planLoss(floorHours(d.floors), floorHours(d.kept));
    out.push(loss
      ? { key: "plan-loss", at: null, head: m.bld_3d_loss({ floor: floorWords(loss.floor), loss: lossWords(loss.lost) }), sub: m.bld_3d_loss_sub(), hot: "sun" }
      : { key: "plan-loss", at: null, head: m.bld_3d_noloss(), sub: m.bld_3d_on_day() });
    return out;
  };
  if (sunOn && day) {
    const sun = sunAt(nyInstant(day.day, p.sun!.minute), p.lat, p.lon);
    const up = sun.alt > 0, k = stepAt(day, p.sun!.minute);
    const inSun = k < 0 ? [] : day.floors.flatMap((f, i) => (f[k] ? [i + 1] : []));
    const where = sideOf(Math.sin(sun.az), Math.cos(sun.az));
    return [
      { key: "sun-roof", at: "roof", head: p.name, sub: up ? m.bld_3d_sun_up({ t: clock(p.sun!.minute), deg: Math.round((sun.alt * 180) / Math.PI), where: sideWord(where) }) : m.bld_3d_sun_down({ t: clock(p.sun!.minute) }) },
      {
        key: "sun-now", at: null, sub: up ? m.bld_3d_filled() : m.bld_3d_daylight(),
        head: !up ? m.bld_3d_no_sun() : !inSun.length ? m.bld_3d_no_sun_now() : inSun.length === day.floors.length && day.floors.length > 1 ? m.bld_3d_all_sun() : m.bld_3d_in_sun({ floors: floorsText(inSun) }),
        ...(inSun.length ? { hot: "sun" as const } : {}),
      },
      ...(day.kept ? planPart(day) : []),
    ];
  }
  const lit = info.lit.slice(0, 2);
  const { unplaced, sub: restSub } = restOpen(p.open, lit, info.lit);
  return [
    { key: "roof", at: "roof", head: p.name, sub: [m.bld_3d_roof({ m: Math.round(info.top) }), m.bld_3d_n_floors({ count: info.floors, n: count(info.floors) }), p.year ? String(p.year) : null].filter(Boolean).join(" · ") },
    ...lit.map((f, i): Label => ({
      key: `f${f.floor}`, at: i ? "f1" : "f0", head: m.bld_3d_floor({ f: f.floor }),
      sub: (f.n > 1 ? m.bld_3d_open_worst : m.bld_3d_open_cls)({ n: count(f.n), cls: CLASS[f.worst]?.() ?? m.bld_3d_cls_other({ c: f.worst }) }),
      ...(f.worst === "C" ? { hot: "danger" as const } : {}),
    })),
    ...(unplaced ? [{ key: "rest", at: "base" as const, head: unplaced === p.open ? m.bld_3d_open_n({ count: p.open, n: count(p.open) }) : m.bld_3d_more_open({ n: count(unplaced) }), sub: restSub }] : []),
    ...planPart(null),
  ];
}

export default function Hologram(p: HologramProps) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), notes = useRef<HTMLOListElement>(null);
  const lines = useRef<SVGPolylineElement[]>([]), dots = useRef<SVGCircleElement[]>([]), tag = useRef<HTMLSpanElement | null>(null);
  const send = useRef<((msg: In) => void) | null>(null), sunSend = useRef<((msg: SunMsg | BriefMsg) => void) | null>(null), briefSend = useRef<((msg: BriefMsg) => void) | null>(null);
  const width = useRef(0), ats = useRef<At[]>([]), lastA = useRef<Anchors | null>(null), at = useRef<[number, number]>([0, 0]);
  const picks = useRef(new Map<number, "hover" | "click">()), pickId = useRef(0), picked = useRef<(id: number, hit: Hit | null) => void>(() => {});
  const drag = useRef<{ x: number; moved: number } | null>(null), touches = useRef(new Map<number, [number, number]>()), spread = useRef(0);
  const outer = useRef<Promise<FootCell[]> | null>(null), sent = useRef(false), briefSent = useRef(false);
  const scheme = useScheme(), schemeAt = useRef(scheme);
  const daySink = useRef(p.onSunDay), briefSink = useRef(p.onBrief);
  const [info, setInfo] = useState<Info | null>(null), [day, setDay] = useState<DaySummary | null>(null);
  const [hover, setHover] = useState<Hit | null>(null), [turned, setTurned] = useState(false);
  const [tipAt, setTipAt] = useState<[number, number]>([0, 0]), [card, setCard] = useState<number | null>(null);

  useEffect(() => { daySink.current = p.onSunDay; briefSink.current = p.onBrief; });
  useEffect(() => { if (schemeAt.current !== scheme) { schemeAt.current = scheme; send.current?.({ t: "pal", pal: PALS[scheme] }); } }, [scheme]);
  useEffect(() => p.onTurned?.(turned), [turned]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p.reset) { send.current?.({ t: "reset" }); setTurned(false); } }, [p.reset]);
  const zoomBy = (by: number) => { send.current?.({ t: "zoom", by }); setTurned(true); };
  useEffect(() => { if (p.zoom?.n) zoomBy(p.zoom.by); }, [p.zoom?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = cv.current;
    if (!el || !info) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * WHEEL_ZOOM)); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps

  const placeTag = () => {
    const el = tag.current, q = lastA.current?.mark;
    if (!el) return;
    el.style.visibility = q ? "visible" : "hidden";
    if (q) el.style.transform = `translate(calc(${q[0]}px - 50%), calc(${q[1]}px - 100% - ${space.s2}))`;
  };
  const place = () => {
    placeTag();
    const a = lastA.current;
    if (!a) return;
    lines.current.forEach((l, i) => {
      const k = ats.current[i];
      const q = k === "roof" ? a.roof : k === "base" ? a.base : k === "f0" ? a.floors[0] : k === "f1" ? a.floors[1] : k === "plan" ? (a.plan ?? undefined) : undefined;
      const d = dots.current[i];
      if (!q) { l.setAttribute("points", ""); d?.setAttribute("r", "0"); return; }
      const x = width.current - LABEL_RIGHT - LABEL_W - 6, y = LABEL_TOP + i * LABEL_STEP + 9;
      l.setAttribute("points", `${q[0]},${q[1]} ${x - 28},${y} ${x},${y}`);
      d?.setAttribute("r", "2.5"); d?.setAttribute("cx", String(q[0])); d?.setAttribute("cy", String(q[1]));
    });
  };

  useEffect(() => {
    const el = box.current, canvas = cv.current;
    if (!el || !canvas) return;
    let dead = false, stop: (() => void) | null = null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const anchorsTo = (a: Anchors) => { lastA.current = a; place(); };
    const gotDay = (d: DaySummary) => { if (!dead) { setDay(d); daySink.current?.(d); } };
    const gotBrief = (b: SunBrief) => { if (!dead) briefSink.current?.(b); };
    const early = "transferControlToOffscreen" in canvas ? new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }) : null;
    if (early) stop = () => early.terminate();
    (async () => {
      const cells = await loadCells(p.cells, cellsAround(p.lon, p.lat));
      if (dead) return;
      const { width: w, height: h } = el.getBoundingClientRect();
      width.current = w;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const planned = (p.planned ?? []).map(({ heightM, stories, cell, rings }) => ({ heightM, stories, cell, rings }));
      const lot = { bbl: p.bbl, lon: p.lon, lat: p.lat, floors: p.floors, open: p.onFloors, planned };
      const ready = (x: Info | null) => { if (!dead) { setInfo(x); p.onState(!!x); } };
      if (early && "transferControlToOffscreen" in canvas) {
        const off = canvas.transferControlToOffscreen();
        early.onmessage = (e: MessageEvent<{ t: "anchors"; a: Anchors } | ({ t: "ready" } & Info) | { t: "none" } | { t: "sunday"; d: DaySummary } | { t: "brief"; b: SunBrief } | { t: "pick"; id: number; hit: Hit | null }>) => {
          const msg = e.data;
          if (msg.t === "anchors") anchorsTo(msg.a);
          else if (msg.t === "ready") ready({ top: msg.top, floors: msg.floors, lit: msg.lit });
          else if (msg.t === "sunday") gotDay(msg.d);
          else if (msg.t === "brief") gotBrief(msg.b);
          else if (msg.t === "pick") picked.current(msg.id, msg.hit);
          else ready(null);
        };
        early.onerror = () => ready(null);
        const init: Init = { t: "init", canvas: off, cells, pal: PALS[schemeAt.current], w, h, dpr, still, riseMs: MOTION_MS.rise, turnMs: TURN_MS, lot };
        early.postMessage(init, [off]);
        send.current = (msg) => early.postMessage(msg);
        sunSend.current = (msg) => early.postMessage(msg);
        let bw: Worker | null = null;
        briefSend.current = (msg) => {
          if (!bw) {
            bw = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
            bw.onmessage = (e: MessageEvent<{ t: string; b?: SunBrief }>) => { if (e.data.t === "brief" && e.data.b) gotBrief(e.data.b); };
            const { canvas: _, ...rest } = init;
            bw.postMessage(rest satisfies Init);
          }
          bw.postMessage(msg);
        };
        stop = () => { early.terminate(); bw?.terminate(); };
      } else {
        const [{ start }, { sunWork }] = await Promise.all([import("./loop"), import("./sunwork")]);
        if (dead) return;
        const scene = buildScene(cells, lot);
        if (!scene) return ready(null);
        let alive = true;
        const loop = start({ canvas, scene, pal: PALS[schemeAt.current], w, h, dpr, still, riseMs: MOTION_MS.rise, turnMs: TURN_MS, raf: (f) => alive && requestAnimationFrame(f), onAnchors: anchorsTo, onPick: (id, hit) => picked.current(id, hit) });
        send.current = loop;
        const work = sunWork(scene, cells, lot);
        let shown = "";
        sunSend.current = (msg) => {
          if (msg.t === "brief") { if (msg.outer) work.more(msg.outer); const b = work.brief(msg.day, msg.summer); if (b) gotBrief(b); return; }
          if ("off" in msg) { shown = ""; loop?.({ t: "layer", layer: null }); return; }
          if (msg.outer) work.more(msg.outer);
          if (`${msg.day}|${msg.plans}` !== shown) { const d = work.day(msg.day, msg.plans); if (!d) return; shown = `${msg.day}|${msg.plans}`; gotDay(d); }
          loop?.({ t: "layer", layer: work.layer(msg.minute) });
        };
        stop = () => { alive = false; };
        ready({ top: scene.top, floors: scene.floors, lit: scene.lit });
      }
      const io = new IntersectionObserver(([e]) => send.current?.({ t: "pause", on: !e?.isIntersecting }));
      io.observe(el);
      const vis = () => send.current?.({ t: "pause", on: document.hidden });
      document.addEventListener("visibilitychange", vis);
      const resize = () => {
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        width.current = r.width;
        const phone = matchMedia(PHONE_Q).matches;
        const top = notes.current && phone ? notes.current.offsetTop + notes.current.offsetHeight : 0;
        send.current?.({ t: "size", w: r.width, h: r.height, dpr, top, right: phone ? 0 : LABEL_W + LABEL_RIGHT + LABEL_GAP });
      };
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      if (notes.current) ro.observe(notes.current);
      const prev = stop;
      stop = () => { prev?.(); io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", vis); };
    })().catch(() => { if (!dead) p.onState(false); });
    return () => { dead = true; stop?.(); send.current = null; sunSend.current = null; };
  }, [p.bbl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (info) send.current?.({ t: "mark", bbl: p.mark ?? null }); }, [info, p.mark]);

  const sunDay = p.sun?.day, sunMin = p.sun?.minute, sunPlans = !!p.sun?.plans;
  useEffect(() => {
    if (!info) return;
    if (sunDay == null || sunMin == null) { sunSend.current?.({ t: "sun", off: true }); return; }
    let dead = false;
    outer.current ??= loadCells(p.cells, ring(p.lon, p.lat, 2, 2));
    void outer.current.then((cells) => {
      if (dead) return;
      const msg = { t: "sun", day: sunDay, minute: sunMin, plans: sunPlans } as const;
      sunSend.current?.(sent.current ? msg : { ...msg, outer: cells });
      sent.current = true;
    });
    return () => { dead = true; };
  }, [info, sunDay, sunMin, sunPlans]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!info || !p.brief) return;
    let dead = false;
    outer.current ??= loadCells(p.cells, ring(p.lon, p.lat, 2, 2));
    void outer.current.then((cells) => {
      if (dead) return;
      const msg = { t: "brief", day: p.brief!, ...(p.briefSummer ? { summer: p.briefSummer } : {}) } as const;
      if (briefSend.current) { briefSend.current(briefSent.current ? msg : { ...msg, outer: cells }); briefSent.current = true; return; }
      sunSend.current?.(sent.current ? msg : { ...msg, outer: cells });
      sent.current = true;
    });
    return () => { dead = true; };
  }, [info, p.brief]); // eslint-disable-line react-hooks/exhaustive-deps

  picked.current = (id, hit) => {
    const why = picks.current.get(id);
    picks.current.delete(id);
    if (why === "hover") { setHover(hit); setTipAt(at.current); }
    else if (why === "click") {
      if (hit?.k === "plan") setCard(hit.i);
      else if (hit?.k === "bldg" && !hit.target && hit.bbl) openPage(`/b/${hit.bbl}`);
      else setCard(null);
    }
  };
  const ask = (e: React.PointerEvent, why: "hover" | "click") => {
    const r = box.current?.getBoundingClientRect();
    if (!r || (why === "hover" && [...picks.current.values()].includes("hover"))) return;
    const id = ++pickId.current;
    picks.current.set(id, why);
    if (why === "hover") at.current = [e.clientX - r.left, e.clientY - r.top];
    send.current?.({ t: "pick", x: e.clientX - r.left, y: e.clientY - r.top, id, hover: why === "hover" });
  };
  const gap = () => { const [a, b] = [...touches.current.values()]; return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
  const onDown = (e: React.PointerEvent) => {
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size === 2) { spread.current = gap(); if (drag.current) drag.current.moved = CLICK_SLOP; }
    drag.current = { x: e.clientX, moved: drag.current?.moved ?? 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    send.current?.({ t: "hold", on: true });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) { if (e.pointerType === "mouse") ask(e, "hover"); return; }
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size >= 2) { const g = gap(); if (spread.current && g) zoomBy(g / spread.current); spread.current = g; return; }
    const dx = e.clientX - drag.current.x;
    drag.current.x = e.clientX; drag.current.moved += Math.abs(dx);
    if (drag.current.moved >= CLICK_SLOP && !turned) setTurned(true);
    send.current?.({ t: "turn", by: (dx / (box.current?.clientWidth || 1)) * Math.PI });
  };
  const onUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId); spread.current = 0;
    if (touches.current.size) { const [rest] = [...touches.current.values()]; if (drag.current && rest) drag.current.x = rest[0]; return; }
    if (drag.current && drag.current.moved < CLICK_SLOP && e.type === "pointerup") ask(e, "click");
    drag.current = null;
    send.current?.({ t: "hold", on: false });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "+" || e.key === "=" || e.key === "-") { e.preventDefault(); zoomBy(e.key === "-" ? 1 / ZOOM_STEP : ZOOM_STEP); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); send.current?.({ t: "turn", by: e.key === "ArrowLeft" ? -TURN_KEY : TURN_KEY }); setTurned(true); }
  };

  const sunOn = !!p.sun && !!day && day.day === p.sun.day;
  const plan = p.planned?.[0], open = card != null ? p.planned?.[card] : undefined;
  const clickable = hover?.k === "plan" || (hover?.k === "bldg" && !hover.target && !!hover.bbl);
  const labels = info ? buildLabels(p, info, sunOn, day, plan) : [];
  ats.current = labels.map((l) => l.at);
  const labelKey = labels.map((l) => l.key).join();
  useEffect(place, [labelKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const lit = info?.lit.slice(0, 2) ?? [];
  const summary = info
    ? sunOn
      ? m.bld_3d_sum_sun({ name: p.name, parts: labels.map((l) => m.bld_3d_sum_part({ head: l.head, sub: l.sub })).join(". ") })
      : `${(lit.length ? m.bld_3d_sum_model_lit : m.bld_3d_sum_model)({ name: p.name, top: Math.round(info.top), floors: info.floors, lit: listOf(lit.map((f) => String(f.floor))) })} ${m.bld_3d_sum_how()}`
    : "";

  return (
    <div ref={box} {...stylex.props(s.box, info && s.on)}>
      <canvas
        ref={cv} role="img" aria-label={summary} tabIndex={info ? 0 : -1}
        onKeyDown={onKey} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerLeave={() => { setHover(null); send.current?.({ t: "pick", x: -1, y: -1, id: ++pickId.current, hover: true }); }}
        {...stylex.props(s.cv, clickable && s.cvHot)}
      />
      <svg {...stylex.props(s.svg)} aria-hidden="true">
        {labels.map((l, i) => (
          <g key={l.key}>
            <polyline ref={(x) => { if (x) lines.current[i] = x; }} {...stylex.props(s.lead, l.hot === "danger" && s.leadHot, l.hot === "sun" && s.leadSun)} />
            <circle ref={(x) => { if (x) dots.current[i] = x; }} r="2.5" {...stylex.props(s.dot, l.hot === "danger" && s.dotHot, l.hot === "sun" && s.dotSun)} />
          </g>
        ))}
      </svg>
      <ol ref={notes} {...stylex.props(s.labels)}>
        {labels.map((l) =>
          l.key === "plan" && plan ? (
            <li key={l.key} {...stylex.props(s.label)}>
              <button type="button" aria-expanded={card === 0} onClick={() => setCard(card === 0 ? null : 0)} {...stylex.props(s.labelBtn)}>
                <b {...stylex.props(s.head, s.headLink)}>{l.head}</b><span>{l.sub}</span>
              </button>
            </li>
          ) : (
            <li key={l.key} aria-hidden="true" {...stylex.props(s.label, !PHONE_KEEP.has(l.key) && s.phoneOff)}>
              <b {...stylex.props(s.head, l.hot === "danger" && s.hot, l.hot === "sun" && s.sun)}>{l.head}</b><span>{l.sub}</span>
            </li>
          ),
        )}
      </ol>
      {clickable && !drag.current ? (
        <span aria-hidden="true" {...stylex.props(s.tip)} style={{ transform: tipAt[0] > width.current / 2 ? `translate(calc(${tipAt[0]}px - 100% - ${CLICK_SLOP * 4}px), ${tipAt[1]}px)` : `translate(${tipAt[0]}px, ${tipAt[1]}px)` }}>
          {hover?.k === "plan" ? m.bld_3d_tip_plan() : m.bld_3d_tip_open()}
        </span>
      ) : null}
      {p.mark && p.markName ? (
        <span aria-hidden="true" ref={(x) => { tag.current = x; placeTag(); }} {...stylex.props(s.tip, s.tag)}>{p.markName}</span>
      ) : null}
      {open ? <PlanCard q={open} day={sunOn && day.kept ? day : null} onClose={() => setCard(null)} /> : null}
    </div>
  );
}

function PlanCard({ q, day, onClose }: { q: PlanNear; day: DaySummary | null; onClose: () => void }) {
  const loss = day?.kept ? planLoss(floorHours(day.floors), floorHours(day.kept)) : null;
  const dob = dobJobUrl(q.job);
  return (
    <section aria-label={m.bld_3d_plan_aria()} {...stylex.props(s.card)}>
      <div {...stylex.props(s.cardHd)}>
        <b {...stylex.props(s.head)}>{planHead(q)}</b>
        <button type="button" aria-label={m.bld_3d_close()} onClick={onClose} {...stylex.props(s.close)}>×</button>
      </div>
      {q.address ? <span>{titleCase(q.address)}</span> : null}
      <span>{m.bld_3d_plan_dist({ m: count(q.distM), side: sideWord(q.side) })}</span>
      <span>{(q.status === "permitted" ? m.bld_3d_permit_on : m.bld_3d_approved_on)({ date: NY_DATE(`${q.since}T12:00:00Z`) })}</span>
      {day ? <span {...stylex.props(loss && s.sun)}>{loss ? m.bld_3d_card_loss({ floor: floorWords(loss.floor), loss: lossWords(loss.lost) }) : m.bld_3d_card_noloss()}</span> : null}
      <span {...stylex.props(s.cardNote)}>{m.bld_3d_job({ job: q.job })} {m.bld_3d_job_note()}</span>
      <span {...stylex.props(s.cardLinks)}>
        {q.bbl ? <a href={localHref(`/b/${q.bbl}`)} {...stylex.props(s.a)}>{m.bld_3d_lot_page()}</a> : null}
        {dob ? <a href={localHref(dob)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>{m.bld_3d_dob_record()}</a> : null}
      </span>
    </section>
  );
}

const s = stylex.create({
  box: { position: "absolute", inset: 0, opacity: 0, transitionProperty: "opacity", transitionDuration: motion.sheet, transitionTimingFunction: motion.easeOut, backgroundColor: color.void },
  on: { opacity: 1 },
  cv: { position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", touchAction: "pan-y", cursor: { default: "grab", ":active": "grabbing" }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` }, outlineOffset: "-2px" },
  cvHot: { cursor: { default: "pointer", ":active": "grabbing" } },
  svg: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", overflow: "visible", display: { default: null, [media.phone]: "none" } },
  lead: { fill: "none", stroke: color.fg3, strokeWidth: 1, opacity: 0.8 },
  leadHot: { stroke: color.danger },
  leadSun: { stroke: color.sun },
  dot: { fill: color.fg },
  dotHot: { fill: color.danger },
  dotSun: { fill: color.sun },
  labels: { position: "absolute", width: { default: `${LABEL_W}px`, [media.phone]: "auto" }, maxWidth: { default: null, [media.phone]: "62%" }, left: { default: null, [media.phone]: space.s3 }, right: { default: `${LABEL_RIGHT}px`, [media.phone]: "auto" }, top: { default: `${LABEL_TOP}px`, [media.phone]: `${LABEL_TOP_PHONE}px` }, margin: 0, listStyle: "none", display: { default: null, [media.phone]: "flex" }, flexDirection: { default: null, [media.phone]: "column" }, gap: { default: null, [media.phone]: space.s1 }, padding: { default: 0, [media.phone]: space.s2 }, backgroundColor: { default: null, [media.phone]: color.instrument }, pointerEvents: "none", fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  label: { height: { default: `${LABEL_STEP}px`, [media.phone]: "auto" }, display: "flex", flexDirection: "column" },
  phoneOff: { display: { default: "flex", [media.phone]: "none" } },
  labelBtn: { pointerEvents: "auto", display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", padding: 0, borderWidth: 0, backgroundColor: "transparent", font: "inherit", color: "inherit", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  headLink: { textDecoration: { default: "underline dotted", ":hover": "underline" }, textUnderlineOffset: space.s0 },
  card: { position: "absolute", left: { default: space.s4, [media.phone]: space.s2 }, right: { default: null, [media.phone]: space.s2 }, top: { default: space.s4, [media.phone]: space.s2 }, width: { default: `${LABEL_W}px`, [media.phone]: "auto" }, zIndex: 2, display: "flex", flexDirection: "column", gap: space.s1, padding: space.s3, backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: shape.border, borderStyle: "dashed", borderColor: color.edge2, fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  cardHd: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s2 },
  tip: { position: "absolute", left: space.s3, top: space.s3, pointerEvents: "none", whiteSpace: "nowrap", paddingBlock: space.s0, paddingInline: space.s2, backgroundColor: color.instrument, color: color.fg, fontSize: t.sm },
  tag: { left: 0, top: 0, visibility: "hidden" },
  cardNote: { color: color.fg3 },
  cardLinks: { display: "flex", gap: space.s3, flexWrap: "wrap" },
  close: { minWidth: space.s8, minHeight: space.s8, marginBlock: `calc(-1 * ${space.s2})`, marginRight: `calc(-1 * ${space.s2})`, borderWidth: 0, backgroundColor: "transparent", color: color.fg2, cursor: "pointer", font: "inherit", padding: 0, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  a: { color: color.ice, textDecoration: { default: "underline", ":hover": "underline" } },
  head: { color: color.fg, fontWeight: t.w600 },
  hot: { color: color.danger },
  sun: { color: color.sun },
});
