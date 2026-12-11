// Draws a Card as a 1200x630 PNG: satori lays it out as SVG, resvg rasterizes it. Colors come from
// palettes.json (C6), the same file the map and posters read; the words are set in Hanken Grotesk,
// the app's font, as static 400/500/600 cuts (satori reads no variable fonts or woff2).
//
// The look is the app's own scene: the whole card is the city, raised off the water like a slab,
// and a frosted pane floats over it at top left with the logo, the title, one line and the page's
// top facts. The page's place sits to the right of the pane, its neighborhood lit.
//
// Phones show a card at about a third of its size, so nothing is set under 19px. iMessage and X lay
// the page title or the domain over the bottom-left corner, so the pane always ends above it.
import satori, { init as initSatori } from "satori/standalone";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import palettes from "@bludhaven/ui/palettes.json";
import { BRAND_NAME, LOCKUP } from "@bludhaven/ui/brand";
import type { Card, Tone } from "./card";
import NTA from "./nta.gen.json";

export const WIDTH = 1200;
export const HEIGHT = 630;
const FONT = "Hanken";

/** The card's theme. Light reads best against both light and dark chat apps. */
const THEME = "light" as "light" | "dark";
const P = palettes[THEME];
const dark = THEME === "dark";
/** "#rrggbb" at an alpha, so every tint is one of the palette's own colors. */
export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
/** One step of a palette ramp. */
const pick = (ramp: string[], i: number) => ramp[i] ?? ramp[ramp.length - 1] ?? P.chart.fg3;
const C = {
  water: P.water, land: P.land, coast: P.coast, park: pick(P.amount, 3),
  fg: P.chart.fg, fg2: P.chart.fg2, fg3: P.chart.fg3, ice: P.overlay, deep: P.withinMarginDot,
  // The raised neighborhood: its sides, its top, its edge. The building column: its sides and top.
  lit: pick(P.count, 5), litTop: pick(P.count, dark ? 6 : 2), litEdge: P.overlay,
  mark: P.overlay, markTop: dark ? P.selection : pick(P.count, 4),
  glass: dark ? alpha(P.region, 0.88) : alpha(P.land, 0.9), well: alpha(P.chart.fg, dark ? 0.06 : 0.045), edge: alpha(P.chart.fg, 0.08),
  shadow: dark ? P.water : P.chart.fg,
};
const TONE: Record<Tone, string> = { worse: pick(P.change, 6), better: P.chart.fg3, typical: P.chart.fg3 };
// A soft shadow from rounded rings behind the pane, each a little lower and wider at a low alpha:
// the look of a wide blur without one (resvg takes seconds over a 56px blur, plain shapes take none).
const RINGS: [number, number, number][] = [[1, 1, 0.05], [4, 3, 0.03], [9, 7, 0.022], [15, 11, 0.018], [22, 15, 0.015], [30, 19, 0.012], [38, 23, 0.01]];
const ringsBehind = (radius: number) => RINGS.map(([y, s, a]) => el("div", { position: "absolute", left: -s, right: -s, top: -s + y, bottom: -s - y,
  borderRadius: radius + s, backgroundColor: alpha(C.shadow, dark ? Math.min(1, a * 4) : a) }));
/** A small shadow for chips over the map. */
const SHADOW = `0 0 0 1px ${alpha(C.shadow, dark ? 0.5 : 0.08)}, 0 2px 4px ${alpha(C.shadow, dark ? 0.4 : 0.12)}`;

/** The pane: where it sits, how wide, and the line it must end above (the apps' caption band). */
const PANE = { x: 28, y: 28, w: 568, pad: 34, bottom: 530 };
const INNER = PANE.w - PANE.pad * 2;
/** Where the page's place lands on the card: right of the pane, a little above the middle. */
const FOCUS = { x: 900, y: 300 };
/** The whole city's middle lands here. */
const CITY = { x: 905, y: 335 };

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

// The map is a model of the city seen from the south-southwest: the frame is turned so Manhattan's
// avenues run straight up, then squashed so the ground lies back. The land is a slab with depth; the
// page's neighborhood stands raised in the overlay ice, and a building rises as a column as many
// floors tall as it is.
const TURN = (-29 * Math.PI) / 180;
const TILT = 0.56;
const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];
/** Frame units to the model's ground plane, before the window. */
export const ground = ([x, y]: [number, number]): [number, number] => [x * COS - y * SIN, (x * SIN + y * COS) * TILT];
const GROUND = `matrix(${COS} ${SIN * TILT} ${-SIN} ${COS * TILT} 0 0)`;

