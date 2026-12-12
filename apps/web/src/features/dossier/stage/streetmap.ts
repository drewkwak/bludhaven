// Server-side SVG street map renderer (basemap z15 tiles -> zoom 17 SVG or area cutout).
import { svgPaint, type Palette, type Scheme } from "@bludhaven/ui/tokens/ink";
import { worldX, worldY } from "../../poster/geometry";
import type { MvtFeature } from "../../poster/mvt";
import { decodeRing, FOOT_LAT0, FOOT_LON0, FOOT_M_PER_DEG, type FootCell } from "@bludhaven/schema/footprints";

let P: Palette;
export const MAP_Z = 17, TILE_Z = 15, LOT_MIN_Z = 14.5;
export const tileZoom = (z: number, max = TILE_Z) => Math.min(max, Math.floor(z));

export interface StreetTile { x: number; y: number; z?: number; extent: number; buildings: MvtFeature[]; roads: MvtFeature[]; water: MvtFeature[]; parks: MvtFeature[] }
export interface MapPoint { id: string; lon: number; lat: number; role: "this" | "link" | "near"; label?: string; href?: string }
export interface AreaTile { x: number; y: number; z: number; extent: number; features: MvtFeature[] }
export interface StreetMapInput { tiles: StreetTile[]; center: readonly [number, number]; w: number; h: number; points: MapPoint[]; z?: number; area?: { id: string; tiles: AreaTile[] }; own?: [number, number][][] }

export function lotRings(cells: FootCell[], bbl: string): [number, number][][] {
  const out: [number, number][][] = [];
  for (const c of cells)
    for (const [b, , , rings] of c.b)
      if (b === bbl && rings[0]) out.push(decodeRing(rings[0], c.c).map(([x, y]) => [x / FOOT_M_PER_DEG.x + FOOT_LON0, y / FOOT_M_PER_DEG.y + FOOT_LAT0]));
  return out;
}

export function lotView(point: readonly [number, number], own: [number, number][][], w: number, h: number): { center: [number, number]; z: number } {
  const pts = own.flat();
  if (!pts.length) return { center: [point[0], point[1]], z: MAP_Z };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [lon, lat] of pts) {
    const x = worldX(lon, MAP_Z), y = worldY(lat, MAP_Z);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const fit = Math.min((0.7 * w) / Math.max(1, x1 - x0), (0.5 * h) / Math.max(1, y1 - y0));
  if (fit >= 1) return { center: [point[0], point[1]], z: MAP_Z };
  const z = Math.max(LOT_MIN_Z, MAP_Z + Math.log2(fit)), span = 512 * 2 ** MAP_Z;
  return { center: [(((x0 + x1) / 2) / span) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * ((y0 + y1) / 2)) / span))) * 180) / Math.PI], z: +z.toFixed(2) };
}

export function tilesFor(center: readonly [number, number], w: number, h: number, z = MAP_Z, tz = TILE_Z) {
  const tw = 512 * 2 ** (z - tz), cx = worldX(center[0], z), cy = worldY(center[1], z), out: [number, number][] = [];
  for (let x = Math.floor((cx - w / 2) / tw); x <= Math.floor((cx + w / 2) / tw); x++)
    for (let y = Math.floor((cy - h / 2) / tw); y <= Math.floor((cy + h / 2) / tw); y++) out.push([x, y]);
  return out;
}

const ROAD_W: Record<string, number> = { highway: 18, major_road: 13, medium_road: 11, minor_road: 9, other: 3, path: 2 };
const roadW = (k: string, z: number) => Math.max(0.6, +(ROAD_W[k]! * 2 ** (Math.min(z, MAP_Z) - MAP_Z)).toFixed(1));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function nearestFootprint(blds: { ps: number[][] }[], x: number, y: number, max: number) {
  let best = -1, bd = max * max;
  blds.forEach((b, i) => {
    const r = b.ps[0];
    if (!r) return;
    for (let k = 2; k < r.length; k += 2) {
      const ax = r[k - 2]!, ay = r[k - 1]!, dx = r[k]! - ax, dy = r[k + 1]! - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  });
  return best;
}

function inside(px: number, py: number, ring: number[]) {
  let c = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i]!, yi = ring[i + 1]!, xj = ring[j]!, yj = ring[j + 1]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function clip(ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number) {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy] as const;
}

