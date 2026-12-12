// The stage's Then view: the lot from the air in an old flight (1924 by default) beside the latest one,
// split by a line that a drag anywhere on the picture (mouse, pen or finger) or the arrow keys move across. The pictures are the city's own aerial
// tiles (lib/aerial), served through this site. Its own chunk, loaded when Then is chosen.
import * as stylex from "@stylexjs/stylex";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { AERIAL_NOW, AERIAL_YEARS, aerialUrl, tilesAround, Z_MAX, Z_MIN } from "../../../lib/aerial";
import { m } from "../../../paraglide/messages.js";

/** Close enough to see one building and its block. */
const Z_START = 18;
const OLD = AERIAL_YEARS.filter((y) => y !== AERIAL_NOW);

export interface ThenProps {
  lon: number;
  lat: number;
  /** The stage's + and − (each press is one step in or out). */
  zoom: { n: number; by: number };
  /** The stage's reset: back to the first framing. */
  reset: number;
}

export default function ThenView({ lon, lat, zoom, reset }: ThenProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [year, setYear] = useState(OLD[0]!);
  const [split, setSplit] = useState(50);
  const [z, setZ] = useState(Z_START);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lastZoom = useRef(zoom.n);
  useEffect(() => {
    if (zoom.n === lastZoom.current) return;
    lastZoom.current = zoom.n;
    setZ((v) => Math.min(Z_MAX, Math.max(Z_MIN, v + (zoom.by > 1 ? 1 : -1))));
  }, [zoom]);
  useEffect(() => {
    setZ(Z_START);
    setSplit(50);
  }, [reset]);

  // A native range follows a finger only from its thumb on iOS, and the thumb here is invisible, so the
  // picture tracks the pointer itself. A sideways drag moves the line from the first move; a tap jumps it;
  // an upward or downward swipe is the page's scroll (touch-action pan-y), which cancels the pointer.
  const drag = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const splitAt = (clientX: number) => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0) setSplit(Math.round(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))));
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: e.pointerType === "mouse" };
    if (e.pointerType === "mouse") {
      e.currentTarget.setPointerCapture(e.pointerId);
      splitAt(e.clientX);
    }
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.on) {
      const dx = Math.abs(e.clientX - d.x);
      // Wait until the move says sideways; a vertical one is left to the scroll.
      if (dx === 0 || dx < Math.abs(e.clientY - d.y)) return;
      d.on = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    splitAt(e.clientX);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.on) splitAt(e.clientX);
    drag.current = null;
  };
  const onCancel = () => {
    drag.current = null;
  };

  const tiles = size ? tilesAround(lon, lat, z, size.w, size.h) : [];
  const layer = (y: number) =>
    tiles.map((tl) => (
      <img
        key={`${y}/${z}/${tl.x}/${tl.y}`}
        src={aerialUrl(y, z, tl.x, tl.y)}
        alt=""
        draggable={false}
        decoding="async"
        {...stylex.props(s.tile, xy(tl.left, tl.top))}
      />
    ));
  return (
    <div ref={box} {...stylex.props(s.box)}>
      <div aria-hidden="true" {...stylex.props(s.layer)}>
        {layer(year)}
      </div>
      <div aria-hidden="true" {...stylex.props(s.layer, clip(split))}>
        {layer(AERIAL_NOW)}
      </div>
      <div aria-hidden="true" {...stylex.props(s.line, at(split))}>
        <span {...stylex.props(s.knob, focused && s.knobFocus)}>⇆</span>
      </div>
      <div aria-hidden="true" {...stylex.props(s.lot)} />
      {/* The whole picture is the slider: a drag anywhere moves the line (the pad), and the keys move it
          too (the range, which the pointer passes through). */}
      <div
        aria-hidden="true"
        data-then-pad=""
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel}
        {...stylex.props(s.pad)}
      />
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={split}
        onChange={(e) => setSplit(Number(e.currentTarget.value))}
        onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
        aria-label={m.bld_then_slider({ old: year, now: AERIAL_NOW })}
        aria-valuetext={m.bld_then_slider_value({ pct: split })}
        {...stylex.props(s.range)}
      />
      <div {...stylex.props(s.years)} role="group" aria-label={m.bld_then_years()}>
        {OLD.map((y) => (
          <button
            key={y}
            type="button"
            aria-pressed={y === year}
            onClick={() => setYear(y)}
            {...stylex.props(s.year, y === year && s.yearOn)}
          >
            {y}
          </button>
        ))}
      </div>
      <span aria-hidden="true" {...stylex.props(s.tag, s.tagL)}>
        {year}
      </span>
      <span aria-hidden="true" {...stylex.props(s.tag, s.tagR)}>
        {AERIAL_NOW}
      </span>
      <div {...stylex.props(s.legend)}>
        <span {...stylex.props(s.attr)}>{year < 1990 ? m.bld_then_credit_old() : m.bld_then_credit()}</span>
      </div>
    </div>
  );
}