/** The points of a path ("M1 2L3 4..."), in frame units. */
const coords = (d: string) => [...d.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);

/** A ring's area in frame units (shoelace). */
function area(ring: string) {
  const p = coords(ring);
  let a = 0;
  p.forEach(([x1, y1], i) => { const [x2, y2] = p[(i + 1) % p.length] ?? [x1, y1]; a += x1 * y2 - x2 * y1; });
  return Math.abs(a / 2);
}

/** The box around some frame points, on the ground plane. */
function box(pts: [number, number][]) {
  const g = pts.map(ground);
  const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
const points = (ids: string[]) =>
  NTA.nta.filter((n) => ids.includes(n.id)).flatMap((n) => coords(n.d));

/** The window on the ground plane: a few miles around the place, or the whole city. */
export function view(card: Card): { x: number; y: number; w: number; h: number; city: boolean } {
  const aspect = WIDTH / HEIGHT;
  // Room right of the pane, in pixels: the place must fit there, not under the glass.
  const room = { w: WIDTH - PANE.x - PANE.w - 60, h: HEIGHT - 140 };
  const pins = card.map.pins ?? [];
  const lit = points(card.map.nta);
  let b: ReturnType<typeof box>, min: number, at = FOCUS;
  if (pins.length) { b = box(pins.map((p) => project(p.at))); min = 110; }
  else if (card.map.at) { b = box([project(card.map.at)]); min = 190; }
  else if (lit.length) { b = box(lit); min = 200; }
  else { b = box(NTA.nta.flatMap((n) => coords(n.d))); min = 0; at = CITY; }
  const city = at === CITY;
  const fx = (b.x0 + b.x1) / 2, fy = (b.y0 + b.y1) / 2;
  const h = city ? (b.y1 - b.y0) * 1.12 : Math.max(min, ((b.y1 - b.y0) * HEIGHT * 1.5) / room.h, ((b.x1 - b.x0) * HEIGHT * 1.5) / room.w);
  const k = HEIGHT / h; // pixels per ground unit
  return { x: fx - at.x / k, y: fy - at.y / k, w: h * aspect, h, city };
}

const BOROUGHS: [string, [number, number]][] = [
  ["Manhattan", [-73.935, 40.805]], ["Brooklyn", [-73.945, 40.645]], ["Queens", [-73.81, 40.715]], ["Bronx", [-73.85, 40.856]], ["Staten Island", [-74.12, 40.585]],
];

/** Each neighborhood's box on the ground plane, to leave out what a close view does not show. */
const BOXES = new Map(NTA.nta.map((n) => [n.id, box(coords(n.d))]));

function map(card: Card): Node[] {
  const v = view(card);
  const k = HEIGHT / v.h;
  const px = (n: number) => n / k;
  const lit = new Set(card.map.nta);
  // Only what the window shows (with room for the slab's side below it).
  const shown = NTA.nta.filter((n) => { const b = BOXES.get(n.id); return !!b && b.x1 >= v.x && b.x0 <= v.x + v.w && b.y1 >= v.y - px(40) && b.y0 <= v.y + v.h + px(40); });
  const all = shown.map((n) => n.d).join("");
  // The slab's side leaves out specks (marsh islands would stand as pillars).
  const solid = shown.flatMap((n) => n.d.split("M").filter((p) => p !== "" && area(p) > (v.city ? 250 : 4)).map((p) => `M${p}`)).join("");
  const on = (dy: number) => `translate(0 ${px(dy)}) ${GROUND}`;
  const depth = v.city ? 12 : 14;
  // The side: a copy of the land at every pixel of its depth.
  const side = (d: string, from: number, to: number, fill: string) =>
    Array.from({ length: to - from + 1 }, (_, i) => svg("path", { d, transform: on(to - i), fill }));
  const shapes: Node[] = [
    // A shadow on the water, then the slab's side, then the land on top.
    svg("path", { d: solid, transform: `translate(${px(10)} ${px(depth + 14)}) ${GROUND}`, fill: C.shadow, "fill-opacity": dark ? 0.45 : 0.07, stroke: C.shadow, "stroke-opacity": dark ? 0.45 : 0.07, "stroke-width": px(16) / TILT }),
    ...side(solid, 1, depth, C.coast),
    svg("path", { d: all, transform: GROUND, fill: C.land }),
    // Parks tinted; every neighborhood a hairline.
    ...shown.map((n) => svg("path", { d: n.d, transform: GROUND, fill: n.park ? C.park : "none", "fill-opacity": 0.18,
      stroke: C.coast, "stroke-opacity": 0.6, "stroke-width": px(0.9) / TILT, "stroke-linejoin": "round" })),
  ];
  // The page's neighborhood, raised.
  const rise = v.city ? 0 : 14;
  for (const n of shown.filter((x) => lit.has(x.id))) {
    shapes.push(...side(n.d, -rise + 1, 0, C.lit));
    shapes.push(svg("path", { d: n.d, transform: on(-rise), fill: C.litTop, stroke: C.litEdge, "stroke-width": px(1.6) / TILT, "stroke-linejoin": "round" }));
  }
  // A building: a column on its spot, about a pixel and a half a floor, drawn as a prism in window
  // units (its four sides back to front, then its top).
  const column = (at: [number, number], floors: number) => {
    const [x, y] = project(at);
    const s = px(7) / TILT;
    const foot = ([[-s, -s], [s, -s], [s, s], [-s, s]] as const).map(([dx, dy]) => ground([x + dx, y + dy]));
    const tall = Math.round(Math.min(150, Math.max(20, floors * 1.4))) + rise;
    const up = px(tall);
    const poly = (pts: (readonly [number, number])[]) => `M${pts.map((p) => `${p[0]} ${p[1]}`).join("L")}Z`;
    const faces = foot.map((p, i) => [p, foot[(i + 1) % 4] ?? p] as const).sort((f, g) => f[0][1] + f[1][1] - (g[0][1] + g[1][1]));
    for (const [p, q] of faces)
      shapes.push(svg("path", { d: poly([p, q, [q[0], q[1] - up], [p[0], p[1] - up]]), fill: C.mark, stroke: C.markTop, "stroke-opacity": 0.35, "stroke-width": px(0.8) }));
    shapes.push(svg("path", { d: poly(foot.map((p) => [p[0], p[1] - up] as const)), fill: C.markTop, stroke: C.mark, "stroke-width": px(1.2) }));
    return tall;
  };
  const tops: { at: [number, number]; up: number; label?: string }[] = [];
  if (card.map.at) tops.push({ at: card.map.at, up: column(card.map.at, card.map.floors ?? 6) });
  for (const p of card.map.pins ?? []) tops.push({ at: p.at, up: column(p.at, 6), label: p.label });
  const out: Node[] = [el("div", { position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, display: "flex" },
    svg("svg", { width: WIDTH, height: HEIGHT, viewBox: `${v.x} ${v.y} ${v.w} ${v.h}` }, shapes))];
  const screen = (ll: [number, number], up = 0) => { const [x, y] = ground(project(ll)); return [(x - v.x) * k, (y - v.y) * k - up] as const; };
  if (v.city)
    for (const [name, ll] of BOROUGHS) {
      const [x, y] = screen(ll);
      out.push(el("div", { position: "absolute", left: x - 100, top: y - 12, width: 200, display: "flex", justifyContent: "center",
        fontFamily: FONT, fontSize: 19, fontWeight: 600, letterSpacing: 2.6, color: C.fg3, textTransform: "uppercase" }, name));
    }
  // Pin letters over the columns' tops (resvg has no fonts of its own for SVG text).
  for (const [i, t] of tops.filter((t) => t.label).entries()) {
    const [x, y] = screen(t.at, t.up);
    out.push(el("div", { position: "absolute", left: x - 20 + (i % 2 ? 26 : -26), top: y - 54, width: 40, height: 40, borderRadius: 20, display: "flex", alignItems: "center", justifyContent: "center",
      backgroundColor: C.mark, color: C.land, fontFamily: FONT, fontSize: 24, fontWeight: 600, boxShadow: SHADOW }, t.label ?? ""));
  }
  return out;
}

// --- the pane ------------------------------------------------------------------------------------

/** Lines a text takes at a size and width: Hanken Grotesk averages about half an em a character. */
export const linesFor = (text: string, size: number, width: number, em = 0.45) => Math.max(1, Math.ceil((text.length * size * em) / width));

/** The title's size: as large as fits two lines. */
export function titleSize(title: string) {
  for (const s of [60, 54, 48, 42]) if (linesFor(title, s, INNER, 0.44) <= (s >= 54 ? 1 : 2)) return s;
  return 42;
}

const FACT = { tag: 19, text: 25, lead: 1.26, pad: 14, gap: 10 };
const factHeight = (text: string) => FACT.pad * 2 + FACT.tag * 1.25 + 4 + Math.min(2, linesFor(text, FACT.text, INNER - 36)) * FACT.text * FACT.lead;

/** The facts that fit above the caption band, best first. */
export function factsThatFit(card: Card): Card["facts"] {
  const size = titleSize(card.title);
  const top = PANE.y + PANE.pad + 34 + 24 + Math.min(2, linesFor(card.title, size, INNER, 0.44)) * size * 1.06 + 10 + 30 + 22;
  const out: Card["facts"] = [];
  let y = top;
  for (const f of card.facts.slice(0, 2)) {
    const h = factHeight(f.text) + (out.length ? FACT.gap : 0);
    if (y + h + PANE.pad > PANE.bottom) break;
    out.push(f);
    y += h;
  }
  return out;
}

/** The Pier lockup, h pixels tall: ink, the pilings under water, the waterline in the overlay ice. */
function logo(h: number): Node {
  const k = h / LOCKUP.height;
  return svg("svg", { width: LOCKUP.width * k, height: h, viewBox: LOCKUP.viewBox, "aria-label": BRAND_NAME }, [
    svg("path", { d: LOCKUP.paths.fg, fill: C.fg }),
    svg("path", { d: LOCKUP.paths.deep, fill: C.deep }),
    svg("path", { d: LOCKUP.paths.ice, fill: C.ice }),
  ]);
}

const text = (style: Record<string, unknown>, s: string, lines = 1) => el("div", { display: "block", lineClamp: lines, flexShrink: 0, width: INNER, ...style }, s);

function pane(card: Card): Node {
  const size = titleSize(card.title);
  return el("div", { position: "absolute", left: PANE.x, top: PANE.y, width: PANE.w, display: "flex" }, [...ringsBehind(30),
   el("div", { display: "flex", flexDirection: "column", width: PANE.w, padding: PANE.pad,
    borderRadius: 30, backgroundColor: C.glass, border: `1px solid ${C.edge}`, fontFamily: FONT, color: C.fg }, [
    // The logo and, across from it, what kind of page this is.
    el("div", { display: "flex", alignItems: "center", justifyContent: "space-between", width: INNER, height: 34, flexShrink: 0 }, [
      logo(32),
      el("div", { display: "block", lineClamp: 1, maxWidth: INNER - 160, fontSize: 20, fontWeight: 500, color: C.fg3 }, card.kicker),
    ]),
    text({ marginTop: 24, fontSize: size, fontWeight: 600, letterSpacing: -size * 0.025, lineHeight: 1.06 }, card.title, 2),
    text({ marginTop: 10, fontSize: 24, color: C.fg2, lineHeight: 1.25 }, card.sub),
    el("div", { display: "flex", flexDirection: "column", gap: FACT.gap, marginTop: 22, flexShrink: 0 }, factsThatFit(card).map((f) =>
      el("div", { display: "flex", flexDirection: "column", width: INNER, padding: `${FACT.pad}px 18px`, borderRadius: 18, backgroundColor: C.well }, [
        el("div", { fontSize: FACT.tag, fontWeight: 600, color: TONE[f.tone], lineHeight: 1.25 }, f.tag.charAt(0).toUpperCase() + f.tag.slice(1)),
        el("div", { display: "block", lineClamp: 2, marginTop: 4, fontSize: FACT.text, lineHeight: FACT.lead, color: C.fg }, f.text),
      ]))),
  ]),
  ]);
}

export function cardTree(card: Card): Node {
  return el("div", { width: WIDTH, height: HEIGHT, display: "flex", position: "relative", backgroundColor: C.water, fontFamily: FONT }, [...map(card), pane(card)]);
}

let ready: Promise<void> | undefined;

/** Fonts and the two wasm modules, passed in so the Worker and Bun can each load them their own way. */
export interface Assets {
  layout: WebAssembly.Module | BufferSource;
  resvg: WebAssembly.Module | BufferSource;
  regular: ArrayBuffer;
  medium: ArrayBuffer;
  semibold: ArrayBuffer;
}

export async function renderPng(card: Card, a: Assets): Promise<Uint8Array> {
  ready ??= Promise.all([initSatori(a.layout as never), initWasm(a.resvg as never)]).then(() => undefined);
  await ready;
  const out = await satori(cardTree(card) as never, {
    width: WIDTH, height: HEIGHT,
    fonts: [
      { name: FONT, data: a.regular, weight: 400, style: "normal" },
      { name: FONT, data: a.medium, weight: 500, style: "normal" },
      { name: FONT, data: a.semibold, weight: 600, style: "normal" },
    ],
  });
  return new Resvg(out, { fitTo: { mode: "width", value: WIDTH } }).render().asPng();
}
