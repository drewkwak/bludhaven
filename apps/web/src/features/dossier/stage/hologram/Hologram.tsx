// The building lifted out of the street map (ADR 0022): a hidden-line model of the lot's building and
// its block, which rises once and turns slowly, with callouts for its height and the floors HPD
// recorded open violations on. Loaded on its own chunk after the page is idle; the drawing runs in a
// worker where the browser can hand it the canvas.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { hologram } from "@bludhaven/ui/tokens/hologram";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion, MOTION_MS, TURN_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema/format";
import { footCellKey, type FootCell } from "@bludhaven/schema/footprints";
import { pubJson } from "../../../../lib/pub";
import { cellsAround, type LitFloor } from "./scene";
import type { Anchors, Palette } from "./draw";
import type { In } from "./loop";
import type { Init } from "./worker";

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
}

const PAL: Palette = hologram.dark;
const CLASS: Record<string, string> = { C: "immediately hazardous", B: "hazardous", A: "non-hazardous", I: "an order" };
const TURN_KEY = Math.PI / 12;

type Info = { top: number; floors: number; lit: LitFloor[] };

export default function Hologram(p: HologramProps) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const lines = useRef<SVGPolylineElement[]>([]);
  const dots = useRef<SVGCircleElement[]>([]);
  const send = useRef<((m: In) => void) | null>(null);
  const width = useRef(0);
  const [info, setInfo] = useState<Info | null>(null);
  const { onState } = p;

  useEffect(() => {
    const el = box.current,
      canvas = cv.current;
    if (!el || !canvas) return;
    let dead = false,
      stop: (() => void) | null = null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const anchorsTo = (a: Anchors) => {
      const pts = [a.roof, ...a.floors.slice(0, 2), a.base];
      lines.current.forEach((l, i) => {
        const q = pts[i];
        if (!q) return;
        const x = width.current - LABEL_RIGHT - LABEL_W - 6,
          y = LABEL_TOP + i * LABEL_STEP + 9;
        l.setAttribute("points", `${q[0]},${q[1]} ${x - 28},${y} ${x},${y}`);
        dots.current[i]?.setAttribute("cx", String(q[0]));
        dots.current[i]?.setAttribute("cy", String(q[1]));
      });
    };
    (async () => {
      const keys = cellsAround(p.lon, p.lat);
      const cells = (
        await Promise.all(keys.map((k) => pubJson<FootCell>(`${p.cells}${footCellKey(...k)}.json`).catch(() => null)))
      ).filter((c): c is FootCell => !!c);
      if (dead) return;
      const { width: w, height: h } = el.getBoundingClientRect();
      width.current = w;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const lot = { bbl: p.bbl, lon: p.lon, lat: p.lat, floors: p.floors, open: p.onFloors };
      const ready = (x: Info | null) => {
        if (dead) return;
        setInfo(x);
        onState(!!x);
      };
      if ("transferControlToOffscreen" in canvas) {
        const wk = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        const off = canvas.transferControlToOffscreen();
        wk.onmessage = (e: MessageEvent<{ t: "anchors"; a: Anchors } | ({ t: "ready" } & Info) | { t: "none" }>) => {
          const m = e.data;
          if (m.t === "anchors") anchorsTo(m.a);
          else if (m.t === "ready") ready({ top: m.top, floors: m.floors, lit: m.lit });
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
        stop = () => wk.terminate();
      } else {
        const [{ buildScene }, { start }] = await Promise.all([import("./scene"), import("./loop")]);
        if (dead) return;
        const scene = buildScene(cells, lot);
        if (!scene) return ready(null);
        let alive = true;
        send.current = start({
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
    };
    // The lot is fixed for the page's life; a new lot mounts a new view.
  }, [p.bbl]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const lit = info?.lit.slice(0, 2) ?? [];
  const unplaced = Math.max(0, p.open - (info?.lit.reduce((a, f) => a + f.n, 0) ?? 0));
  const labels: { key: string; head: string; sub: string; hot?: boolean }[] = info
    ? [
        {
          key: "roof",
          head: p.name,
          sub: [
            `${Math.round(info.top)} m to the roof`,
            `${count(info.floors)} ${info.floors === 1 ? "floor" : "floors"}`,
            p.year ? String(p.year) : null,
          ]
            .filter(Boolean)
            .join(" · "),
        },
        ...lit.map((f) => ({
          key: `f${f.floor}`,
          head: `Floor ${f.floor}`,
          sub: `${count(f.n)} open, ${CLASS[f.worst] ?? `class ${f.worst}`}${f.n > 1 ? " at worst" : ""}`,
          hot: f.worst === "C",
        })),
        // Violations no floor holds; when every one sits on a floor, the floor callouts already say it.
        ...(unplaced
          ? [
              {
                key: "rest",
                head:
                  unplaced === p.open
                    ? `${count(p.open)} open ${p.open === 1 ? "violation" : "violations"}`
                    : `${count(unplaced)} more open`,
                sub: "no floor recorded on these",
              },
            ]
          : []),
      ]
    : [];
  const summary = info
    ? `3D model of ${p.name}: ${Math.round(info.top)} metres, ${info.floors} floors${lit.length ? `; open violations recorded on floor ${lit.map((f) => f.floor).join(" and ")}` : ""}. Drag or use the arrow keys to turn it.`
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
              {...stylex.props(s.lead, l.hot && s.leadHot)}
            />
            <circle
              ref={(x) => {
                if (x) dots.current[i] = x;
              }}
              r="2.5"
              {...stylex.props(s.dot, l.hot && s.dotHot)}
            />
          </g>
        ))}
      </svg>
      <ol {...stylex.props(s.labels)} aria-hidden="true">
        {labels.map((l) => (
          <li key={l.key} {...stylex.props(s.label)}>
            <b {...stylex.props(s.head, l.hot && s.hot)}>{l.head}</b>
            <span>{l.sub}</span>
          </li>
        ))}
      </ol>
    </div>
  );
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
  dot: { fill: color.fg },
  dotHot: { fill: color.danger },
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
});
