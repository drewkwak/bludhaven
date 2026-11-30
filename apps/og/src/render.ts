// Draws a Card as a 1200x630 PNG: satori lays it out as SVG, resvg rasterizes it. Colors come from
// palettes.json (C6), the same file the map and posters read. Inter sets the words, as in the app;
// IBM Plex Mono sets the labels and identifiers, like the readouts of an operations console.
//
// The right third is a map: every 2020 neighborhood of the city (nta.gen.json, drawn once from the
// city's boundaries by scripts/nta-map.py), the page's own neighborhood lit, and a crosshair on the
// address. Phones show a card about a quarter of its size, so nothing on it is set under 22px.
import satori, { init as initSatori } from "satori/standalone";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import palettes from "@bludhaven/ui/palettes.json";
import { BRAND_NAME, LOCKUP } from "@bludhaven/ui/brand";
import type { Card, Tone } from "./card";
import { FACT_MAX } from "./card";
import NTA from "./nta.gen.json";

export const WIDTH = 1200;
export const HEIGHT = 630;
/** The map panel's width; the words get the rest. */
const MAP_W = 440;
const PAD = 60;
const TEXT_W = WIDTH - MAP_W - PAD * 2;

const P = palettes.dark;
const C = {
  page: P.region,
  bg: P.water, panel: P.water, land: P.land, coast: P.coast,
  fg: P.chart.fg, fg2: P.chart.fg2, fg3: P.chart.fg3, rule: P.chart.rule, rule2: P.chart.rule2,
  lit: P.overlay, mark: P.selection, deep: P.withinMarginDot,
};
const TONE: Record<Tone, string> = { worse: P.change[6]!, better: P.amount[4]!, typical: P.lane };
const MONO = "Plex Mono";

type Node = { type: string; props: Record<string, unknown> };
const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({ type, props: { style, children } });
const svg = (type: string, props: Record<string, unknown>, children?: unknown): Node => ({ type, props: { ...props, children } });

// --- the map -------------------------------------------------------------------------------------

/** [lon, lat] to the neighborhood file's 1000-unit frame (equirectangular at lat0, y down). */
export function project([lon, lat]: [number, number]): [number, number] {
  const [minx, , , maxy] = NTA.bbox;
  const k = Math.cos((NTA.lat0 * Math.PI) / 180);
  const s = 1000 / Math.max((NTA.bbox[2]! - minx!) * k, maxy! - NTA.bbox[1]!);
  return [(lon - minx!) * k * s, (maxy! - lat) * s];
}

