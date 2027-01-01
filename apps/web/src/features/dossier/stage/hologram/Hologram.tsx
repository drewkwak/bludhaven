// The building lifted out of the street map (ADR 0022): a hidden-line model of the lot's building and
// its block, which rises once and turns slowly for an eighth of a turn, with callouts for its height and the floors HPD
// recorded open violations on. Loaded on its own chunk after the page is idle; the drawing runs in a
// worker where the browser can hand it the canvas. In the sun view (ADR 0023) it stops turning and
// shows one moment of a day: walls in direct sun and the shadows on the ground.
import { ZOOM_STEP } from "../panView";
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
import { pubJson } from "../../../../lib/pub";
import { buildScene, cellsAround, restOpen, ring, type LitFloor } from "./scene";
import { clock, floorsText, nyInstant, sideOf, stepAt, SUN_STEP, sunAt } from "./sun";
import { dobJobUrl, floorWords, lossWords, planLoss } from "./days";
import type { DaySummary, SunBrief } from "./sunwork";
import type { Anchors, Hit, Palette } from "./draw";
import { NY_DATE } from "../../format";
import type { In } from "./loop";
import type { BriefMsg, Init, SunMsg } from "./worker";
import type { PlanNear } from "../../types";
import { localHref } from "../../../../lib/i18n";
import { m } from "../../../../paraglide/messages.js";
import { listOf } from "../../i18n";
import { sideWord } from "../../format";
import { openPage } from "../../../../lib/instantLinks";
import { useScheme, type Scheme } from "../../../../lib/theme";

export interface HologramProps {
  bbl: string;
  lon: number;
  lat: number;
  floors: number | null;
  year: number | null;
  name: string;
  cells: string;
  onFloors: { cls: string; story: number }[];
  open: number;
  /** Called once: true when the model is drawn, false when there is none to draw. */
  onState: (ok: boolean) => void;
  /** The sun view (ADR 0023): a day (YYYY-MM-DD, New York), a clock minute and whether the planned buildings stand, or null for the turning model. */
  sun?: { day: string; minute: number; plans: boolean } | null;
  /** Planned buildings that could shade this one (ADR 0025), nearest first. */
  planned?: PlanNear[];
  /** Each day the sun view works out, for the lanes and the table under the stage. */
  onSunDay?: (d: DaySummary) => void;
  /** The page's sunlight brief: this day is worked out once the model is up, without opening the sun view. */
  brief?: string;
  /** A summer day worked out with it, for the page's June figure. */
  briefSummer?: string;
  onBrief?: (b: SunBrief) => void;
  /** Told when the model has been turned by hand, and when it is back at its first view. */
  onTurned?: (turned: boolean) => void;
  /** Bumped by the page's Reset view button. */
  reset?: number;
  /** The page's + and − buttons: each new `n` zooms by `by`. */
  zoom?: { n: number; by: number };
  /** A lot pointed at in the page's lists (Most active nearby, On this block): drawn solid while it is. */
  mark?: string | null;
  /** The pointed-at lot's address, shown as a tag over it in the drawing. */
  markName?: string | null;
}

const MARKS = { dash: hologram.planDash, gap: hologram.hatchGap, width: hologram.hatchWidth };
const PALS: Record<Scheme, Palette> = { dark: { ...hologram.dark, marks: MARKS }, light: { ...hologram.light, marks: MARKS } };
const CLASS: Record<string, () => string> = { C: m.bld_3d_cls_c, B: m.bld_3d_cls_b, A: m.bld_3d_cls_a, I: m.bld_3d_cls_i };
const TURN_KEY = Math.PI / 12;
/** How much a wheel notch zooms: the street map's own rate. */
const WHEEL_ZOOM = 0.002;
type At = "roof" | "f0" | "f1" | "base" | "plan" | null;
type Info = { top: number; floors: number; lit: LitFloor[] };
type Label = { key: string; head: string; sub: string; hot?: "danger" | "sun"; at: At };

const loadCells = (base: string, keys: [number, number][]) =>
  Promise.all(keys.map((k) => pubJson<FootCell>(`${base}${footCellKey(...k)}.json`).catch(() => null))).then((x) =>
    x.filter((c): c is FootCell => !!c),
  );

