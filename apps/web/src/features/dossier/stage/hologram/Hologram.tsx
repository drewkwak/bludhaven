// The building lifted out of the street map (ADR 0022): a hidden-line model of the lot's building and
// its block, which rises once and turns slowly, with callouts for its height and the floors HPD
// recorded open violations on. Loaded on its own chunk after the page is idle; the drawing runs in a
// worker where the browser can hand it the canvas. In the sun view (ADR 0023) it stops turning and
// shows one moment of a day: walls in direct sun and the shadows on the ground.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { hologram } from "@bludhaven/ui/tokens/hologram";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion, MOTION_MS, TURN_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema/format";
import { footCellKey, type FootCell } from "@bludhaven/schema/footprints";
import { pubJson } from "../../../../lib/pub";
import { buildScene, cellsAround, restOpen, ring, type LitFloor } from "./scene";
import { clock, floorsText, hoursWords, nyInstant, sideOf, stepAt, SUN_STEP, sunAt } from "./sun";
import type { DaySummary, SunBrief } from "./sunwork";
import type { Anchors, Palette } from "./draw";
import type { In } from "./loop";
import type { BriefMsg, Init, SunMsg } from "./worker";
import type { PlanNear } from "../../types";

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
}

const PAL: Palette = {
  ...hologram.dark,
  marks: { dash: hologram.planDash, gap: hologram.hatchGap, width: hologram.hatchWidth },
};
const CLASS: Record<string, string> = { C: "immediately hazardous", B: "hazardous", A: "non-hazardous", I: "an order" };
const TURN_KEY = Math.PI / 12;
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
  const sunSend = useRef<((m: SunMsg | BriefMsg) => void) | null>(null);
  const width = useRef(0);
  const ats = useRef<At[]>([]);
  const lastA = useRef<Anchors | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [day, setDay] = useState<DaySummary | null>(null);
  const { onState } = p;
  const daySink = useRef(p.onSunDay);
  const briefSink = useRef(p.onBrief);
  useEffect(() => {
    daySink.current = p.onSunDay;
    briefSink.current = p.onBrief;
  });

  // Leader lines from each callout to its point on the model; a callout with no point has none.
  const place = () => {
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
      if ("transferControlToOffscreen" in canvas) {
        const wk = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        const off = canvas.transferControlToOffscreen();
        wk.onmessage = (
          e: MessageEvent<
            { t: "anchors"; a: Anchors } | ({ t: "ready" } & Info) | { t: "none" } | { t: "sunday"; d: DaySummary } | { t: "brief"; b: SunBrief }
          >,
        ) => {
          const m = e.data;
          if (m.t === "anchors") anchorsTo(m.a);
          else if (m.t === "ready") ready({ top: m.top, floors: m.floors, lit: m.lit });
          else if (m.t === "sunday") gotDay(m.d);
          else if (m.t === "brief") gotBrief(m.b);
          else ready(null);
        };
        wk.onerror = () => ready(null);
        const init: Init = {
          t: "init",
          canvas: off,
          cells,
          pal: PAL,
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
        stop = () => wk.terminate();
      } else {
        const [{ start }, { sunWork }] = await Promise.all([import("./loop"), import("./sunwork")]);
        if (dead) return;
        const scene = buildScene(cells, lot);
        if (!scene) return ready(null);
        let alive = true;
        const loop = start({
          canvas,
          scene,
          pal: PAL,
          w,
          h,
          dpr,
          still,
          riseMs: MOTION_MS.rise,
          turnMs: TURN_MS,
          raf: (f) => alive && requestAnimationFrame(f),
          onAnchors: anchorsTo,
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
      const ro = new ResizeObserver(([e]) => {
        const r = e?.contentRect;
        if (r && r.width) width.current = r.width;
        if (r && r.width) send.current?.({ t: "size", w: r.width, h: r.height, dpr });
      });
      ro.observe(el);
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
  useEffect(() => {
    if (!info || !briefDay) return;
    let dead = false;
    outer.current ??= loadCells(p.cells, ring(p.lon, p.lat, 2, 2));
    void outer.current.then((cells) => {
      if (dead) return;
      const m = { t: "brief", day: briefDay, ...(p.briefSummer ? { summer: p.briefSummer } : {}) } as const;
      sunSend.current?.(sent.current ? m : { ...m, outer: cells });
      sent.current = true;
    });
    return () => {
      dead = true;
    };
  }, [info, briefDay]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drag to turn: a full stage width is half a turn.
  const drag = useRef<{ x: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
    send.current?.({ t: "hold", on: true });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    drag.current.x = e.clientX;
    send.current?.({ t: "turn", by: (dx / (box.current?.clientWidth || 1)) * Math.PI });
  };
  const onUp = () => {
    drag.current = null;
    send.current?.({ t: "hold", on: false });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      send.current?.({ t: "turn", by: e.key === "ArrowLeft" ? -TURN_KEY : TURN_KEY });
    }
  };

  const sunOn = !!p.sun && !!day && day.day === p.sun.day;
  const plan = p.planned?.[0];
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
      ? `Sun on ${p.name}: ${labels.map((l) => `${l.head}, ${l.sub}`).join(". ")}.`
      : `3D model of ${p.name}: ${Math.round(info.top)} metres, ${info.floors} floors${lit.length ? `; open violations recorded on floor ${lit.map((f) => f.floor).join(" and ")}` : ""}. Drag or use the arrow keys to turn it.`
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
        {...stylex.props(s.cv)}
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
      <ol {...stylex.props(s.labels)} aria-hidden="true">
        {labels.map((l) => (
          <li key={l.key} {...stylex.props(s.label)}>
            <b {...stylex.props(s.head, l.hot === "danger" && s.hot, l.hot === "sun" && s.sun)}>{l.head}</b>
            <span>{l.sub}</span>
          </li>
        ))}
      </ol>
    </div>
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
        `${Math.round(info.top)} m to the roof`,
        `${count(info.floors)} ${info.floors === 1 ? "floor" : "floors"}`,
        p.year ? String(p.year) : null,
      ]
        .filter(Boolean)
        .join(" · "),
    },
    ...lit.map(
      (f, i): Label => ({
        key: `f${f.floor}`,
        at: i ? "f1" : "f0",
        head: `Floor ${f.floor}`,
        sub: `${count(f.n)} open, ${CLASS[f.worst] ?? `class ${f.worst}`}${f.n > 1 ? " at worst" : ""}`,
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
                ? `${count(p.open)} open ${p.open === 1 ? "violation" : "violations"}`
                : `${count(unplaced)} more open`,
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
      head: `Planned: ${count(q.stories)} stories, ${count(Math.round(q.heightM / FT))} ft`,
      sub: [q.address ? titleCase(q.address) : null, q.status === "permitted" ? "permit issued" : "plans approved, no permit yet"]
        .filter(Boolean)
        .join(" · "),
    },
  ];
  if (!d?.kept) return out;
  let worst = 0,
    at = 0;
  d.floors.forEach((f, i) => {
    const lost = f.reduce((a, v, k) => a + (v && !d.kept![i]![k] ? 1 : 0), 0);
    if (lost > worst) {
      worst = lost;
      at = i + 1;
    }
  });
  const h = (worst * SUN_STEP) / 60;
  out.push(
    worst
      ? { key: "plan-loss", at: null, head: `Would cost floor ${at} ${hoursWords(h)} of sun`, sub: "on this day; hatched is the sun it takes", hot: "sun" }
      : { key: "plan-loss", at: null, head: "It takes no direct sun from these walls", sub: "on this day" },
  );
  return out;
}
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
      sub: up ? `${clock(minute)} · sun ${Math.round((s.alt * 180) / Math.PI)}° up in the ${where}` : `${clock(minute)} · the sun is down`,
    },
    {
      key: "sun-now",
      at: null,
      head: !up
        ? "No direct sun"
        : !inSun.length
          ? "No direct sun on its walls now"
          : inSun.length === d.floors.length && d.floors.length > 1
            ? "Every floor has sun now"
            : `In sun now: ${floorsText(inSun)}`,
      sub: up ? "filled walls are in direct sun" : "sunrise to sunset only",
      ...(inSun.length ? { hot: "sun" as const } : {}),
    },
  ];
}

// The callout column: its place on the stage, in px, where the leader lines meet it.
const LABEL_RIGHT = 16;
const LABEL_W = 240;
const LABEL_TOP = 56;
const LABEL_STEP = 62;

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
  svg: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", overflow: "visible" },
  lead: { fill: "none", stroke: color.fg3, strokeWidth: 1, opacity: 0.8 },
  leadHot: { stroke: color.danger },
  leadSun: { stroke: color.sun },
  dot: { fill: color.fg },
  dotHot: { fill: color.danger },
  dotSun: { fill: color.sun },
  labels: {
    position: "absolute",
    right: `${LABEL_RIGHT}px`,
    top: `${LABEL_TOP}px`,
    width: `${LABEL_W}px`,
    margin: 0,
    padding: 0,
    listStyle: "none",
    pointerEvents: "none",
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  label: { height: `${LABEL_STEP}px`, display: "flex", flexDirection: "column" },
  head: { color: color.fg, fontWeight: t.w600 },
  hot: { color: color.danger },
  sun: { color: color.sun },
});
