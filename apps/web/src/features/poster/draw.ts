// Draws the map picture as one SVG matching RentMap's tiles, colors, lighting, and textures.
import { PALETTES, type Palette, type Scheme } from "@bludhaven/ui/tokens/ink";
import { fadeOf } from "@bludhaven/schema/encoding";
import { fadeRamp } from "@bludhaven/map/fade";
import type { Frame } from "../../lib/view";
import { TILE_PX, UNITS, type Box } from "./geometry";
import type { MvtLayer } from "./mvt";

export interface Tile { x: number; y: number; layer: MvtLayer; }

export interface PosterInput {
  z: number;
  box: Box;
  area: { tz: number; tiles: Tile[] };
  land: { tz: number; tiles: Tile[] };
  frame: Frame;
  lens: "amount" | "change";
  boro: boolean;
  fade?: boolean;
  neutral?: boolean;
  scheme?: Scheme;
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
const lerp = (z: number, z0: number, v0: number, z1: number, v1: number) => v0 + ((v1 - v0) * (Math.min(z1, Math.max(z0, z)) - z0)) / (z1 - z0);

/** MapLibre flat fill-extrusion top-face color under RentMap's light over land. */
export function litColor(color: string, P: Palette = PALETTES.dark) {
  const [r0, , polar] = P.relief.position as [number, number, number];
  const c = rgb(color), lc = rgb(P.relief.color), land = rgb(P.land);
  const lum = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const i = P.relief.intensity, d0 = Math.min(1, Math.max(0, r0 * Math.cos((polar * Math.PI) / 180)));
  const dir = 1 - i + (Math.max(1 - lum + i, 1) - (1 - i)) * d0;
  return hex(c.map((v, k) => Math.min(1, Math.max(0.3 * (1 - lc[k]!), (v + 0.03) * dir * lc[k]!)) * 0.97 + land[k]! * 0.03));
}

function pathOf(rings: Int32Array[][], scale: number, ox: number, oy: number) {
  let d = "";
  for (const feature of rings)
    for (const ring of feature) {
      if (ring.length < 6) continue;
      const x0 = Math.round(ring[0]! * scale - ox), y0 = Math.round(ring[1]! * scale - oy);
      let px = x0, py = y0, seg = "", pts = 0;
      for (let i = 2; i < ring.length; i += 2) {
        const x = Math.round(ring[i]! * scale - ox), y = Math.round(ring[i + 1]! * scale - oy);
        const dx = x - px, dy = y - py;
        if (!dx && !dy) continue;
        seg += (dx < 0 || !seg ? "" : " ") + dx + (dy < 0 ? "" : " ") + dy;
        px = x; py = y; pts++;
      }
      if (pts >= 2) d += `M${x0}${y0 < 0 ? "" : " "}${y0}l${seg}z`;
    }
  return d;
}

interface Group { fill: string; patterns: ("d" | "l" | "h")[]; rings: Int32Array[][]; }

export function drawPoster(inp: PosterInput): string {
  const { z, box, frame, lens } = inp;
  const P = PALETTES[inp.scheme ?? "dark"];
  const lit = (c: string) => litColor(c, P);
  const ramp = lens === "change" ? P.change : P.amount;
  const litRamp = ramp.map(lit), litFade = fadeRamp(ramp, P.neutral).map(lit);
  const litNeutral = lit(P.neutral), litNoData = lit(P.noData);
  const index = new Map(frame.ids.map((id, i) => [id, i]));
  const U = UNITS, W = box.w * U, H = box.h * U;
  const defs: string[] = [], body: string[] = [];

  const s = U * 2 ** (z - inp.area.tz);
  const pat = (id: string, size: number, rects: [number, number, number, number][], fill: string) => {
    const span = size * s, ox = (((-box.x0 * U) % span) + span) % span, oy = (((-box.y0 * U) % span) + span) % span;
    defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${span.toFixed(3)}" height="${span.toFixed(3)}">${rects.map(([x, y, w, h]) => `<rect fill="${fill}" x="${(x * s).toFixed(2)}" y="${(y * s).toFixed(2)}" width="${(w * s).toFixed(2)}" height="${(h * s).toFixed(2)}"/>`).join("")}</pattern>`);
  };
  pat("d", 7, [[3, 3, 1, 1]], P.mapDot);
  pat("l", 6, [[0, 2, 6, 1]], P.topCodedLine);
  pat("h", 6, [0, 1, 2, 3, 4, 5].map((i) => [i, 5 - i, 1, 1]), P.noDataHatch);

  const tileGeo = (id: string, t: Tile, tz: number) => {
    const size = TILE_PX * 2 ** (z - tz);
    defs.push(`<clipPath id="${id}"><rect x="${Math.round((t.x * size - box.x0 - 1) * U)}" y="${Math.round((t.y * size - box.y0 - 1) * U)}" width="${Math.round((size + 2) * U)}" height="${Math.round((size + 2) * U)}"/></clipPath>`);
    return [(size * U) / t.layer.extent, (box.x0 - t.x * size) * U, (box.y0 - t.y * size) * U] as const;
  };

  if (!inp.neutral) body.push(`<rect width="${W}" height="${H}" fill="${P.water}"/>`);

  const landUses: string[] = [];
  inp.land.tiles.forEach((t, i) => {
    const size = TILE_PX * 2 ** (z - inp.land.tz);
    const d = pathOf(t.layer.features.map((f) => f.rings), (size * U) / t.layer.extent, (box.x0 - t.x * size) * U, (box.y0 - t.y * size) * U);
    if (!d) return;
    tileGeo(`bc${i}`, t, inp.land.tz);
    defs.push(`<path id="b${i}" d="${d}"/>`);
    landUses.push(`<use href="#b${i}" clip-path="url(#bc${i})"/>`);
  });
  body.push(`<g fill="${P.land}">${landUses.join("")}</g>`, `<g fill="none" stroke="${P.coast}" stroke-width="${(lerp(z, 9, 0.8, 14, 1.6) * U).toFixed(2)}">${landUses.join("")}</g>`);

  const edges: string[] = [];
  inp.area.tiles.forEach((t, i) => {
    const groups = new Map<string, Group>();
    for (const f of t.layer.features) {
      const ix = index.get(f.id), a = ix == null ? undefined : frame.areas[ix];
      let g: Omit<Group, "rings">;
      if (inp.neutral) g = { fill: litNeutral, patterns: [] };
      else if (!a) g = { fill: litNoData, patterns: [] };
      else {
        const wm = lens === "change" && a.change != null && !a.clear;
        const patterns = ([wm && "d", a.top && "l", a.k === -1 && "h"] as const).filter((x): x is "d" | "l" | "h" => !!x);
        const cls = inp.fade && a.k >= 0 ? litFade[a.k * 4 + fadeOf(a.value, a.moe)] : litRamp[a.k];
        g = { fill: wm ? litNeutral : a.k < 0 ? litNoData : (cls ?? litNoData), patterns };
      }
      const key = g.fill + g.patterns.join("");
      let gr = groups.get(key);
      if (!gr) groups.set(key, (gr = { ...g, rings: [] }));
      gr.rings.push(f.rings);
    }
    if (!groups.size) return;
    const [sc, ox, oy] = tileGeo(`c${i}`, t, inp.area.tz);
    const fills: string[] = [], pats: string[] = [], strokes: string[] = [];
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