export default function Hologram(p: HologramProps) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const lines = useRef<SVGPolylineElement[]>([]);
  const dots = useRef<SVGCircleElement[]>([]);
  const send = useRef<((m: In) => void) | null>(null);
  // The drawing starts in the theme on screen and is told when it changes (lib/theme).
  const scheme = useScheme();
  const schemeAt = useRef(scheme);
  useEffect(() => {
    if (schemeAt.current === scheme) return;
    schemeAt.current = scheme;
    send.current?.({ t: "pal", pal: PALS[scheme] });
  }, [scheme]);
  const sunSend = useRef<((m: SunMsg | BriefMsg) => void) | null>(null);
  /** Where the page's brief goes: a worker of its own beside the drawing's, so working it out never freezes the drawing (QA-147). */
  const briefSend = useRef<((m: BriefMsg) => void) | null>(null);
  const width = useRef(0);
  const notes = useRef<HTMLOListElement>(null);
  const ats = useRef<At[]>([]);
  const lastA = useRef<Anchors | null>(null);
  const tag = useRef<HTMLSpanElement | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [day, setDay] = useState<DaySummary | null>(null);
  // Click to open: what the pointer is over, and the planned building whose card is open.
  const [hover, setHover] = useState<Hit | null>(null);
  // Turned by hand: the page shows a Reset view button, and bumping `reset` brings back the first view.
  const [turned, setTurned] = useState(false);
  useEffect(() => p.onTurned?.(turned), [turned]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!p.reset) return;
    send.current?.({ t: "reset" });
    setTurned(false);
  }, [p.reset]);
  const zoomBy = (by: number) => {
    send.current?.({ t: "zoom", by });
    setTurned(true);
  };
  useEffect(() => {
    if (p.zoom?.n) zoomBy(p.zoom.by);
  }, [p.zoom?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // The wheel (or a trackpad pinch) zooms; it needs a listener that may cancel the page's scroll.
  useEffect(() => {
    const el = cv.current;
    if (!el || !info) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * WHEEL_ZOOM));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = useRef<[number, number]>([0, 0]);
  const [tipAt, setTipAt] = useState<[number, number]>([0, 0]);
  const [card, setCard] = useState<number | null>(null);
  const picks = useRef(new Map<number, "hover" | "click">());
  const pickId = useRef(0);
  const picked = useRef<(id: number, hit: Hit | null) => void>(() => {});
  const { onState } = p;
  const daySink = useRef(p.onSunDay);
  const briefSink = useRef(p.onBrief);
  useEffect(() => {
    daySink.current = p.onSunDay;
    briefSink.current = p.onBrief;
  });

  // Leader lines from each callout to its point on the model; a callout with no point has none.
  // The pointed-at lot's tag sits centered just above its roof; it hides when the lot isn't drawn.
  const placeTag = () => {
    const el = tag.current,
      q = lastA.current?.mark;
    if (!el) return;
    el.style.visibility = q ? "visible" : "hidden";
    if (q) el.style.transform = `translate(calc(${q[0]}px - 50%), calc(${q[1]}px - 100% - ${space.s2}))`;
  };
  const place = () => {
    placeTag();
    const a = lastA.current;
    if (!a) return;
    lines.current.forEach((l, i) => {
      const key = ats.current[i];
      const q =
        key === "roof"
          ? a.roof
          : key === "base"
            ? a.base
            : key === "f0"
              ? a.floors[0]
              : key === "f1"
                ? a.floors[1]
                : key === "plan"
                  ? (a.plan ?? undefined)
                  : undefined;
      const d = dots.current[i];
      if (!q) {
        l.setAttribute("points", "");
        d?.setAttribute("r", "0");
        return;
      }
      const x = width.current - LABEL_RIGHT - LABEL_W - 6,
        y = LABEL_TOP + i * LABEL_STEP + 9;
      l.setAttribute("points", `${q[0]},${q[1]} ${x - 28},${y} ${x},${y}`);
      d?.setAttribute("r", "2.5");
      d?.setAttribute("cx", String(q[0]));
      d?.setAttribute("cy", String(q[1]));
    });
  };

  useEffect(() => {
    const el = box.current,
      canvas = cv.current;
    if (!el || !canvas) return;
    let dead = false,
      stop: (() => void) | null = null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const anchorsTo = (a: Anchors) => {
      lastA.current = a;
      place();
    };
    const gotDay = (d: DaySummary) => {
      if (dead) return;
      setDay(d);
      daySink.current?.(d);
    };
    const gotBrief = (b: SunBrief) => {
      if (!dead) briefSink.current?.(b);
    };
    // The drawing's worker starts loading while the footprints download, not after (otherwise a
    // couple of seconds of the flat street map before the building rose).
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
      const ready = (x: Info | null) => {
        if (dead) return;
        setInfo(x);
        onState(!!x);
      };
      if (early && "transferControlToOffscreen" in canvas) {
        const wk = early;
        const off = canvas.transferControlToOffscreen();
        wk.onmessage = (
          e: MessageEvent<
            | { t: "anchors"; a: Anchors }
            | ({ t: "ready" } & Info)
            | { t: "none" }
            | { t: "sunday"; d: DaySummary }
            | { t: "brief"; b: SunBrief }
            | { t: "pick"; id: number; hit: Hit | null }
          >,
        ) => {
          const m = e.data;
          if (m.t === "anchors") anchorsTo(m.a);
          else if (m.t === "ready") ready({ top: m.top, floors: m.floors, lit: m.lit });
          else if (m.t === "sunday") gotDay(m.d);
          else if (m.t === "brief") gotBrief(m.b);
          else if (m.t === "pick") picked.current(m.id, m.hit);
          else ready(null);
        };
        wk.onerror = () => ready(null);
        const init: Init = {
          t: "init",
          canvas: off,
          cells,
          pal: PALS[schemeAt.current],
          w,
          h,
          dpr,
          still,
          riseMs: MOTION_MS.rise,
          turnMs: TURN_MS,
          lot,
        };
        wk.postMessage(init, [off]);
        send.current = (m) => wk.postMessage(m);
        sunSend.current = (m) => wk.postMessage(m);
        let bw: Worker | null = null;
        briefSend.current = (m) => {
          if (!bw) {
            bw = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
            bw.onmessage = (e: MessageEvent<{ t: string; b?: SunBrief }>) => {
              if (e.data.t === "brief" && e.data.b) gotBrief(e.data.b);
            };
            const { canvas: _, ...rest } = init;
            bw.postMessage(rest satisfies Init);
          }
          bw.postMessage(m);
        };
        stop = () => {
          wk.terminate();
          bw?.terminate();
        };
      } else {
        const [{ start }, { sunWork }] = await Promise.all([import("./loop"), import("./sunwork")]);
        if (dead) return;
        const scene = buildScene(cells, lot);
        if (!scene) return ready(null);
        let alive = true;
        const loop = start({
          canvas,
          scene,
          pal: PALS[schemeAt.current],
          w,
          h,
          dpr,
          still,
          riseMs: MOTION_MS.rise,
          turnMs: TURN_MS,
          raf: (f) => alive && requestAnimationFrame(f),
          onAnchors: anchorsTo,
          onPick: (id, hit) => picked.current(id, hit),
        });
        send.current = loop;
        const work = sunWork(scene, cells, lot);
        let shown = "";
        sunSend.current = (m) => {
          if (m.t === "brief") {
            if (m.outer) work.more(m.outer);
            const b = work.brief(m.day, m.summer);
            if (b) gotBrief(b);
            return;
          }
          if ("off" in m) {
            shown = "";
            loop?.({ t: "layer", layer: null });
            return;
          }
          if (m.outer) work.more(m.outer);
          if (`${m.day}|${m.plans}` !== shown) {
            const d = work.day(m.day, m.plans);
            if (!d) return;
            shown = `${m.day}|${m.plans}`;
            gotDay(d);
          }
          loop?.({ t: "layer", layer: work.layer(m.minute) });
        };
        stop = () => {
          alive = false;
        };
        ready({ top: scene.top, floors: scene.floors, lit: scene.lit });
      }
      // Draw only on screen and in a visible tab; follow the stage's size.
      const io = new IntersectionObserver(([e]) => send.current?.({ t: "pause", on: !e?.isIntersecting }));
      io.observe(el);
      const vis = () => send.current?.({ t: "pause", on: document.hidden });
      document.addEventListener("visibilitychange", vis);
      // On a phone the notes sit over the top of the stage with no leader lines: the model is drawn
      // under them, so a tall building never runs behind them (QA-161).
      const resize = () => {
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        width.current = r.width;
        const n = notes.current;
        const phone = matchMedia(PHONE_Q).matches;
        const top = n && phone ? n.offsetTop + n.offsetHeight : 0;
        // On a wider stage the callouts stand in a column on the right: the model is centred in what is
        // left, so a tower's lines never run under them (the loop caps this at 40% of the width).
        const right = phone ? 0 : LABEL_W + LABEL_RIGHT + LABEL_GAP;
        send.current?.({ t: "size", w: r.width, h: r.height, dpr, top, right });
      };
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      if (notes.current) ro.observe(notes.current);
      const prev = stop;
      stop = () => {
        prev?.();
        io.disconnect();
        ro.disconnect();
        document.removeEventListener("visibilitychange", vis);
      };
    })().catch(() => {
      if (!dead) onState(false);
    });
    return () => {
      dead = true;
      stop?.();
      send.current = null;
      sunSend.current = null;
    };
    // The lot is fixed for the page's life; a new lot mounts a new view.
  }, [p.bbl]); // eslint-disable-line react-hooks/exhaustive-deps

  // A row pointed at in the page's lists lights its lot here; nothing when it is out of view.
  useEffect(() => {
    if (info) send.current?.({ t: "mark", bbl: p.mark ?? null });
  }, [info, p.mark]);

  // The sun view: the wider ring of cells is fetched the first time it opens, then each change of
  // day or minute goes to the worker.
  const outer = useRef<Promise<FootCell[]> | null>(null);
  const sent = useRef(false);
  const sunDay = p.sun?.day,
    sunMin = p.sun?.minute,
    sunPlans = !!p.sun?.plans;
  useEffect(() => {
    if (!info) return;
    if (sunDay == null || sunMin == null) {
      sunSend.current?.({ t: "sun", off: true });
      return;
    }
    let dead = false;
    outer.current ??= loadCells(p.cells, ring(p.lon, p.lat, 2, 2));
    void outer.current.then((cells) => {
      if (dead) return;
      const m = { t: "sun", day: sunDay, minute: sunMin, plans: sunPlans } as const;
      sunSend.current?.(sent.current ? m : { ...m, outer: cells });
      sent.current = true;
    });
    return () => {
      dead = true;
    };
  }, [info, sunDay, sunMin, sunPlans]); // eslint-disable-line react-hooks/exhaustive-deps

  // The brief: once the model is up, the same wider ring, and one day worked out for the page.
  const briefDay = p.brief;
  const briefSent = useRef(false);
  useEffect(() => {
    if (!info || !briefDay) return;
    let dead = false;
    outer.current ??= loadCells(p.cells, ring(p.lon, p.lat, 2, 2));
    void outer.current.then((cells) => {
      if (dead) return;
      const m = { t: "brief", day: briefDay, ...(p.briefSummer ? { summer: p.briefSummer } : {}) } as const;
      if (briefSend.current) {
        briefSend.current(briefSent.current ? m : { ...m, outer: cells });
        briefSent.current = true;
        return;
      }
      sunSend.current?.(sent.current ? m : { ...m, outer: cells });
      sent.current = true;
    });
    return () => {
      dead = true;
    };
  }, [info, briefDay]); // eslint-disable-line react-hooks/exhaustive-deps

  // What the pointer lands on comes back from the drawing: a hover traces it, a click opens it.
  picked.current = (id, hit) => {
    const why = picks.current.get(id);
    picks.current.delete(id);
    if (why === "hover") {
      setHover(hit);
      setTipAt(at.current);
    }
    else if (why === "click") {
      if (hit?.k === "plan") setCard(hit.i);
      else if (hit?.k === "bldg" && !hit.target && hit.bbl) openPage(`/b/${hit.bbl}`);
      else setCard(null);
    }
  };
  const ask = (e: React.PointerEvent, why: "hover" | "click") => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    // One hover in flight at a time; the next move asks again.
    if (why === "hover" && [...picks.current.values()].includes("hover")) return;
    const id = ++pickId.current;
    picks.current.set(id, why);
    if (why === "hover") at.current = [e.clientX - r.left, e.clientY - r.top];
    send.current?.({ t: "pick", x: e.clientX - r.left, y: e.clientY - r.top, id, hover: why === "hover" });
  };
  const onLeave = () => {
    setHover(null);
    send.current?.({ t: "pick", x: -1, y: -1, id: ++pickId.current, hover: true });
  };

  // Drag to turn: a full stage width is half a turn. A press that barely moves is a click.
  // Two fingers pinch to zoom instead.
  const drag = useRef<{ x: number; moved: number } | null>(null);
  const touches = useRef(new Map<number, [number, number]>());
  const spread = useRef(0);
  const gap = () => {
    const [a, b] = [...touches.current.values()];
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  };
  const onDown = (e: React.PointerEvent) => {
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size === 2) {
      spread.current = gap();
      // A pinch is not a click on whatever the first finger landed on.
      if (drag.current) drag.current.moved = CLICK_SLOP;
    }
    drag.current = { x: e.clientX, moved: drag.current?.moved ?? 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    send.current?.({ t: "hold", on: true });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) {
      if (e.pointerType === "mouse") ask(e, "hover");
      return;
    }
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size >= 2) {
      const g = gap();
      if (spread.current && g) zoomBy(g / spread.current);
      spread.current = g;
      return;
    }
    const dx = e.clientX - drag.current.x;
    drag.current.x = e.clientX;
    drag.current.moved += Math.abs(dx);
    if (drag.current.moved >= CLICK_SLOP && !turned) setTurned(true);
    send.current?.({ t: "turn", by: (dx / (box.current?.clientWidth || 1)) * Math.PI });
  };
  const onUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    spread.current = 0;
    if (touches.current.size) {
      // One finger still down after a pinch: it goes on turning from where it is.
      const [rest] = [...touches.current.values()];
      if (drag.current && rest) drag.current.x = rest[0];
      return;
    }
    if (drag.current && drag.current.moved < CLICK_SLOP && e.type === "pointerup") ask(e, "click");
    drag.current = null;
    send.current?.({ t: "hold", on: false });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "+" || e.key === "=" || e.key === "-") {
      e.preventDefault();
      zoomBy(e.key === "-" ? 1 / ZOOM_STEP : ZOOM_STEP);
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      send.current?.({ t: "turn", by: e.key === "ArrowLeft" ? -TURN_KEY : TURN_KEY });
      setTurned(true);
    }
  };

  const sunOn = !!p.sun && !!day && day.day === p.sun.day;
  const plan = p.planned?.[0];
  const open = card != null ? p.planned?.[card] : undefined;
  const clickable = hover?.k === "plan" || (hover?.k === "bldg" && !hover.target && !!hover.bbl);
  const labels: Label[] = !info
    ? []
    : sunOn
      ? [...sunLabels(p.name, day, p.sun!.minute, p.lat, p.lon), ...(day.kept && plan ? planLabels(plan, day) : [])]
      : [...plainLabels(p, info), ...(plan ? planLabels(plan, null) : [])];
  ats.current = labels.map((l) => l.at);
  // New callouts take their leader lines from the last drawn frame.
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
        ref={cv}
        role="img"
        aria-label={summary}
        tabIndex={info ? 0 : -1}
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onLeave}
        {...stylex.props(s.cv, clickable && s.cvHot)}
      />
      <svg {...stylex.props(s.svg)} aria-hidden="true">
        {labels.map((l, i) => (
          <g key={l.key}>
            <polyline
              ref={(x) => {
                if (x) lines.current[i] = x;
              }}
              {...stylex.props(s.lead, l.hot === "danger" && s.leadHot, l.hot === "sun" && s.leadSun)}
            />
            <circle
              ref={(x) => {
                if (x) dots.current[i] = x;
              }}
              r="2.5"
              {...stylex.props(s.dot, l.hot === "danger" && s.dotHot, l.hot === "sun" && s.dotSun)}
            />
          </g>
        ))}
      </svg>
      <ol ref={notes} {...stylex.props(s.labels)}>
        {labels.map((l) =>
          l.key === "plan" && plan ? (
            <li key={l.key} {...stylex.props(s.label)}>
              <button type="button" aria-expanded={card === 0} onClick={() => setCard(card === 0 ? null : 0)} {...stylex.props(s.labelBtn)}>
                <b {...stylex.props(s.head, s.headLink)}>{l.head}</b>
                <span>{l.sub}</span>
              </button>
            </li>
          ) : (
            <li key={l.key} aria-hidden="true" {...stylex.props(s.label, !PHONE_KEEP.has(l.key) && s.phoneOff)}>
              <b {...stylex.props(s.head, l.hot === "danger" && s.hot, l.hot === "sun" && s.sun)}>{l.head}</b>
              <span>{l.sub}</span>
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
        <span
          aria-hidden="true"
          ref={(x) => {
            tag.current = x;
            placeTag();
          }}
          {...stylex.props(s.tip, s.tag)}
        >
          {p.markName}
        </span>
      ) : null}
      {open ? <PlanCard q={open} day={sunOn && day.kept ? day : null} onClose={() => setCard(null)} /> : null}
    </div>
  );
}

