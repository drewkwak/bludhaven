// Draws the map picture: the same tiles, layers, colors and textures RentMap draws, as one SVG, so
// the first view shows the map at once and the live map can take over with nothing moving.
// Pure: tiles and classes in, markup out. The server reads the inputs (poster.server.ts).
import { PALETTES, type Palette, type Scheme } from "@bludhaven/ui/tokens/ink";
import { fadeOf } from "@bludhaven/schema/encoding";
import { fadeRamp } from "@bludhaven/map/fade";
import type { Frame } from "../../lib/view";
import { TILE_PX, UNITS, type Box } from "./geometry";
import type { MvtLayer } from "./mvt";


export interface Tile {
  x: number;
  y: number;
  layer: MvtLayer;
}

export interface PosterInput {
  z: number;
  box: Box;
  area: { tz: number; tiles: Tile[] };
  land: { tz: number; tiles: Tile[] };
  frame: Frame;
  lens: "amount" | "change";
  boro: boolean;
  /** The margin fade (ADR 0019): each class mixed toward neutral by its estimate's CV, as RentMap does. */
  fade?: boolean;
  /** Every area in the neutral color with no textures (posterSrc's neutral). */
  neutral?: boolean;
  /** The theme the picture is drawn for; dark when left out. */
  scheme?: Scheme;
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");

/**
 * The color MapLibre puts on screen for a flat fill-extrusion top face: its lighting model
 * (fill_extrusion.vertex.glsl) with RentMap's light, at the layer's opacity over the land.
 */
export function litColor(color: string, P: Palette = PALETTES.dark) {
  const [r0, , polar] = P.relief.position as [number, number, number];
  const lightZ = r0 * Math.cos((polar * Math.PI) / 180);
  const c = rgb(color);
  const lc = rgb(P.relief.color);
  const land = rgb(P.land);
  const lum = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const i = P.relief.intensity;
  const d0 = Math.min(1, Math.max(0, lightZ));
  const dir = 1 - i + (Math.max(1 - lum + i, 1) - (1 - i)) * d0;
  const opacity = 0.97;
  return hex(c.map((v, k) => Math.min(1, Math.max(0.3 * (1 - lc[k]!), (v + 0.03) * dir * lc[k]!)) * opacity + land[k]! * (1 - opacity)));
}

/** Line widths as RentMap interpolates them by zoom. */
const lerp = (z: number, z0: number, v0: number, z1: number, v1: number) => v0 + ((v1 - v0) * (Math.min(z1, Math.max(z0, z)) - z0)) / (z1 - z0);

/** Rings of the given features as compact relative path data, in drawing units. */
function pathOf(rings: Int32Array[][], scale: number, ox: number, oy: number) {
  let d = "";
  for (const feature of rings)
    for (const ring of feature) {
      if (ring.length < 6) continue;
      let px = Math.round(ring[0]! * scale - ox);
      let py = Math.round(ring[1]! * scale - oy);
      let seg = "";
      let pts = 0;
      for (let i = 2; i < ring.length; i += 2) {
        const x = Math.round(ring[i]! * scale - ox);
        const y = Math.round(ring[i + 1]! * scale - oy);
        const dx = x - px, dy = y - py;
        if (dx === 0 && dy === 0) continue;
        seg += (dx < 0 || seg === "" ? "" : " ") + dx + (dy < 0 ? "" : " ") + dy;
        px = x;
        py = y;
        pts++;
      }
      if (pts < 2) continue;
      const x0 = Math.round(ring[0]! * scale - ox), y0 = Math.round(ring[1]! * scale - oy);
      d += `M${x0}${y0 < 0 ? "" : " "}${y0}l${seg}z`;
    }
  return d;
}

interface Group {
  fill: string;
  /** Textures drawn over the fill, in RentMap's layer order: dots, lines, hatch. */
  patterns: ("d" | "l" | "h")[];
  rings: Int32Array[][];
}

export function drawPoster(inp: PosterInput): string {
  const { z, box, frame, lens } = inp;
  const P = PALETTES[inp.scheme ?? "dark"];
  const lit = (c: string) => litColor(c, P);
  const ramp = lens === "change" ? P.change : P.amount;
  const litRamp = ramp.map(lit);
  const litFade = fadeRamp(ramp, P.neutral).map(lit);
  const litNeutral = lit(P.neutral);
  const litNoData = lit(P.noData);
  const index = new Map(frame.ids.map((id, i) => [id, i]));
  const U = UNITS;
  const W = box.w * U, H = box.h * U;
  const defs: string[] = [];
  const body: string[] = [];

  // Textures, anchored to the world grid at the area tiles' zoom, as MapLibre anchors fill-pattern.
  const s = U * 2 ** (z - inp.area.tz);
  const pat = (id: string, size: number, rects: [number, number, number, number][], fill: string) => {
    const ox = (((-box.x0 * U) % (size * s)) + size * s) % (size * s);
    const oy = (((-box.y0 * U) % (size * s)) + size * s) % (size * s);
    defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${(size * s).toFixed(3)}" height="${(size * s).toFixed(3)}">` +
      rects.map(([x, y, w, h]) => `<rect x="${(x * s).toFixed(2)}" y="${(y * s).toFixed(2)}" width="${(w * s).toFixed(2)}" height="${(h * s).toFixed(2)}"/>`).join("").replace(/<rect/g, `<rect fill="${fill}"`) + `</pattern>`);
  };
  pat("d", 7, [[3, 3, 1, 1]], P.mapDot);
  pat("l", 6, [[0, 2, 6, 1]], P.topCodedLine);
  pat("h", 6, [0, 1, 2, 3, 4, 5].map((i) => [i, 5 - i, 1, 1] as [number, number, number, number]), P.noDataHatch);