export function drawStreetMap({ tiles, center, w, h, points, z = MAP_Z, area, own, scheme = null }: StreetMapInput & { scheme?: Scheme | null }): string {
  const paint = svgPaint(scheme);
  P = paint.P;
  const x0 = Math.round(worldX(center[0], z) - w / 2), y0 = Math.round(worldY(center[1], z) - h / 2), fine = z >= LOT_MIN_Z;
  const parts = (t: { x: number; y: number; z?: number; extent: number }, f: MvtFeature) => {
    const tw = 512 * 2 ** (z - (t.z ?? TILE_Z)), s = tw / t.extent, ox = t.x * tw - x0, oy = t.y * tw - y0, out: number[][] = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const r of f.rings) {
      const p: number[] = [];
      for (let i = 0; i < r.length; i += 2) {
        const x = Math.round(r[i]! * s + ox), y = Math.round(r[i + 1]! * s + oy);
        if (p.length && p[p.length - 2] === x && p[p.length - 1] === y) continue;
        p.push(x, y);
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      out.push(p);
    }
    return maxX < -24 || maxY < -24 || minX > w + 24 || minY > h + 24 ? [] : out;
  };
  const d = (ps: number[][], close: boolean) => {
    let str = "";
    for (const p of ps) {
      if (p.length < (close ? 6 : 4)) continue;
      str += `M${p[0]} ${p[1]}l`;
      for (let i = 2; i < p.length; i += 2) { const dx = p[i]! - p[i - 2]!, dy = p[i + 1]! - p[i - 1]!; str += `${i > 2 && dx >= 0 ? " " : ""}${dx}${dy >= 0 ? " " : ""}${dy}`; }
      if (close) str += "z";
    }
    return str;
  };

  const water: string[] = [], parks: string[] = [], roads = new Map<string, string[]>(), blds: { ps: number[][] }[] = [];
  const named = new Map<string, { len: number; x: number; y: number; a: number }>();
  for (const t of tiles) {
    for (const f of t.water) water.push(d(parts(t, f), true));
    for (const f of t.parks) parks.push(d(parts(t, f), true));
    if (fine) for (const f of t.buildings) { const ps = parts(t, f); if (ps.length) blds.push({ ps }); }
    for (const f of t.roads) {
      const ps = parts(t, f);
      if (!ps.length) continue;
      const k = ROAD_W[f.id] ? f.id : "other";
      (roads.get(k) ?? roads.set(k, []).get(k)!).push(d(ps, false));
      const name = typeof f.props?.name === "string" ? f.props.name : null;
      if (!name || k === "path" || k === "other" || (!fine && k === "minor_road")) continue;
      for (const p of ps)
        for (let i = 2; i < p.length; i += 2) {
          const c = clip(p[i - 2]!, p[i - 1]!, p[i]!, p[i + 1]!, 40, 20, w - 40, h - 20);
          if (!c) continue;
          const [ax, ay, bx, by] = c, len = Math.hypot(bx - ax, by - ay), prev = named.get(name);
          if (!prev || len > prev.len) {
            let a = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
            if (a > 90) a -= 180;
            if (a < -90) a += 180;
            named.set(name, { len, x: (ax + bx) / 2, y: (ay + by) / 2, a });
          }
        }
    }
  }

  const pts = points.map((p) => ({ ...p, x: Math.round(worldX(p.lon, z) - x0), y: Math.round(worldY(p.lat, z) - y0) }));
  const marked = new Map<number, (typeof pts)[number]>(), rings: (typeof pts)[number][] = [];
  for (const p of pts) {
    let i = blds.findIndex((b) => b.ps[0] && inside(p.x, p.y, b.ps[0]));
    if (i < 0 && p.role === "this") i = nearestFootprint(blds, p.x, p.y, 18);
    if (i >= 0 && (!marked.has(i) || p.role === "this")) marked.set(i, p);
    else if (i < 0) rings.push(p);
  }
  const plain: number[][] = [];
  for (let i = 0; i < blds.length; i++) if (!marked.has(i)) plain.push(...blds[i]!.ps);

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Street map around the lot" font-family="Hanken, system-ui, sans-serif">${paint.style}`,
    `<rect width="${w}" height="${h}" fill="${P.noData}"/>`,
  ];
  if (parks.join("")) out.push(`<path d="${parks.join("")}" fill="${P.count[0]}"/>`);
  if (water.join("")) out.push(`<path d="${water.join("")}" fill="${P.water}"/>`);
  for (const k of ["path", "other", "minor_road", "medium_road", "major_road", "highway"]) {
    const r = roads.get(k);
    if (r?.length) out.push(`<path d="${r.join("")}" fill="none" stroke="${P.water}" stroke-width="${roadW(k, z)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  if (plain.length) out.push(`<path d="${d(plain, true)}" fill="${P.neutral}" stroke="${P.noData}" stroke-width=".8"/>`);
  if (area) {
    const ar: number[][] = [];
    for (const t of area.tiles) for (const f of t.features) if (f.id === area.id) ar.push(...parts(t, f));
    if (ar.length) {
      const edge = d(ar, true);
      out.push(`<mask id="out" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="white"/><path d="${edge}" fill="black"/></mask>`);
      out.push(`<g mask="url(#out)"><rect width="${w}" height="${h}" fill="${P.water}" fill-opacity=".7"/><path d="${edge}" fill="none" stroke="${P.overlay}" stroke-width="3.2" stroke-linejoin="round"/></g>`);
    }
  }
  for (const [i, p] of marked) {
    const body = `<path d="${d(blds[i]!.ps, true)}" fill="${p.role === "this" ? P.selection : P.neutral}" stroke="${p.role === "this" ? P.selection : p.role === "link" ? P.overlay : P.mapDot}" stroke-width="${p.role === "this" ? 1 : 1.6}"/>`;
    out.push(p.href && p.role !== "this" ? `<a href="${esc(p.href)}"><title>${esc(p.label ?? p.id)}</title>${body}</a>` : body);
  }
  const ownPs = (own ?? []).map((r) => r.flatMap(([lon, lat]) => [Math.round(worldX(lon, z) - x0), Math.round(worldY(lat, z) - y0)]));
  if (ownPs.length) out.push(`<path d="${d(ownPs, true)}" fill="${P.selection}" stroke="${P.selection}" stroke-width="1"/>`);
  for (const p of rings) {
    const body = `<circle cx="${p.x}" cy="${p.y}" r="${p.role === "this" ? 7 : 5}" fill="${p.role === "this" ? P.selection : "none"}" stroke="${p.role === "this" ? P.selection : p.role === "link" ? P.overlay : P.mapDot}" stroke-width="1.6"/>`;
    out.push(p.href && p.role !== "this" ? `<a href="${esc(p.href)}"><title>${esc(p.label ?? p.id)}</title>${body}</a>` : body);
  }
  const me = pts.find((p) => p.role === "this"), placed: [number, number][] = me ? [[me.x, me.y]] : [], labels: string[] = [];
  for (const [name, l] of [...named].sort((a, b) => b[1].len - a[1].len)) {
    if (l.len < 60 || placed.some(([x, y]) => Math.hypot(x - l.x, y - l.y) < 110)) continue;
    placed.push([l.x, l.y]);
    labels.push(`<text transform="translate(${Math.round(l.x)} ${Math.round(l.y)}) rotate(${l.a.toFixed(1)})" dy=".35em">${esc(name)}</text>`);
    if (labels.length >= 9) break;
  }
  out.push(`<g text-anchor="middle" font-size="13" letter-spacing=".03em" fill="${P.label}" stroke="${P.labelHalo}" stroke-width="3" paint-order="stroke">${labels.join("")}</g>`);
  const mine = [...marked].find(([, p]) => p.role === "this")?.[0], ring = mine != null ? blds[mine]!.ps[0]! : null;
  const lx = ring ? Math.max(...ring.filter((_, k) => k % 2 === 0)) + 10 : (me?.x ?? 0) + 14;
  const ly = ring ? Math.round((Math.min(...ring.filter((_, k) => k % 2)) + Math.max(...ring.filter((_, k) => k % 2))) / 2) + 4 : (me?.y ?? 0) + 4;
  if (me?.label) out.push(`<text x="${lx}" y="${ly}" font-size="16" font-weight="600" fill="${P.labelSolid}" stroke="${P.labelHalo}" stroke-width="4" paint-order="stroke">${esc(me.label)}</text>`);
  out.push("</svg>");
  return out.join("");
}