/**
 * A planned building's card, opened by clicking it or its callout: what DOB has on file, what it
 * would take in sun, and where to read more. Owner and filer names are left to the lot's own page and
 * DOB's record (ADR 0025 publishes none).
 */
function PlanCard({ q, day, onClose }: { q: PlanNear; day: DaySummary | null; onClose: () => void }) {
  const rows = (fl: readonly (readonly number[])[]) => fl.map((f) => (f.reduce((a, v) => a + v, 0) * SUN_STEP) / 60);
  const loss = day?.kept ? planLoss(rows(day.floors), rows(day.kept)) : null;
  const dob = dobJobUrl(q.job);
  return (
    <section aria-label={m.bld_3d_plan_aria()} {...stylex.props(s.card)}>
      <div {...stylex.props(s.cardHd)}>
        <b {...stylex.props(s.head)}>{planHead(q)}</b>
        <button type="button" aria-label={m.bld_3d_close()} onClick={onClose} {...stylex.props(s.close)}>×</button>
      </div>
      {q.address ? <span>{titleCase(q.address)}</span> : null}
      <span>
        {m.bld_3d_plan_dist({ m: count(q.distM), side: sideWord(q.side) })}
      </span>
      <span>
        {q.status === "permitted" ? m.bld_3d_permit_on({ date: NY_DATE(`${q.since}T12:00:00Z`) }) : m.bld_3d_approved_on({ date: NY_DATE(`${q.since}T12:00:00Z`) })}
      </span>
      {day ? <span {...stylex.props(loss && s.sun)}>{loss ? m.bld_3d_card_loss({ floor: floorWords(loss.floor), loss: lossWords(loss.lost) }) : m.bld_3d_card_noloss()}</span> : null}
      <span {...stylex.props(s.cardNote)}>{m.bld_3d_job({ job: q.job })} {m.bld_3d_job_note()}</span>
      <span {...stylex.props(s.cardLinks)}>
        {q.bbl ? <a href={localHref(`/b/${q.bbl}`)} {...stylex.props(s.a)}>{m.bld_3d_lot_page()}</a> : null}
        {dob ? <a href={localHref(dob)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>{m.bld_3d_dob_record()}</a> : null}
      </span>
    </section>
  );
}

function plainLabels(p: HologramProps, info: Info): Label[] {
  const lit = info.lit.slice(0, 2);
  const { unplaced, sub: restSub } = restOpen(p.open, lit, info.lit);
  return [
    {
      key: "roof",
      at: "roof",
      head: p.name,
      sub: [
        m.bld_3d_roof({ m: Math.round(info.top) }),
        m.bld_3d_n_floors({ count: info.floors, n: count(info.floors) }),
        p.year ? String(p.year) : null,
      ]
        .filter(Boolean)
        .join(" · "),
    },
    ...lit.map(
      (f, i): Label => ({
        key: `f${f.floor}`,
        at: i ? "f1" : "f0",
        head: m.bld_3d_floor({ f: f.floor }),
        sub: (f.n > 1 ? m.bld_3d_open_worst : m.bld_3d_open_cls)({ n: count(f.n), cls: CLASS[f.worst]?.() ?? m.bld_3d_cls_other({ c: f.worst }) }),
        ...(f.worst === "C" ? { hot: "danger" as const } : {}),
      }),
    ),
    // Violations no floor holds; when every one sits on a floor, the floor callouts already say it.
    ...(unplaced
      ? [
          {
            key: "rest",
            at: "base" as const,
            head:
              unplaced === p.open
                ? m.bld_3d_open_n({ count: p.open, n: count(p.open) })
                : m.bld_3d_more_open({ n: count(unplaced) }),
            sub: restSub,
          },
        ]
      : []),
  ];
}

const FT = 0.3048;
/** The nearest planned building (ADR 0025), and in the sun view the most sun it takes from a floor that day. */
function planLabels(q: PlanNear, d: DaySummary | null): Label[] {
  const out: Label[] = [
    {
      key: "plan",
      at: "plan",
      head: planHead(q),
      sub: [q.address ? titleCase(q.address) : null, q.status === "permitted" ? m.bld_3d_permit() : m.bld_3d_approved()]
        .filter(Boolean)
        .join(" · "),
    },
  ];
  if (!d?.kept) return out;
  const rows = (fl: readonly (readonly number[])[]) => fl.map((f) => (f.reduce((a, v) => a + v, 0) * SUN_STEP) / 60);
  const loss = planLoss(rows(d.floors), rows(d.kept));
  out.push(
    loss
      ? { key: "plan-loss", at: null, head: m.bld_3d_loss({ floor: floorWords(loss.floor), loss: lossWords(loss.lost) }), sub: m.bld_3d_loss_sub(), hot: "sun" }
      : { key: "plan-loss", at: null, head: m.bld_3d_noloss(), sub: m.bld_3d_on_day() },
  );
  return out;
}
const planHead = (q: PlanNear) => m.bld_3d_planned({ stories: count(q.stories), ft: count(Math.round(q.heightM / FT)) });
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

function sunLabels(name: string, d: DaySummary, minute: number, lat: number, lon: number): Label[] {
  const s = sunAt(nyInstant(d.day, minute), lat, lon);
  const up = s.alt > 0;
  const k = stepAt(d, minute);
  const inSun = k < 0 ? [] : d.floors.flatMap((f, i) => (f[k] ? [i + 1] : []));
  const where = sideOf(Math.sin(s.az), Math.cos(s.az));
  return [
    {
      key: "sun-roof",
      at: "roof",
      head: name,
      sub: up ? m.bld_3d_sun_up({ t: clock(minute), deg: Math.round((s.alt * 180) / Math.PI), where: sideWord(where) }) : m.bld_3d_sun_down({ t: clock(minute) }),
    },
    {
      key: "sun-now",
      at: null,
      head: !up
        ? m.bld_3d_no_sun()
        : !inSun.length
          ? m.bld_3d_no_sun_now()
          : inSun.length === d.floors.length && d.floors.length > 1
            ? m.bld_3d_all_sun()
            : m.bld_3d_in_sun({ floors: floorsText(inSun) }),
      sub: up ? m.bld_3d_filled() : m.bld_3d_daylight(),
      ...(inSun.length ? { hot: "sun" as const } : {}),
    },
  ];
}

/** The callouts a phone keeps, over the drawing with no leader lines: the building, and the sun on it now. */
const PHONE_KEEP = new Set(["roof", "sun-roof", "sun-now", "plan"]);

/** media.phone's query, for script. */
const PHONE_Q = "(max-width: 899.98px)";

/** Pixels a press may move and still count as a click, not a turn. */
const CLICK_SLOP = 5;

// The callout column: its place on the stage, in px, where the leader lines meet it.
const LABEL_RIGHT = 16;
const LABEL_W = 240;
const LABEL_TOP = 56;
// On a phone the notes sit under the view switch and Expand, which share the stage's top-right corner.
const LABEL_TOP_PHONE = 88;
const LABEL_STEP = 62;
const LABEL_GAP = 24;

const s = stylex.create({
  box: {
    position: "absolute",
    inset: 0,
    opacity: 0,
    transitionProperty: "opacity",
    transitionDuration: motion.sheet,
    transitionTimingFunction: motion.easeOut,
    backgroundColor: color.void,
  },
  on: { opacity: 1 },
  cv: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    display: "block",
    touchAction: "pan-y",
    cursor: { default: "grab", ":active": "grabbing" },
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: "-2px",
  },
  cvHot: { cursor: { default: "pointer", ":active": "grabbing" } },
  svg: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", overflow: "visible", display: { default: null, [media.phone]: "none" } },
  lead: { fill: "none", stroke: color.fg3, strokeWidth: 1, opacity: 0.8 },
  leadHot: { stroke: color.danger },
  leadSun: { stroke: color.sun },
  dot: { fill: color.fg },
  dotHot: { fill: color.danger },
  dotSun: { fill: color.sun },
  labels: {
    position: "absolute",
    width: { default: `${LABEL_W}px`, [media.phone]: "auto" },
    maxWidth: { default: null, [media.phone]: "62%" },
    left: { default: null, [media.phone]: space.s3 },
    right: { default: `${LABEL_RIGHT}px`, [media.phone]: "auto" },
    top: { default: `${LABEL_TOP}px`, [media.phone]: `${LABEL_TOP_PHONE}px` },
    margin: 0,
    listStyle: "none",
    display: { default: null, [media.phone]: "flex" },
    flexDirection: { default: null, [media.phone]: "column" },
    gap: { default: null, [media.phone]: space.s1 },
    padding: { default: 0, [media.phone]: space.s2 },
    backgroundColor: { default: null, [media.phone]: color.instrument },
    pointerEvents: "none",
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  label: { height: { default: `${LABEL_STEP}px`, [media.phone]: "auto" }, display: "flex", flexDirection: "column" },
  phoneOff: { display: { default: "flex", [media.phone]: "none" } },
  labelBtn: {
    pointerEvents: "auto",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    textAlign: "left",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    font: "inherit",
    color: "inherit",
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
  headLink: { textDecoration: { default: "underline dotted", [media.hover]: { default: "underline dotted", ":hover": "underline" } }, textUnderlineOffset: space.s0 },
  card: {
    position: "absolute",
    left: { default: space.s4, [media.phone]: space.s2 },
    right: { default: null, [media.phone]: space.s2 },
    top: { default: space.s4, [media.phone]: space.s2 },
    width: { default: `${LABEL_W}px`, [media.phone]: "auto" },
    zIndex: 2,
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
    padding: space.s3,
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: shape.border,
    borderStyle: "dashed",
    borderColor: color.edge2,
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  cardHd: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s2 },
  tip: {
    position: "absolute",
    left: space.s3,
    top: space.s3,
    pointerEvents: "none",
    whiteSpace: "nowrap",
    paddingBlock: space.s0,
    paddingInline: space.s2,
    backgroundColor: color.instrument,
    color: color.fg,
    fontSize: t.sm,
  },
  tag: { left: 0, top: 0, visibility: "hidden" },
  cardNote: { color: color.fg3 },
  cardLinks: { display: "flex", gap: space.s3, flexWrap: "wrap" },
  close: { minWidth: space.s8, minHeight: space.s8, marginBlock: `calc(-1 * ${space.s2})`, marginRight: `calc(-1 * ${space.s2})`, borderWidth: 0, backgroundColor: "transparent", color: color.fg2, cursor: "pointer", font: "inherit", padding: 0, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  a: { color: color.ice, textDecoration: { default: "underline", [media.hover]: { default: "underline", ":hover": "underline" } } },
  head: { color: color.fg, fontWeight: t.w600 },
  hot: { color: color.danger },
  sun: { color: color.sun },
});
