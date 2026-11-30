// The Skyline (ADR 0027): beside the guide, the city tilts back and shows one measure by ZIP
// code, drawn the way it reads best (skylineData LENSES): 311, noise and heat complaints rise as
// columns of light; crime glows; shootings are one dot each; rats scatter as dots; rent is a flat
// surface of tiles. A compact switch picks the measure. The map picture is the same one the
// first view already draws (neutral), so the only extra cost is one small cube. The columns rise
// once, busiest first; with reduced motion they are simply there. The busiest ZIPs are listed,
// and each one asks its question. The city can be turned and tilted (drag), zoomed (wheel or
// pinch-free +/- keys) and reset (double-click); a column names its ZIP on hover and asks on click.
import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { sideways } from "../../lib/swipe";
import { RUN_EVENT } from "../brief/Brief";
import { offsetOf } from "../poster/geometry";
import { LENSES, loadSkyline, perDot, type Column, type Lens, type SkylineData } from "./skylineData";

/** The tallest column, in CSS pixels before the tilt. */
const TALL = 300;
const ROWS = 6;
const fmt = (n: number) => n.toLocaleString("en-US");
// The census tops rent out at $3,501 ("$3,500 or more").
const money = (n: number) => (n >= 3501 ? "$3,500+" : `$${fmt(Math.round(n))}`);
const valueOf = (d: SkylineData, n: number) => (d.lens.money ? money(n) : fmt(n));

