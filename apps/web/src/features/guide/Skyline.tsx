// The Skyline (ADR 0027): beside the guide, the city tilts back and each ZIP code rises as a
// column of light as tall as its 311 requests this year. The map picture is the same one the
// first view already draws (neutral), so the only extra cost is one small cube. The columns rise
// once, busiest first; with reduced motion they are simply there. The busiest ZIPs are listed,
// and each one asks its question. The city can be turned and tilted (drag), zoomed (wheel or
// pinch-free +/- keys) and reset (double-click); a column names its ZIP on hover and asks on click.
import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { RUN_EVENT } from "../brief/Brief";
import { offsetOf } from "../poster/geometry";
import { loadSkyline } from "./skylineData";

/** The tallest column, in CSS pixels before the tilt. */
const TALL = 300;
const ROWS = 6;
const fmt = (n: number) => n.toLocaleString("en-US");

export function Skyline({
  boot,
  places,
  center,
  zoom,
  children,
}: {
  boot: Boot;
  places: Places | undefined;
  center: readonly [number, number];
  zoom: number;
  children: ReactNode;
}) {
  const data = useAsync(places ? () => loadSkyline(boot.root, boot.datasets, places) : null, [!!places]).data;
  const plane = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const max = data?.columns[0]?.count ?? 1;
  const view = useRef({ ...HOME });
  // A narrow stage gets a smaller city, so the whole city fits beside the guide.
  // There the readout covers the top of the stage, so the city also sits lower.
  const home = useCallback((): View => {
    const w = scene.current?.clientWidth ?? 960, h = scene.current?.clientHeight ?? 800;
    return { ...HOME, zoom: HOME.zoom * clamp(w / 960, 0.5, 1), dy: w < 760 ? Math.round(h * 0.12) : 0 };
  }, []);
  const [hot, setHot] = useState<{ zip: string; x: number; y: number; flip: boolean } | null>(null);
  const draw = useCallback(() => {
    for (const el of [plane.current, floor.current]) if (el) el.style.transform = tiltOf(view.current);
  }, []);

  // Drag turns (sideways) and tilts (up and down); the wheel zooms; a double-click goes back.
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    view.current = home();
    draw();
    let from: { x: number; y: number; v: View; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("[data-ui]")) return;
      from = { x: e.clientX, y: e.clientY, v: { ...view.current }, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.abs(dx) + Math.abs(dy) > 3 && !el.hasPointerCapture(e.pointerId)) {
        el.setPointerCapture(e.pointerId);
        el.dataset.drag = "";
      }
      view.current = { ...from.v, spin: from.v.spin + dx * 0.3, tilt: clamp(from.v.tilt - dy * 0.25, 0, 72) };
      draw();
    };
    const up = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      from = null;
      // The click that ends a drag asks nothing.
      if (el.hasPointerCapture(e.pointerId)) setTimeout(() => delete el.dataset.drag, 0);
    };
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-ui]")) return;
      e.preventDefault();
      view.current = { ...view.current, zoom: clamp(view.current.zoom * Math.exp(-e.deltaY * 0.0015), 0.6, 2.4) };
      draw();
    };
    const reset = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-ui]")) return;
      view.current = home();
      draw();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", reset);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", reset);
    };
  }, [draw, home]);

  // One entrance: the city tilts back, then the columns rise, busiest first.
  useEffect(() => {
    const el = plane.current;
    if (!el || !data || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const p of [el, floor.current])
      p?.animate([{ transform: tiltOf({ ...view.current, tilt: 0, spin: 0 }) }, { transform: tiltOf(view.current) }], {
        duration: MOTION_MS.city,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "backwards",
      });
    const beams = el.querySelectorAll<HTMLElement>("[data-beam]");
    beams.forEach((b, i) =>
      b.animate([{ transform: "rotateX(-90deg) scaleY(0)" }, { transform: "rotateX(-90deg) scaleY(1)" }], {
        duration: MOTION_MS.rise,
        delay: MOTION_MS.city * 0.6 + (i / beams.length) * MOTION_MS.rise,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "backwards",
      }),
    );
  }, [data]);

  const ask = (zip: string) => {
    if (scene.current?.dataset.drag !== undefined) return;
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: `311 complaints in ${zip}` }));
  };
  const point = (zip: string) => (e: React.PointerEvent) => {
    const r = scene.current?.getBoundingClientRect();
    // Past the middle the card opens to the left of the pointer, so it never runs off the edge.
    if (r && scene.current?.dataset.drag === undefined)
      setHot({ zip, x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width / 2 });
  };
  const hotCol = hot ? data?.columns.find((c) => c.zip === hot.zip) : undefined;
  const rank = hotCol && data ? data.columns.indexOf(hotCol) + 1 : 0;
  const when = data ? (data.through ? `Jan 1 to ${data.through}, ${data.year}` : String(data.year)) : "";

  return (
    <div ref={scene} {...stylex.props(s.scene)} aria-hidden={data ? undefined : true}>
      {/* The ground and the columns are two planes turned the same way: the ground's filter would
          flatten a shared 3D plane and lay the columns down. */}
      <div ref={floor} {...stylex.props(s.plane, s.floor)}>
        <div {...stylex.props(s.ground)}>{children}</div>
      </div>
      <div ref={plane} {...stylex.props(s.plane)}>
        {data?.columns.map((c) => {
          const [dx, dy] = offsetOf(c.lon, c.lat, center, zoom);
          const k = c.count / max;
          // Opacity or a filter on the column itself would flatten its 3D, so only the leaves dim.
          const mark = hot ? (hot.zip === c.zip ? s.hot : s.dim) : null;
          return (
            <span
              key={c.zip}
              {...stylex.props(s.col)}
              style={{ left: `calc(50% + ${dx}px)`, top: `calc(50% + ${dy}px)` }}
            >
              <i {...stylex.props(s.foot, mark)} style={{ opacity: 0.25 + 0.5 * k }} />
              <i
                data-beam=""
                {...stylex.props(s.beam)}
                style={{ height: `${Math.max(8, Math.round(k * TALL))}px` }}
                onPointerEnter={point(c.zip)}
                onPointerMove={point(c.zip)}
                onPointerLeave={() => setHot(null)}
                onClick={() => ask(c.zip)}
              >
                <i {...stylex.props(s.line, mark)} style={{ opacity: 0.35 + 0.65 * k }} />
              </i>
            </span>
          );
        })}
      </div>

      <i aria-hidden="true" {...stylex.props(s.br, s.tl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.tr)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.bl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.brr)} />

      {hot && hotCol ? (
        <p role="status" {...stylex.props(s.tip, hot.flip && s.tipFlip)} style={{ left: `${hot.x}px`, top: `${hot.y}px` }}>
          <b {...stylex.props(s.tipH)}>
            {hotCol.zip} · {hotCol.near}
          </b>
          <span {...stylex.props(s.tipV)}>{fmt(hotCol.count)} requests</span>
          <span {...stylex.props(s.tipS)}>
            {rank === 1 ? "The busiest ZIP" : `${ordinal(rank)} busiest of ${data!.columns.length}`} · click to see them
          </span>
        </p>
      ) : null}

      {data ? (
        <>
          <p {...stylex.props(s.cap)}>311 requests by ZIP code · {when}</p>
          <div data-ui="" {...stylex.props(s.key)}>
            <span {...stylex.props(s.keyRow)}>
              <i {...stylex.props(s.keyTall)} />
              <i {...stylex.props(s.keyMid)} />
              <i {...stylex.props(s.keyLow)} />
              <span>Taller column, more 311 requests. The tallest is {fmt(max)}.</span>
            </span>
            <span {...stylex.props(s.hint)}>Drag to turn the city · scroll to zoom · double-click to reset</span>
          </div>
          <section data-ui="" aria-label="311 requests this year" {...stylex.props(s.read)}>
            <h2 {...stylex.props(s.readK)}>City-wide this year</h2>
            <p {...stylex.props(s.readV)}>{fmt(data.total)}</p>
            <p {...stylex.props(s.readS)}>
              311 requests in {data.columns.length} ZIP codes. Column height is the count.
            </p>
            <ol {...stylex.props(s.list)}>
              {data.columns.slice(0, ROWS).map((c) => (
                <li key={c.zip}>
                  <button
                    type="button"
                    onClick={() => ask(c.zip)}
                    onPointerEnter={() => setHot(null)}
                    onFocus={() => setHot(null)}
                    {...stylex.props(s.row)}
                    title={`311 complaints in ${c.zip}`}
                  >
                    <span {...stylex.props(s.zip)}>{c.zip}</span>
                    <span {...stylex.props(s.near)}>{c.near}</span>
                    <span {...stylex.props(s.bar)}>
                      <i {...stylex.props(s.fill)} style={{ width: `${(c.count / max) * 100}%` }} />
                    </span>
                    <span {...stylex.props(s.n)}>{fmt(c.count)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : null}
    </div>
  );
}

interface View {
  tilt: number;
  spin: number;
  zoom: number;
  /** Down the screen, in CSS pixels, before the tilt. */
  dy: number;
}
const HOME: View = { tilt: 56, spin: -24, zoom: 0.84, dy: 0 };
const tiltOf = (v: View) => `translateY(${v.dy}px) rotateX(${v.tilt}deg) rotateZ(${v.spin}deg) scale(${v.zoom})`;
const TILT = tiltOf(HOME);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const ordinal = (n: number) => {
  const t = n % 100, u = n % 10;
  return `${n}${t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"}`;
};

const s = stylex.create({
  scene: {
    position: "absolute",
    inset: 0,
    overflow: "hidden",
    perspective: "1400px",
    backgroundColor: color.void,
    zIndex: 1,
    cursor: { default: "grab", ":active": "grabbing" },
    touchAction: "none",
    userSelect: "none",
  },
  plane: { position: "absolute", inset: 0, pointerEvents: "none", transformStyle: "preserve-3d", transform: TILT, transformOrigin: "50% 55%" },
  ground: {
    position: "absolute",
    inset: 0,
    // The neutral picture (drawn with clear water), recolored toward ice.
    // Lighten keeps only what is brighter than the water around it: the picture's own water,
    // darkened by the recolor, used to show as a dark halo under the city (Andrew, Nov 29).
    filter: "sepia(1) hue-rotate(165deg) saturate(1.4) brightness(0.85)",
  },
  floor: { transformStyle: "flat", pointerEvents: "none" },
  col: { position: "absolute", width: 0, height: 0, transformStyle: "preserve-3d" },
  hot: { filter: "brightness(1.8)" },
  dim: { filter: "brightness(0.35)" },
  foot: {
    position: "absolute",
    left: "-3px",
    top: "-3px",
    width: "6px",
    height: "6px",
    borderRadius: "50%",
    backgroundColor: color.ice,
    boxShadow: `0 0 8px ${color.ice}`,
  },
  // The beam is a wide, clear target (hover and click) around a thin line of light.
  beam: {
    position: "absolute",
    left: "-6px",
    bottom: 0,
    width: "12px",
    transformOrigin: "bottom center",
    transform: "rotateX(-90deg)",
    cursor: "pointer",
    pointerEvents: "auto",
  },
  line: {
    position: "absolute",
    left: "5px",
    top: 0,
    bottom: 0,
    width: "2px",
    pointerEvents: "none",
    backgroundImage: `linear-gradient(to top, transparent, ${color.ice})`,
    boxShadow: `0 0 6px ${color.ice}`,
  },
  tip: {
    position: "absolute",
    zIndex: 3,
    margin: 0,
    transform: `translate(${space.s3}, -50%)`,
    display: "grid",
    rowGap: space.s1,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    pointerEvents: "none",
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    whiteSpace: "nowrap",
  },
  tipFlip: { transform: `translate(calc(-100% - ${space.s3}), -50%)` },
  tipH: { fontSize: t.sm, fontWeight: t.w600, color: color.fg },
  tipV: { fontSize: t.sm, color: color.fg, fontVariantNumeric: "tabular-nums" },
  tipS: { fontSize: t.sm, color: color.fg3 },
  key: {
    position: "absolute",
    left: `calc(${space.s5} + ${space.s6})`,
    bottom: `calc(${space.s5} + ${space.s2})`,
    zIndex: 2,
    display: "grid",
    rowGap: space.s1,
    fontSize: t.sm,
    color: color.fg2,
    cursor: "default",
  },
  keyRow: { display: "flex", alignItems: "flex-end", columnGap: space.s1 },
  keyTall: { width: "2px", height: "18px", backgroundColor: color.ice, marginInlineEnd: "1px" },
  keyMid: { width: "2px", height: "11px", backgroundColor: color.ice, opacity: 0.7, marginInlineEnd: "1px" },
  keyLow: { width: "2px", height: "5px", backgroundColor: color.ice, opacity: 0.45, marginInlineEnd: space.s2 },
  hint: { color: color.fg3 },
  br: {
    position: "absolute",
    width: "14px",
    height: "14px",
    borderColor: color.ice,
    borderStyle: "solid",
    borderWidth: 0,
    opacity: 0.55,
    zIndex: 2,
  },
  tl: { left: space.s5, top: space.s5, borderLeftWidth: "1px", borderTopWidth: "1px" },
  tr: { right: space.s5, top: space.s5, borderRightWidth: "1px", borderTopWidth: "1px" },
  bl: { left: space.s5, bottom: space.s5, borderLeftWidth: "1px", borderBottomWidth: "1px" },
  brr: { right: space.s5, bottom: space.s5, borderRightWidth: "1px", borderBottomWidth: "1px" },
  cap: {
    position: "absolute",
    left: `calc(${space.s5} + ${space.s6})`,
    top: space.s5,
    margin: 0,
    zIndex: 2,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  read: {
    position: "absolute",
    right: space.s8,
    top: space.s8,
    width: "18.5rem",
    zIndex: 2,
    paddingBlock: space.s3,
    paddingInline: space.s4,
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
  },
  readK: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  readV: {
    margin: 0,
    marginTop: space.s1,
    fontSize: t.xl,
    fontWeight: t.w500,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  readS: { margin: 0, fontSize: t.sm, color: color.fg3 },
  list: {
    listStyle: "none",
    margin: 0,
    marginTop: space.s3,
    padding: 0,
    paddingTop: space.s2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "3rem minmax(0,1fr) 2.5rem 3.5rem",
    alignItems: "center",
    columnGap: space.s2,
    width: "100%",
    minHeight: "28px",
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    backgroundColor: { default: "transparent", ":hover": color.raise },
    borderWidth: 0,
    cursor: "pointer",
    textAlign: "start",
    fontVariantNumeric: "tabular-nums",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  zip: { color: color.fg3 },
  near: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  bar: { position: "relative", height: "3px", backgroundColor: color.rule2 },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.ice },
  n: { textAlign: "end" },
});