/** The window of the frame the panel shows: the whole city, or a few miles around the place. */
function view(card: Card): { x: number; y: number; w: number; h: number } {
  const aspect = MAP_W / HEIGHT;
  const lit = NTA.nta.filter((n) => card.map.nta.includes(n.id));
  let cx: number, cy: number, h: number;
  const pins = card.map.pins ?? [];
  if (pins.length) {
    // Every pin in view with room around them, close enough in that two homes a block apart stay apart.
    const ps = pins.map((p) => project(p.at));
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    cx = (Math.min(...xs) + Math.max(...xs)) / 2; cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    h = Math.min(1000, Math.max(140, (Math.max(...ys) - Math.min(...ys)) * 2.6, ((Math.max(...xs) - Math.min(...xs)) * 2.6) / aspect));
  } else if (card.map.at) {
    [cx, cy] = project(card.map.at);
    h = 300;
  } else if (lit.length) {
    // Fit the lit neighborhoods, with room around them.
    const xs: number[] = [], ys: number[] = [];
    for (const n of lit) for (const m of n.d.matchAll(/(-?\d+) (-?\d+)/g)) { xs.push(+m[1]!); ys.push(+m[2]!); }
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    h = Math.min(1000, Math.max(300, (y1 - y0) * 2.2, ((x1 - x0) * 2.2) / aspect));
  } else {
    // The whole city: the five boroughs fill the panel's height.
    cx = 600; cy = 470; h = 860;
  }
  const w = h * aspect;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function map(card: Card): Node {
  const v = view(card);
  const k = HEIGHT / v.h; // frame units to pixels
  const lit = new Set(card.map.nta);
  const stroke = (px: number) => px / k;
  const paths = NTA.nta.map((n) =>
    svg("path", { d: n.d, fill: lit.has(n.id) ? C.lit : C.land, "fill-opacity": lit.has(n.id) ? 0.24 : 1, stroke: lit.has(n.id) ? C.lit : C.bg, "stroke-width": stroke(lit.has(n.id) ? 2 : 1), "stroke-linejoin": "round" }));
  // Lit outlines go on top, so a neighbor's edge never cuts through them.
  const outlines = NTA.nta.filter((n) => lit.has(n.id)).map((n) => svg("path", { d: n.d, fill: "none", stroke: C.lit, "stroke-width": stroke(2.5), "stroke-linejoin": "round" }));
  const marks: Node[] = [];
  if (card.map.at) {
    const [x, y] = project(card.map.at);
    const r = stroke(1);
    marks.push(
      // Crosshair across the whole panel, broken around the point.
      svg("path", { d: `M${v.x} ${y}H${x - 26 * r}M${x + 26 * r} ${y}H${v.x + v.w}M${x} ${v.y}V${y - 26 * r}M${x} ${y + 26 * r}V${v.y + v.h}`, stroke: C.fg3, "stroke-opacity": 0.55, "stroke-width": r, "stroke-dasharray": `${4 * r} ${4 * r}` }),
      svg("circle", { cx: x, cy: y, r: 16 * r, fill: "none", stroke: C.mark, "stroke-width": 2 * r }),
      svg("circle", { cx: x, cy: y, r: 5 * r, fill: C.mark }),
    );
  }
  for (const p of card.map.pins ?? []) {
    const [x, y] = project(p.at);
    const r = stroke(1);
    marks.push(svg("circle", { cx: x, cy: y, r: 9 * r, fill: C.mark, stroke: C.bg, "stroke-width": 2 * r }));
  }
  return svg("svg", { width: MAP_W, height: HEIGHT, viewBox: `${v.x} ${v.y} ${v.w} ${v.h}` }, [...paths, ...outlines, ...marks]);
}

/** "40.7485° N  73.9857° W". */
const coords = ([lon, lat]: [number, number]) => `${lat.toFixed(4)}° N  ${Math.abs(lon).toFixed(4)}° W`;

/** The pins' letters, set as text over the map (resvg has no fonts of its own for SVG text). */
function pinLabels(card: Card): Node[] {
  const v = view(card);
  const k = HEIGHT / v.h;
  return (card.map.pins ?? []).map((p) => {
    const [x, y] = project(p.at);
    const px = (x - v.x) * k, py = (y - v.y) * k;
    return el("div", { position: "absolute", left: px + 14, top: py - 46, width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center",
      backgroundColor: C.mark, color: C.page, fontFamily: MONO, fontSize: 26, fontWeight: 500 }, p.label);
  });
}

function mapPanel(card: Card): Node {
  const tick = (pos: Record<string, number>, edges: Record<string, string>) =>
    el("div", { position: "absolute", width: 18, height: 18, ...pos, ...edges });
  const line = `2px solid ${C.fg3}`;
  return el("div", { position: "absolute", left: WIDTH - MAP_W, top: 0, width: MAP_W, height: HEIGHT, display: "flex", backgroundColor: C.panel, borderLeft: `1px solid ${C.rule2}` }, [
    map(card),
    // Registration marks in the corners, as on a plotted sheet.
    tick({ left: 20, top: 20 }, { borderLeft: line, borderTop: line }),
    tick({ right: 20, top: 20 }, { borderRight: line, borderTop: line }),
    tick({ left: 20, bottom: 20 }, { borderLeft: line, borderBottom: line }),
    tick({ right: 20, bottom: 20 }, { borderRight: line, borderBottom: line }),
    ...pinLabels(card),
    el("div", { position: "absolute", left: 32, top: 30, fontFamily: MONO, fontSize: 22, fontWeight: 500, color: C.fg2, letterSpacing: 1, backgroundColor: C.panel, padding: "2px 8px" }, card.ref),
    card.map.at
      ? el("div", { position: "absolute", left: 32, bottom: 30, fontFamily: MONO, fontSize: 22, color: C.fg2, backgroundColor: C.panel, padding: "2px 8px" }, coords(card.map.at))
      : el("div", {}),
  ]);
}

// --- the words -----------------------------------------------------------------------------------

function fact(f: Card["facts"][number], size: number, lines: number): Node {
  return el("div", { display: "flex", gap: 20 }, [
    el("div", { width: 5, backgroundColor: TONE[f.tone], flexShrink: 0 }),
    el("div", { display: "flex", flexDirection: "column", gap: 6, width: TEXT_W - 25 }, [
      el("div", { fontFamily: MONO, fontSize: 22, fontWeight: 500, color: C.fg3, letterSpacing: 1.5, textTransform: "uppercase" }, f.tag),
      el("div", { fontSize: size, lineHeight: 1.22, color: C.fg, lineClamp: lines, display: "block" }, f.text),
    ]),
  ]);
}

/** The Pier lockup, h pixels tall: ink, the pilings under water, the waterline in the overlay ice. */
function logo(h: number): Node {
  const k = h / LOCKUP.height;
  return svg("svg", { width: LOCKUP.width * k, height: h, viewBox: LOCKUP.viewBox, "aria-label": BRAND_NAME }, [
    svg("path", { d: LOCKUP.paths.fg, fill: C.fg }),
    svg("path", { d: LOCKUP.paths.deep, fill: C.deep }),
    svg("path", { d: LOCKUP.paths.ice, fill: C.lit }),
  ]);
}

export function cardTree(card: Card): Node {
  const long = card.title.length > 26;
  // Two short facts at 30px, or one longer one at 32px over three lines.
  const two = card.facts.length > 1 && card.facts.every((f) => f.text.length <= FACT_MAX);
  const facts = two ? card.facts.slice(0, 2) : card.facts.slice(0, 1);
  return el("div", { width: WIDTH, height: HEIGHT, display: "flex", position: "relative", backgroundColor: C.page, color: C.fg, fontFamily: "Inter" }, [
    // The frame holds no padding: satori adds padding to a fixed height, so the margins sit on an inner box.
    el("div", { position: "absolute", left: PAD, top: 48, width: TEXT_W, height: HEIGHT - 48 - 52, display: "flex", flexDirection: "column", justifyContent: "space-between" }, [
      el("div", { display: "flex", flexDirection: "column" }, [
        logo(40),
        el("div", { marginTop: 34, fontFamily: MONO, fontSize: 22, fontWeight: 500, color: C.lit, letterSpacing: 1.5, textTransform: "uppercase", lineClamp: 1, display: "block" }, card.kicker),
        el("div", { marginTop: 10, fontSize: long ? 54 : 66, fontWeight: 600, letterSpacing: long ? -1.4 : -2, lineHeight: 1.04, lineClamp: 2, display: "block" }, card.title),
        el("div", { marginTop: 14, fontSize: 26, color: C.fg2, lineHeight: 1.3, lineClamp: 1, display: "block" }, card.sub),
      ]),
      el("div", { display: "flex", flexDirection: "column", gap: 22, paddingTop: 24, borderTop: `1px solid ${C.rule2}` }, facts.map((f) => fact(f, two ? 30 : 32, two ? 2 : 3))),
    ]),
    mapPanel(card),
  ]);
}

let ready: Promise<void> | undefined;

/** Fonts and the two wasm modules, passed in so the Worker and Bun can each load them their own way. */
export interface Assets {
  layout: WebAssembly.Module | BufferSource;
  resvg: WebAssembly.Module | BufferSource;
  regular: ArrayBuffer;
  semibold: ArrayBuffer;
  mono: ArrayBuffer;
  monoMedium: ArrayBuffer;
}

export async function renderPng(card: Card, a: Assets): Promise<Uint8Array> {
  ready ??= Promise.all([initSatori(a.layout as never), initWasm(a.resvg as never)]).then(() => undefined);
  await ready;
  const out = await satori(cardTree(card) as never, {
    width: WIDTH, height: HEIGHT,
    fonts: [
      { name: "Inter", data: a.regular, weight: 400, style: "normal" },
      { name: "Inter", data: a.semibold, weight: 600, style: "normal" },
      { name: MONO, data: a.mono, weight: 400, style: "normal" },
      { name: MONO, data: a.monoMedium, weight: 500, style: "normal" },
    ],
  });
  return new Resvg(out, { fitTo: { mode: "width", value: WIDTH } }).render().asPng();
}