/** A small, fixed scatter for a ZIP's dots: the same every render, denser where there are more. */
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
  const lenses = LENSES.filter((l) => boot.root.datasets[l.dataset]);
  const [lensId, setLens] = useState(lenses[0]?.id ?? "311");
  const lens: Lens = lenses.find((l) => l.id === lensId) ?? LENSES[0]!;
  const data = useAsync(places ? () => loadSkyline(boot.root, boot.datasets, places, lens) : null, [!!places, lens.id]).data;
  const plane = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const max = data?.columns[0]?.count ?? 1;
  const min = data?.columns[data.columns.length - 1]?.count ?? 0;
  const per = data?.lens.form === "dots" ? perDot(data.total) : 1;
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
      // A sideways two-finger swipe is the browser's Back: leave it alone.
      if (sideways(e)) return;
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

  // The first time, the city tilts back; each measure then comes in: columns rise, busiest first,
  // and flat marks grow in from their centers.
  useEffect(() => {
    const el = plane.current;
    if (!el || !data || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const first = !entered.current;
    entered.current = true;
    if (first)
      for (const p of [el, floor.current])
        p?.animate([{ transform: tiltOf({ ...view.current, tilt: 0, spin: 0 }) }, { transform: tiltOf(view.current) }], {
          duration: MOTION_MS.city,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards",
        });
    const start = first ? MOTION_MS.city * 0.6 : 0;
    const marks = el.querySelectorAll<HTMLElement>("[data-beam], [data-mark]");
    marks.forEach((b, i) =>
      b.animate(
        b.dataset.beam !== undefined
          ? [{ transform: "rotateX(-90deg) scaleY(0)" }, { transform: "rotateX(-90deg) scaleY(1)" }]
          : [{ scale: 0, opacity: 0 }, { scale: 1 }],
        {
          duration: MOTION_MS.rise,
          delay: start + (i / marks.length) * MOTION_MS.rise,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards",
        },
      ),
    );
  }, [data]);

  const ask = (zip: string) => {
    if (scene.current?.dataset.drag !== undefined) return;
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: lens.ask(zip) }));
  };
  const point = (zip: string) => (e: React.PointerEvent) => {
    const r = scene.current?.getBoundingClientRect();
    // Past the middle the card opens to the left of the pointer, so it never runs off the edge.
    if (r && scene.current?.dataset.drag === undefined)
      setHot({ zip, x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width / 2 });
  };
  const hit = (zip: string) => ({
    onPointerEnter: point(zip),
    onPointerMove: point(zip),
    onPointerLeave: () => setHot(null),
    onClick: () => ask(zip),
  });
  const hotCol = hot ? data?.columns.find((c) => c.zip === hot.zip) : undefined;
  const rank = hotCol && data ? data.columns.indexOf(hotCol) + 1 : 0;
  const when = !data ? "" : data.period ? `census survey ${data.period}` : data.through ? `Jan 1 to ${data.through}, ${data.year}` : String(data.year);
  const median = data?.columns[Math.floor(data.columns.length / 2)]?.count ?? 0;

  const mark = (c: Column) => {
    const m = hot ? (hot.zip === c.zip ? s.hot : s.dim) : null;
    const form = data!.lens.form;
    if (form === "columns") {
      const k = c.count / max;
      // Opacity or a filter on the column itself would flatten its 3D, so only the leaves dim.
      return (
        <>
          <i {...stylex.props(s.foot, m)} style={{ opacity: 0.25 + 0.5 * k }} />
          <i data-beam="" {...stylex.props(s.beam)} style={{ height: `${Math.max(8, Math.round(k * TALL))}px` }} {...hit(c.zip)}>
            <i {...stylex.props(s.line, m)} style={{ opacity: 0.35 + 0.65 * k }} />
          </i>
        </>
      );
    }
    if (form === "glow") {
      const k = Math.sqrt(c.count / max);
      const d = Math.round(12 + 80 * k);
      return (
        <>
          <i data-mark="" {...stylex.props(s.glow, m)} style={{ width: `${d}px`, height: `${d}px`, opacity: 0.2 + 0.7 * k }} />
          <i {...stylex.props(s.hit)} {...hit(c.zip)} />
        </>
      );
    }
    if (form === "dots") {
      const n = Math.round(c.count / per);
      return (
        <>
          <span data-mark="" {...stylex.props(s.dots)}>
            {scatter(c.zip, n).map(([x, y], i) => (
              <i key={i} {...stylex.props(s.dot, data!.lens.id === "rats" ? s.dotRat : s.dotShot, m)} style={{ left: `${x}px`, top: `${y}px` }} />
            ))}
          </span>
          {n > 0 ? <i {...stylex.props(s.hit)} {...hit(c.zip)} /> : null}
        </>
      );
    }
    const k = max > min ? (c.count - min) / (max - min) : 1;
    return <i data-mark="" {...stylex.props(s.tile, m)} style={{ opacity: 0.12 + 0.88 * k }} {...hit(c.zip)} />;
  };

  const keyWords = !data
    ? ""
    : data.lens.form === "columns"
      ? `Taller column, more ${data.lens.noun}. The tallest is ${fmt(max)}.`
      : data.lens.form === "glow"
        ? `Wider, brighter glow, more ${data.lens.noun}. The most is ${fmt(max)}.`
        : data.lens.form === "dots"
          ? per === 1
            ? `One dot for each of the ${fmt(data.total)} ${data.lens.noun}.`
            : `One dot for every ${fmt(per)} ${data.lens.noun}.`
          : `Brighter tile, higher median rent: ${money(min)} to ${money(max)} a month.`;

  return (
    <div ref={scene} {...stylex.props(s.scene)}>
      {/* The ground and the marks are two planes turned the same way: the ground's filter would
          flatten a shared 3D plane and lay the columns down. */}
      <div ref={floor} {...stylex.props(s.plane, s.floor)}>
        <div {...stylex.props(s.ground)}>{children}</div>
      </div>
      <div ref={plane} {...stylex.props(s.plane)} aria-hidden="true">
        {data?.columns.map((c) => {
          const [dx, dy] = offsetOf(c.lon, c.lat, center, zoom);
          return (
            <span key={c.zip} {...stylex.props(s.col)} style={{ left: `calc(50% + ${dx}px)`, top: `calc(50% + ${dy}px)` }}>
              {mark(c)}
            </span>
          );
        })}
      </div>

      <i aria-hidden="true" {...stylex.props(s.br, s.tl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.tr)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.bl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.brr)} />

      {hot && hotCol && data ? (
        <p role="status" {...stylex.props(s.tip, hot.flip && s.tipFlip)} style={{ left: `${hot.x}px`, top: `${hot.y}px` }}>
          <b {...stylex.props(s.tipH)}>
            {hotCol.zip} · {hotCol.near}
          </b>
          <span {...stylex.props(s.tipV)}>
            {data.lens.money ? `${money(hotCol.count)} a month, median rent` : `${fmt(hotCol.count)} ${data.lens.noun}`}
          </span>
          <span {...stylex.props(s.tipS)}>
            {data.lens.money
              ? rank === 1 ? "The highest ZIP" : `${ordinal(rank)} highest of ${data.columns.length}`
              : rank === 1 ? "The most of any ZIP" : `${ordinal(rank)} most of ${data.columns.length}`}{" "}
            · click to ask
          </span>
        </p>
      ) : null}

      <div data-ui="" {...stylex.props(s.top)}>
        {lenses.length > 1 ? (
          <div role="radiogroup" aria-label="What the city shows" {...stylex.props(s.lenses)}>
            {lenses.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={l.id === lens.id}
                onClick={() => {
                  setHot(null);
                  setLens(l.id);
                }}
                {...stylex.props(s.lens, l.id === lens.id && s.lensOn)}
              >
                {l.label}
              </button>
            ))}
          </div>
        ) : null}
        {data ? (
          <p {...stylex.props(s.cap)}>
            {data.lens.money ? "Median rent" : data.lens.noun} by ZIP code · {when}
          </p>
        ) : null}
      </div>

      {data ? (
        <>
          <div data-ui="" {...stylex.props(s.key)}>
            <span {...stylex.props(s.keyRow)}>
              {data.lens.form === "columns" ? (
                <>
                  <i {...stylex.props(s.keyTall)} />
                  <i {...stylex.props(s.keyMid)} />
                  <i {...stylex.props(s.keyLow)} />
                </>
              ) : null}
              <span>{keyWords}</span>
            </span>
            <span {...stylex.props(s.hint)}>Drag to turn the city · scroll to zoom · double-click to reset</span>
          </div>
          <section data-ui="" aria-label={`${data.lens.money ? "Median rent" : data.lens.noun} by ZIP code`} {...stylex.props(s.read)}>
            <h2 {...stylex.props(s.readK)}>{data.lens.money ? "Typical ZIP code" : "City-wide this year"}</h2>
            <p {...stylex.props(s.readV)}>{data.lens.money ? money(median) : fmt(data.total)}</p>
            <p {...stylex.props(s.readS)}>
              {data.lens.money
                ? `Median rent a month, across ${data.columns.length} ZIP codes.`
                : `${data.lens.noun[0]!.toUpperCase()}${data.lens.noun.slice(1)} in ${data.columns.length} ZIP codes.`}
              <span {...stylex.props(s.wide)}>{data.lens.money ? " Highest:" : " Most:"}</span>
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
                    title={data.lens.ask(c.zip)}
                  >
                    <span {...stylex.props(s.zip)}>{c.zip}</span>
                    <span {...stylex.props(s.near)}>{c.near}</span>
                    <span {...stylex.props(s.bar)}>
                      <i {...stylex.props(s.fill)} style={{ width: `${(c.count / max) * 100}%` }} />
                    </span>
                    <span {...stylex.props(s.n)}>{valueOf(data, c.count)}</span>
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
  // Crime: a soft glow, wider and brighter where more was reported.
  glow: {
    position: "absolute",
    transform: "translate(-50%, -50%)",
    borderRadius: "50%",
    pointerEvents: "none",
    backgroundImage: `radial-gradient(circle, ${color.worse} 0%, transparent 70%)`,
    mixBlendMode: "screen",
  },
  // A small round target at each ZIP's center for the flat forms.
  hit: {
    position: "absolute",
    left: "-9px",
    top: "-9px",
    width: "18px",
    height: "18px",
    borderRadius: "50%",
    cursor: "pointer",
    pointerEvents: "auto",
  },
  dots: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  dot: { position: "absolute", width: "2px", height: "2px", marginLeft: "-1px", marginTop: "-1px", borderRadius: "50%" },
  dotShot: { width: "4px", height: "4px", marginLeft: "-2px", marginTop: "-2px", backgroundColor: color.worse, boxShadow: `0 0 6px ${color.worse}` },
  dotRat: { width: "3px", height: "3px", marginLeft: "-1.5px", marginTop: "-1.5px", backgroundColor: color.typical },
  // Rent: a flat tile per ZIP, brighter where rent is higher.
  tile: {
    position: "absolute",
    left: "-9px",
    top: "-9px",
    width: "18px",
    height: "18px",
    backgroundColor: color.ice,
    outlineWidth: "1px",
    outlineStyle: "solid",
    outlineColor: color.void,
    cursor: "pointer",
    pointerEvents: "auto",
  },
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
  top: {
    position: "absolute",
    left: `calc(${space.s5} + ${space.s6})`,
    top: space.s5,
    zIndex: 2,
    display: "grid",
    rowGap: space.s2,
    maxWidth: { default: "min(30rem, 60%)", [media.narrow]: `calc(100% - 2 * ${space.s5} - 2 * ${space.s6})` },
    cursor: "default",
  },
  lenses: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: space.s1,
    rowGap: space.s1,
  },
  lens: {
    paddingBlock: space.s1,
    paddingInline: space.s2,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg3, ":hover": color.fg },
    backgroundColor: "transparent",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  lensOn: { color: color.fg, borderColor: color.ice, backgroundColor: color.raise },
  cap: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  // On a laptop the stage is narrow and the switcher wraps: the card moves down under it, so it
  // never covers a word of the switcher or its caption (QA-135).
  read: {
    position: "absolute",
    right: { default: space.s8, [media.narrow]: space.s5 },
    top: { default: space.s8, [media.narrow]: "7.5rem" },
    width: { default: "18.5rem", [media.narrow]: "16rem" },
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
  wide: { display: { default: null, [media.narrow]: "none" } },
  // On a laptop the card is the total alone: the list would cover the city (hovering a place still names it).
  list: {
    display: { default: null, [media.narrow]: "none" },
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