const s = stylex.create({
  box: {
    position: "absolute",
    inset: 0,
    zIndex: 0,
    overflow: "hidden",
    backgroundColor: color.void,
    userSelect: "none",
  },
  layer: { position: "absolute", inset: 0, pointerEvents: "none" },
  tile: { position: "absolute", width: "256px", height: "256px", maxWidth: "none" },
  line: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: layout.hairline,
    backgroundColor: color.fg,
    pointerEvents: "none",
    display: "grid",
    placeItems: "center",
    // The knob sits low, so the ring on the lot at the center stays in sight.
    gridTemplateRows: "3fr auto 1fr",
  },
  knob: {
    gridRow: 2,
    display: "grid",
    placeItems: "center",
    width: layout.hit,
    height: layout.hit,
    transform: "translateX(-50%)",
    marginLeft: layout.hairline,
    backgroundColor: color.instrument,
    color: color.fg,
    borderRadius: shape.radius, borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.fg,
    fontSize: t.sm,
    lineHeight: 1,
  },
  // The lot: a ring at its center point, the same in both pictures.
  lot: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: space.s6,
    height: space.s6,
    transform: "translate(-50%, -50%)",
    pointerEvents: "none",
    borderWidth: "2px",
    borderStyle: "solid",
    borderColor: color.sun,
    borderRadius: "50%", cornerShape: "round",
    boxShadow: `0 0 0 1px ${color.void}`,
  },
  range: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    margin: 0,
    opacity: 0,
    pointerEvents: "none",
  },
  pad: {
    position: "absolute",
    inset: 0,
    cursor: "ew-resize",
    touchAction: "pan-y",
  },
  knobFocus: { outline: `2px solid ${color.ice}` },
  // On a phone the view switch takes the top's whole width, so the years sit at the bottom left,
  // above the credit, and stand in for the old picture's tag.
  years: {
    position: "absolute",
    left: { default: space.s4, [media.phone]: space.s2 },
    top: { default: space.s3, [media.phone]: "auto" },
    bottom: { default: "auto", [media.phone]: layout.touch },
    zIndex: 1,
    display: "flex",
    borderRadius: shape.radius, borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: color.instrument,
  },
  year: {
    appearance: "none",
    borderWidth: 0,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: color.fg3,
    font: "inherit",
    fontSize: t.sm,
    paddingBlock: space.s1,
    paddingInline: space.s3,
    cursor: "pointer",
    fontVariantNumeric: "tabular-nums",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
  yearOn: { backgroundColor: color.raise, color: color.fg },
  tag: {
    position: "absolute",
    bottom: layout.touch,
    paddingBlock: space.s0,
    paddingInline: space.s2,
    pointerEvents: "none",
    backgroundColor: color.instrument,
    color: color.fg,
    fontSize: t.sm,
    fontWeight: t.w500,
    fontVariantNumeric: "tabular-nums",
  },
  tagL: { left: space.s4, display: { default: null, [media.phone]: "none" } },
  tagR: { right: { default: space.s4, [media.phone]: space.s2 } },
  legend: {
    position: "absolute",
    right: { default: space.s4, [media.phone]: space.s2 },
    left: { default: null, [media.phone]: space.s2 },
    bottom: { default: space.s2, [media.phone]: space.s2 },
    display: "flex",
    flexWrap: "wrap",
    gap: { default: space.s4, [media.phone]: `${space.s1} ${space.s3}` },
    alignItems: "center",
    fontSize: t.sm,
    color: color.fg2,
    backgroundColor: color.instrument,
    paddingBlock: space.s1,
    paddingInline: space.s3,
    borderRadius: shape.radius, borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    pointerEvents: "none",
  },
  attr: { color: color.fg3 },
});

const xy = stylex.create({
  at: (left: number, top: number) => ({ transform: `translate(${left}px, ${top}px)`, left: 0, top: 0 }),
}).at;
const clip = stylex.create({ at: (pct: number) => ({ clipPath: `inset(0 0 0 ${pct}%)` }) }).at;
const at = stylex.create({ at: (pct: number) => ({ left: `${pct}%` }) }).at;
