// Split-view historical vs current aerials on the building stage (lazy-loaded on its own chunk).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { AERIAL_NOW, AERIAL_YEARS, aerialUrl, tilesAround, Z_MAX, Z_MIN } from "../../../lib/aerial";
import { m } from "../../../paraglide/messages.js";

const Z_START = 18, OLD = AERIAL_YEARS.filter((y) => y !== AERIAL_NOW);

export interface ThenProps { lon: number; lat: number; zoom: { n: number; by: number }; reset: number }

export default function ThenView({ lon, lat, zoom, reset }: ThenProps) {
  const box = useRef<HTMLDivElement>(null), lastZoom = useRef(zoom.n);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [year, setYear] = useState(OLD[0]!), [split, setSplit] = useState(50), [z, setZ] = useState(Z_START), [focused, setFocused] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (zoom.n === lastZoom.current) return;
    lastZoom.current = zoom.n;
    setZ((v) => Math.min(Z_MAX, Math.max(Z_MIN, v + (zoom.by > 1 ? 1 : -1))));
  }, [zoom]);
  useEffect(() => { setZ(Z_START); setSplit(50); }, [reset]);

  const tiles = size ? tilesAround(lon, lat, z, size.w, size.h) : [];
  const layer = (y: number) => tiles.map((tl) => (
    <img key={`${y}/${z}/${tl.x}/${tl.y}`} src={aerialUrl(y, z, tl.x, tl.y)} alt="" draggable={false} decoding="async" {...stylex.props(s.tile, xy(tl.left, tl.top))} />
  ));
  return (
    <div ref={box} {...stylex.props(s.box)}>
      <div aria-hidden="true" {...stylex.props(s.layer)}>{layer(year)}</div>
      <div aria-hidden="true" {...stylex.props(s.layer, clip(split))}>{layer(AERIAL_NOW)}</div>
      <div aria-hidden="true" {...stylex.props(s.line, at(split))}><span {...stylex.props(s.knob, focused && s.knobFocus)}>⇆</span></div>
      <div aria-hidden="true" {...stylex.props(s.lot)} />
      <input type="range" min={0} max={100} step={1} value={split}
        onChange={(e) => setSplit(Number(e.currentTarget.value))}
        onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))} onBlur={() => setFocused(false)}
        aria-label={m.bld_then_slider({ old: year, now: AERIAL_NOW })} aria-valuetext={m.bld_then_slider_value({ pct: split })}
        {...stylex.props(s.range)} />
      <div {...stylex.props(s.years)} role="group" aria-label={m.bld_then_years()}>
        {OLD.map((y) => <button key={y} type="button" aria-pressed={y === year} onClick={() => setYear(y)} {...stylex.props(s.year, y === year && s.yearOn)}>{y}</button>)}
      </div>
      <span aria-hidden="true" {...stylex.props(s.tag, s.tagL)}>{year}</span>
      <span aria-hidden="true" {...stylex.props(s.tag, s.tagR)}>{AERIAL_NOW}</span>
      <div {...stylex.props(s.legend)}><span {...stylex.props(s.attr)}>{year < 1990 ? m.bld_then_credit_old() : m.bld_then_credit()}</span></div>
    </div>
  );
}

const s = stylex.create({
  box: { position: "absolute", inset: 0, zIndex: 0, overflow: "hidden", backgroundColor: color.void, userSelect: "none" },
  layer: { position: "absolute", inset: 0, pointerEvents: "none" },
  tile: { position: "absolute", width: "256px", height: "256px", maxWidth: "none" },
  line: { position: "absolute", top: 0, bottom: 0, width: layout.hairline, backgroundColor: color.fg, pointerEvents: "none", display: "grid", placeItems: "center", gridTemplateRows: "3fr auto 1fr" },
  knob: { gridRow: 2, display: "grid", placeItems: "center", width: layout.hit, height: layout.hit, transform: "translateX(-50%)", marginLeft: layout.hairline, backgroundColor: color.instrument, color: color.fg, borderRadius: shape.radius, borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.fg, fontSize: t.sm, lineHeight: 1 },
  lot: { position: "absolute", left: "50%", top: "50%", width: space.s6, height: space.s6, transform: "translate(-50%, -50%)", pointerEvents: "none", borderWidth: "2px", borderStyle: "solid", borderColor: color.sun, borderRadius: "50%", cornerShape: "round", boxShadow: `0 0 0 1px ${color.void}` },
  range: { position: "absolute", inset: 0, width: "100%", height: "100%", margin: 0, opacity: 0, cursor: "ew-resize", touchAction: "pan-y" },
  knobFocus: { outline: `2px solid ${color.ice}` },
  years: { position: "absolute", left: { default: space.s4, [media.phone]: space.s2 }, top: { default: space.s3, [media.phone]: "auto" }, bottom: { default: "auto", [media.phone]: layout.touch }, zIndex: 1, display: "flex", borderRadius: shape.radius, borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, backgroundColor: color.instrument },
  year: { appearance: "none", borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg3, font: "inherit", fontSize: t.sm, paddingBlock: space.s1, paddingInline: space.s3, cursor: "pointer", fontVariantNumeric: "tabular-nums", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  yearOn: { backgroundColor: color.raise, color: color.fg },
  tag: { position: "absolute", bottom: layout.touch, paddingBlock: space.s0, paddingInline: space.s2, pointerEvents: "none", backgroundColor: color.instrument, color: color.fg, fontSize: t.sm, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  tagL: { left: space.s4, display: { default: null, [media.phone]: "none" } },
  tagR: { right: { default: space.s4, [media.phone]: space.s2 } },
  legend: { position: "absolute", right: { default: space.s4, [media.phone]: space.s2 }, left: { default: null, [media.phone]: space.s2 }, bottom: space.s2, display: "flex", flexWrap: "wrap", gap: { default: space.s4, [media.phone]: `${space.s1} ${space.s3}` }, alignItems: "center", fontSize: t.sm, color: color.fg2, backgroundColor: color.instrument, paddingBlock: space.s1, paddingInline: space.s3, borderRadius: shape.radius, borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, pointerEvents: "none" },
  attr: { color: color.fg3 },
});

const xy = stylex.create({ at: (left: number, top: number) => ({ transform: `translate(${left}px, ${top}px)`, left: 0, top: 0 }) }).at;
const clip = stylex.create({ at: (pct: number) => ({ clipPath: `inset(0 0 0 ${pct}%)` }) }).at;
const at = stylex.create({ at: (pct: number) => ({ left: `${pct}%` }) }).at;
