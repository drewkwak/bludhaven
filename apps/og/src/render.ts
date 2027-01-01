// Draws a Card as a 1200x630 PNG: satori lays it out as SVG, resvg rasterizes it. The words are set
// in Hanken Grotesk, the app's font, as static 400/500/600 cuts (satori reads no variable fonts).
//
// The look is a poster: a field of Pier blue, the city in pale ice running off the right edge, and
// the words in white at top left. A page's place is lit in white and marked with a dot; the city
// fades into the field under the words. Colors are the app's ice pair (color.stylex.ts `ice`, light
// and dark) and palettes.json (C6).
//
// Phones show a card at about a third of its size, so nothing is set under 20px. iMessage and X lay
// the page title or the domain over the bottom-left corner, so the words always end above y = 530.
import satori, { init as initSatori } from "satori/standalone";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import palettes from "@bludhaven/ui/palettes.json";
import { BRAND_NAME, LOCKUP } from "@bludhaven/ui/brand";
import type { Card, Tone } from "./card";
import NTA from "./nta.gen.json";

export const WIDTH = 1200;
export const HEIGHT = 630;
export const FONT = "Hanken";

/** "#rrggbb" at an alpha. */
export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const D = palettes.dark;
export const C = {
  // The field is the app's light-theme ice (color.stylex.ts); the land its dark-theme ice.
  field: "#1b68a6",
  land: D.overlay,
  white: D.chart.fg,
};
const TONE: Record<Tone, string> = { worse: D.change[6] ?? C.land, better: C.land, typical: C.land };

/** Where the words sit, how wide they run, and the line they end above (the apps' caption band). */
const TEXT = { x: 60, y: 58, w: 620, bottom: 530 };
/** The city's size (to the card's height) and where its west and north edges land, in pixels. */
const HOME_FRAME = { scale: 1.43, x: 470, y: 120 };
const PAGE_FRAME = { scale: 1.2, x: 640, y: 60 };

export type Node = { type: string; props: Record<string, unknown> };
export const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({ type, props: { style, children } });
export const svg = (type: string, props: Record<string, unknown>, children?: unknown): Node => ({ type, props: { ...props, children } });

// --- the map -------------------------------------------------------------------------------------

/** [lon, lat] to the neighborhood file's 1000-unit frame (equirectangular at lat0, y down). */
export function project([lon, lat]: [number, number]): [number, number] {
  const [minx, , , maxy] = NTA.bbox;
  const k = Math.cos((NTA.lat0 * Math.PI) / 180);
  const s = 1000 / Math.max((NTA.bbox[2]! - minx!) * k, maxy! - NTA.bbox[1]!);
  return [(lon - minx!) * k * s, (maxy! - lat) * s];
}