  // Each tile is clipped to its square plus a pixel, so neighbors overlap on identical content
  // (the tile buffer) and no seam shows between them.
  const tileClip = (id: string, t: Tile, tz: number) => {
    const size = TILE_PX * 2 ** (z - tz);
    const x = (t.x * size - box.x0 - 1) * U, y = (t.y * size - box.y0 - 1) * U, w = (size + 2) * U;
    defs.push(`<clipPath id="${id}"><rect x="${Math.round(x)}" y="${Math.round(y)}" width="${Math.round(w)}" height="${Math.round(w)}"/></clipPath>`);
  };
  const scaleOf = (t: Tile, tz: number) => (TILE_PX * 2 ** (z - tz) * U) / t.layer.extent;
  const originOf = (t: Tile, tz: number) => {
    const size = TILE_PX * 2 ** (z - tz);
    return [(box.x0 - t.x * size) * U, (box.y0 - t.y * size) * U] as const;
  };

  // The neutral picture (the Skyline beside the guide) leaves the water clear, so the city sits on
  // the page itself with no square of water around it.
  if (!inp.neutral) body.push(`<rect width="${W}" height="${H}" fill="${P.water}"/>`);

  // Land and coast, from the borough tiles.
  const landUses: string[] = [];
  inp.land.tiles.forEach((t, i) => {
    const sc = scaleOf(t, inp.land.tz);
    const [ox, oy] = originOf(t, inp.land.tz);
    const d = pathOf(t.layer.features.map((f) => f.rings), sc, ox, oy);
    if (!d) return;
    tileClip(`bc${i}`, t, inp.land.tz);
    defs.push(`<path id="b${i}" d="${d}"/>`);
    landUses.push(`<use href="#b${i}" clip-path="url(#bc${i})"/>`);
  });
  body.push(`<g fill="${P.land}">${landUses.join("")}</g>`);
  body.push(`<g fill="none" stroke="${P.coast}" stroke-width="${(lerp(z, 9, 0.8, 14, 1.6) * U).toFixed(2)}">${landUses.join("")}</g>`);

  // Areas: one path per tile and class, filled with the lit class color, then the textures.
  const edges: string[] = [];
  inp.area.tiles.forEach((t, i) => {
    const groups = new Map<string, Group>();
    for (const f of t.layer.features) {
      const ix = index.get(f.id);
      const a = ix == null ? undefined : frame.areas[ix];
      let g: Omit<Group, "rings">;
      // As RentMap's feature-state: within margin (dots), top-coded (lines), no data (hatch). An
      // area missing from the cube gets the no-data color and no texture, as it does there.
      if (inp.neutral) g = { fill: litNeutral, patterns: [] };
      else if (!a) g = { fill: litNoData, patterns: [] };
      else {
        const wm = lens === "change" && a.change != null && !a.clear;
        const patterns = [wm && "d", a.top && "l", a.k === -1 && "h"].filter((x): x is "d" | "l" | "h" => !!x);
        const cls = inp.fade && a.k >= 0 ? litFade[a.k * 4 + fadeOf(a.value, a.moe)] : litRamp[a.k];
        g = { fill: wm ? litNeutral : a.k < 0 ? litNoData : (cls ?? litNoData), patterns };
      }
      const key = g.fill + g.patterns.join("");
      let gr = groups.get(key);
      if (!gr) groups.set(key, (gr = { ...g, rings: [] }));
      gr.rings.push(f.rings);
    }
    if (!groups.size) return;
    tileClip(`c${i}`, t, inp.area.tz);
    const sc = scaleOf(t, inp.area.tz);
    const [ox, oy] = originOf(t, inp.area.tz);
    const fills: string[] = [];
    const pats: string[] = [];
    const strokes: string[] = [];
    [...groups.values()].forEach((g, j) => {
      const d = pathOf(g.rings, sc, ox, oy);
      if (!d) return;
      defs.push(`<path id="a${i}_${j}" d="${d}"/>`);
      fills.push(`<use href="#a${i}_${j}" fill="${g.fill}"/>`);
      for (const pt of g.patterns) pats.push(`<use href="#a${i}_${j}" fill="url(#${pt})"/>`);
      strokes.push(`<use href="#a${i}_${j}"/>`);
    });
    body.push(`<g clip-path="url(#c${i})">${fills.join("")}${pats.join("")}</g>`);
    edges.push(`<g clip-path="url(#c${i})">${strokes.join("")}</g>`);
  });
  body.push(`<g fill="none" stroke="${P.water}" stroke-width="${(lerp(z, 10, 0.2, 14, 0.8) * U).toFixed(2)}">${edges.join("")}</g>`);

  if (inp.boro) {
    const w = 0.8 * U;
    body.push(`<g fill="none" stroke="${P.boroughLine}" stroke-opacity="0.28" stroke-width="${w}" stroke-dasharray="${3 * w} ${2 * w}">${landUses.join("")}</g>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box.w}" height="${box.h}" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${body.join("")}</svg>`;
}