/** The points of a path ("M1 2L3 4..."), in frame units. */
const coords = (d: string) => [...d.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
function box(pts: [number, number][]) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
const BOXES = new Map(NTA.nta.map((n) => [n.id, box(coords(n.d))]));
const CITY = box(NTA.nta.flatMap((n) => coords(n.d)));

/** The window of the frame the card shows: always the whole city, as on a poster. It runs off the
 * top, bottom and right edges; the home card sets Manhattan near the middle, and a page's card sits
 * the city further right so Staten Island stays clear of the longer words. */
export function view(card: Card): { x: number; y: number; w: number; h: number } {
  const home = !card.map.at && !card.map.nta.length && !(card.map.pins ?? []).length;
  const f = home ? HOME_FRAME : PAGE_FRAME;
  const h = (CITY.y1 - CITY.y0) / f.scale, k = HEIGHT / h;
  return { x: CITY.x0 - f.x / k, y: CITY.y0 + f.y / k, w: h * (WIDTH / HEIGHT), h };
}

function map(card: Card): Node[] {
  const v = view(card);
  const k = HEIGHT / v.h;
  const px = (n: number) => n / k;
  const lit = new Set(card.map.nta);
  // Only what the window shows.
  const shown = NTA.nta.filter((n) => {
    const b = BOXES.get(n.id);
    return !!b && b.x1 >= v.x && b.x0 <= v.x + v.w && b.y1 >= v.y && b.y0 <= v.y + v.h;
  });
  const shapes: Node[] = shown.map((n) => svg("path", { d: n.d, fill: lit.has(n.id) ? C.white : C.land, "fill-opacity": n.park && !lit.has(n.id) ? 0.8 : 1,
    stroke: C.field, "stroke-width": px(1.4), "stroke-linejoin": "round" }));
  const dot = ([x, y]: [number, number]) => [
    svg("circle", { cx: x, cy: y, r: px(12), fill: C.white, "fill-opacity": 0.35 }),
    svg("circle", { cx: x, cy: y, r: px(5.5), fill: C.white, stroke: C.field, "stroke-width": px(2) }),
  ];
  if (card.map.at) shapes.push(...dot(project(card.map.at)));
  for (const p of card.map.pins ?? []) shapes.push(...dot(project(p.at)));
  const out: Node[] = [el("div", { position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, display: "flex" },
    svg("svg", { width: WIDTH, height: HEIGHT, viewBox: `${v.x} ${v.y} ${v.w} ${v.h}` }, shapes))];
  // Pin letters beside their dots (resvg has no fonts of its own for SVG text).
  (card.map.pins ?? []).forEach((p, i) => {
    const [x, y] = project(p.at);
    const sx = (x - v.x) * k, sy = (y - v.y) * k;
    out.push(el("div", { position: "absolute", left: sx + (i % 2 ? 12 : -48), top: sy - 18, width: 36, height: 36, borderRadius: 18, display: "flex", alignItems: "center",
      justifyContent: "center", backgroundColor: C.white, color: C.field, fontFamily: FONT, fontSize: 22, fontWeight: 600 }, p.label));
  });
  return out;
}

// --- the words -----------------------------------------------------------------------------------

/** Lines a text takes at a size and width: Hanken Grotesk averages a little under half an em a character. */
export const linesFor = (text: string, size: number, width: number, em = 0.46) => Math.max(1, Math.ceil((text.length * size * em) / width));

/** The title's size: as large as fits two lines. */
export function titleSize(title: string) {
  for (const s of [78, 70, 62, 54]) if (linesFor(title, s, TEXT.w) <= 2) return s;
  return 46;
}

const FACT = { tag: 21, text: 27, lead: 1.25, gap: 18 };
const factHeight = (text: string) => FACT.tag * 1.25 + 4 + Math.min(2, linesFor(text, FACT.text, TEXT.w)) * FACT.text * FACT.lead;

/** Where the words above the facts end, in pixels. */
function headEnd(card: Card) {
  const size = titleSize(card.title);
  return TEXT.y + 46 + (card.kicker ? 40 + 30 : 42) + Math.min(2, linesFor(card.title, size, TEXT.w)) * size * 1.04 + (card.sub ? 14 + 34 : 0);
}

/** The facts that fit above the caption band, best first. */
export function factsThatFit(card: Card): Card["facts"] {
  const out: Card["facts"] = [];
  let y = headEnd(card) + 26;
  for (const f of card.facts.slice(0, 2)) {
    const h = factHeight(f.text) + (out.length ? FACT.gap : 0);
    if (y + h > TEXT.bottom) break;
    out.push(f);
    y += h;
  }
  return out;
}

/** The Pier lockup in white, the waterline in ice, the pilings under water half-white. */
export function logo(h: number): Node {
  const k = h / LOCKUP.height;
  return svg("svg", { width: LOCKUP.width * k, height: h, viewBox: LOCKUP.viewBox, "aria-label": BRAND_NAME }, [
    svg("path", { d: LOCKUP.paths.fg, fill: C.white }),
    svg("path", { d: LOCKUP.paths.deep, fill: alpha(C.white, 0.6) }),
    svg("path", { d: LOCKUP.paths.ice, fill: C.land }),
  ]);
}

const line = (style: Record<string, unknown>, s: string, lines = 1) => el("div", { display: "block", lineClamp: lines, flexShrink: 0, width: TEXT.w, ...style }, s);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function words(card: Card): Node {
  const size = titleSize(card.title);
  return el("div", { position: "absolute", left: TEXT.x, top: TEXT.y, width: TEXT.w, display: "flex", flexDirection: "column", fontFamily: FONT, color: C.white }, [
    logo(46),
    ...(card.kicker ? [line({ marginTop: 40, fontSize: 24, fontWeight: 600, color: C.land, lineHeight: 1.25 }, card.kicker)] : []),
    line({ marginTop: card.kicker ? 8 : 42, fontSize: size, fontWeight: 600, letterSpacing: -size * 0.033, lineHeight: 1.04 }, card.title, 2),
    ...(card.sub ? [line({ marginTop: 14, fontSize: 27, color: alpha(C.white, 0.86), lineHeight: 1.25 }, card.sub)] : []),
    el("div", { display: "flex", flexDirection: "column", gap: FACT.gap, marginTop: 26, flexShrink: 0 }, factsThatFit(card).map((f) =>
      el("div", { display: "flex", flexDirection: "column", width: TEXT.w }, [
        el("div", { fontSize: FACT.tag, fontWeight: 600, color: TONE[f.tone], lineHeight: 1.25 }, cap(f.tag)),
        line({ marginTop: 4, fontSize: FACT.text, lineHeight: FACT.lead }, f.text, 2),
      ]))),
  ]);
}

export function cardTree(card: Card): Node {
  return el("div", { width: WIDTH, height: HEIGHT, display: "flex", position: "relative", backgroundColor: C.field, fontFamily: FONT }, [...map(card), words(card)]);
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
  return renderTree(cardTree(card), a);
}

/** A font beyond Hanken, for words it has no glyphs for (Chinese); satori falls back to it per glyph. */
export interface ExtraFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700;
}

/** Any card layout, drawn the same way as a page's card. */
export async function renderTree(tree: Node, a: Assets, extra: ExtraFont[] = []): Promise<Uint8Array> {
  ready ??= Promise.all([initSatori(a.layout as never), initWasm(a.resvg as never)]).then(() => undefined);
  await ready;
  const out = await satori(tree as never, {
    width: WIDTH, height: HEIGHT,
    fonts: [
      { name: FONT, data: a.regular, weight: 400, style: "normal" },
      { name: FONT, data: a.medium, weight: 500, style: "normal" },
      { name: FONT, data: a.semibold, weight: 600, style: "normal" },
      ...extra.map((f) => ({ ...f, style: "normal" as const })),
    ],
  });
  return new Resvg(out, { fitTo: { mode: "width", value: WIDTH } }).render().asPng();
}
