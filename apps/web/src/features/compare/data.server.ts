// Server-only compare data loader and tract/flood SVG map renderer, backed by dossier's cached readers.
import { NO_VALUE, STANDOUT_MIN_HOMES, isStandoutArea, isStandoutBlock, type StandoutLevel } from "@bludhaven/schema";
import { acsValue, type AcsSet } from "@bludhaven/schema/sets";
import { AREA_REACH, schoolDistrict } from "@bludhaven/schema/areas";
import { blockOf, BUILDING_LANES, laneSum, type PlaceLots } from "@bludhaven/schema/building";
import { decodeRing, FLOOD_CELL, FLOOD_KINDS, FLOOD_STEP, floodCellCorner, floodCellsIn, type FloodCell, type FloodIndex, type FloodKind } from "@bludhaven/schema/floodmap";
import type { Preset, PresetMeasure as MeasureDef } from "@bludhaven/catalog";
import { ink, inkOf, svgPaint } from "@bludhaven/ui/tokens/ink";
import { m as msg } from "../../paraglide/messages.js";
import { BUSY_RATIO, jobsPerResident, MIN_DENOMINATOR } from "../../lib/per";
import { lotStandoutFacts, lotStandoutSentence, standoutFacts, standoutSentence } from "../../lib/standouts";
import { areaRows, BOROUGH, buildingsFiles, cube, datasetFile, ids, keptJson, loadBuilding, manifest, places, rentFor } from "../dossier/data.server";
import { buildingClass, monthShort, prettyOwner } from "../dossier/format";
import { laneHref } from "../dossier/links";
import { buildingTitle, lotName } from "../dossier/meta";
import { median, percentileOf } from "../dossier/stand";
import type { BuildingView, RentSeries } from "../dossier/types";
import { districtRent, type PumsRentSet } from "../place/pumsRent";
import { worldX, worldY } from "../poster/geometry";
import { decodeLayer, type MvtLayer } from "../poster/mvt";
import { tileBytes } from "../poster/poster.server";
import { districtOf, isNegative, metersApart, nearestSchools, pickWorth, worthSkip, type District, type SchoolRow, type WorthPick, type WorthScope } from "./extras";
import { entityStr, resolveGrain, type AreaGrain as Grain, type EntityRef } from "./grammar";
import { frameOf, meters } from "./mapframe";
import { dropGone, nameEntities } from "./names";
import { perThousand, type Cell, type Denom } from "./resolve";

export interface FloodLook { kind: FloodKind; fill: string; hatch?: boolean }
export interface CompareMap {
  svg: string;
  w: number;
  h: number;
  pins: ([number, number] | null)[];
  meters: number | null;
  apart: (number | null)[];
  per100: number;
  center: [number, number];
  zoom: number;
  flood?: { kinds: FloodLook[]; asOf: FloodIndex["as_of"] | null } | null;
}

export interface SchoolInfo {
  dbn: string;
  name: string;
  year: string | null;
  dist?: number | null;
  m: Partial<Record<"ela" | "math" | "grad_4yr" | "college_18mo", [number, number | null]>>;
}

export interface LotNear {
  schools: { level: "es" | "ms" | "hs"; dbns: string[]; remark: string | null; info: SchoolInfo[]; nearby?: SchoolInfo[] }[];
  station: { name: string; routes: string; m: number; id?: string } | null;
  park: { name: string; acres: number | null; m: number } | null;
  largePark: { name: string; acres: number | null; m: number } | null;
  flood: { fema: string | null; storm: (number | null)[] | null; sandy?: boolean | "part" | null } | null;
  asOf: string | null;
}

export interface CompareEntity {
  ref: EntityRef;
  key: string;
  title: string;
  listed?: string;
  asked?: string;
  where: string;
  href: string;
  missing?: string;
  gone?: boolean;
  lot?: {
    homes: number | null;
    year: number | null;
    floors: number | null;
    kind: string | null;
    cls: string | null;
    owner: string | null;
    ownerHidden: boolean;
    network: { id: string; name: string; lots: number; homes: number } | null;
  };
  tract: { id: string; name: string } | null;
  nta: { id: string; name: string } | null;
  zip: string | null;
  near: LotNear | null;
  rent: { v: number; m: number | null; period: string; top: boolean; level: string; typical: number | null; pctile: number | null } | null;
  at: [number, number] | null;
  district?: District | null;
  worth?: {
    level: "tract" | "nta";
    id: string;
    name: string;
    items: { m: string; text: string; facts: string; href: string; bad: boolean; scope: WorthScope }[];
    also: string | null;
  } | null;
}

export interface CompareRow { def: MeasureDef; cells: (Cell | null)[] }
export interface CompareView {
  preset: { id: string; title: string; notYet: string[] };
  entities: CompareEntity[];
  notFound: { ref: EntityRef; title: string; why: string }[];
  groups: { title: string; rows: CompareRow[] }[];
  lotWindow: string | null;
  lotTo?: string | null;
  buildings: boolean;
  lotMonths: string[];
  map: CompareMap | null;
}

// --- Server-drawn tract & flood map SVG ---
const P = ink;
function over(top: string, base: string, a: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(ch(top, i) * a + ch(base, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
}
const FLOOD_LOOK: Record<FloodKind, Omit<FloodLook, "kind">> = {
  rain: { fill: inkOf((p) => over(p.overlay, p.neutral, 0.3)) },
  rain_deep: { fill: inkOf((p) => over(p.overlay, p.neutral, 0.62)) },
  x500: { fill: P.change[2]! },
  a100: { fill: P.change[0]! },
  sandy: { fill: P.change[6]!, hatch: true },
};
const lonOf = (x: number) => (x / worldX(180, 0)) * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / worldX(180, 0)))) * 180) / Math.PI;
const EDGE = Math.round(FLOOD_CELL / FLOOD_STEP);

interface MapBox { zoom: number; x0: number; y0: number; w: number; h: number }

async function floodPaths({ zoom, x0, y0, w, h }: MapBox) {
  const m = await manifest("floodmap").catch(() => undefined);
  const dir = m?.files?.cells, ixPath = m?.files?.index;
  if (!dir) return null;
  const k = 2 ** zoom;
  const keys = floodCellsIn(lonOf(x0 / k), latOf((y0 + h) / k), lonOf((x0 + w) / k), latOf(y0 / k));
  const [ix, ...cells] = await Promise.all([
    ixPath ? keptJson<FloodIndex>(ixPath).catch(() => undefined) : undefined,
    ...keys.map((key) => keptJson<FloodCell>(`${dir}${key}.json`).catch(() => undefined)),
  ]);
  const d: Partial<Record<FloodKind, string>> = {};
  cells.forEach((cell, idx) => {
    if (!cell) return;
    const [cx, cy] = keys[idx]!.split("_").map(Number) as [number, number];
    const corner = floodCellCorner(cx, cy);
    for (const kind of FLOOD_KINDS) {
      for (const poly of cell.kinds[kind] ?? []) {
        for (const ring of poly) {
          let pts = "", px = NaN, py = NaN, n = 0, minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
          for (const [lon, lat] of decodeRing(ring, corner)) {
            const x = Math.round(worldX(lon, 0) * k - x0), y = Math.round(worldY(lat, 0) * k - y0);
            const sx = Math.round((lon - corner[0]) / FLOOD_STEP), sy = Math.round((lat - corner[1]) / FLOOD_STEP);
            const onEdge = sx <= 0 || sy <= 0 || sx >= EDGE || sy >= EDGE;
            if (n && !onEdge && Math.abs(x - px) < 2 && Math.abs(y - py) < 2) continue;
            pts += n ? `${x - px < 0 ? "" : " "}${x - px}${y - py < 0 ? "" : " "}${y - py}` : `M${x} ${y}l`;
            px = x; py = y; n++;
            minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
          }
          if (n < 3 || (maxx - minx < 3 && maxy - miny < 3) || maxx < 0 || minx > w || maxy < 0 || miny > h) continue;
          d[kind] = (d[kind] ?? "") + pts + "Z";
        }
      }
    }
  });
  return { d, asOf: ix?.as_of ?? null };
}

interface Tile { x: number; y: number; layer: MvtLayer }

async function tiles(set: { url: string; minzoom: number; maxzoom: number }, { zoom, x0, y0, w, h }: MapBox) {
  const tz = Math.min(set.maxzoom, Math.max(set.minzoom, Math.floor(zoom) - 1));
  const size = 512 * 2 ** (zoom - tz);
  const path = set.url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, "");
  const jobs: Promise<Tile | undefined>[] = [];
  for (let x = Math.floor(x0 / size); x <= Math.floor((x0 + w) / size); x++) {
    for (let y = Math.floor(y0 / size); y <= Math.floor((y0 + h) / size); y++) {
      jobs.push(tileBytes(`${path}/${tz}/${x}/${y}.mvt`).then((b) => {
        const layer = b ? decodeLayer(b, "geo") : undefined;
        return layer ? { x, y, layer } : undefined;
      }));
    }
  }
  return { size, list: (await Promise.all(jobs)).filter((t): t is Tile => !!t) };
}

function tilePaths(t: Tile, size: number, { x0, y0, w, h }: MapBox, keep: (id: string) => boolean) {
  const k = size / t.layer.extent, ox = t.x * size - x0, oy = t.y * size - y0;
  let d = "";
  for (const f of t.layer.features) {
    if (!keep(f.id)) continue;
    for (const ring of f.rings) {
      const seg = ringPath(ring, k, ox, oy, w, h);
      if (seg) d += seg;
    }
  }
  return d;
}

function ringPath(ring: ArrayLike<number>, k: number, ox: number, oy: number, w: number, h: number) {
  let pts = "", n = 0, px = NaN, py = NaN, minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const x = Math.round(ring[i]! * k + ox), y = Math.round(ring[i + 1]! * k + oy);
    if (n && Math.abs(x - px) < 2 && Math.abs(y - py) < 2 && i < ring.length - 2) continue;
    pts += n ? `${x - px < 0 ? "" : " "}${x - px}${y - py < 0 ? "" : " "}${y - py}` : `M${x} ${y}l`;
    px = x; py = y; n++;
    minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
  }
  return n < 3 || maxx < -8 || minx > w + 8 || maxy < -8 || miny > h + 8 ? "" : pts + "Z";
}

async function compareMap(
  placePts: { at: [number, number] | null; tract: string | null }[],
  w = 760,
  h = 440,
  opts: { flood?: boolean } = {},
): Promise<CompareMap | null> {
  const pts = placePts.map((p) => p.at).filter((p): p is [number, number] => !!p);
  if (!pts.length) return null;
  const geo = await manifest("geo").catch(() => undefined);
  const tract = geo?.tiles?.["tract-2020"], land = geo?.tiles?.borough;
  if (!tract || !land) return null;
  const { zoom, x0, y0 } = frameOf(pts, w, h, 0.12);
  const box: MapBox = { zoom, x0, y0, w, h };
  const [ta, tl, fl] = await Promise.all([
    tiles(tract, box),
    tiles(land, box),
    opts.flood ? floodPaths(box) : null,
  ]);
  const floodKinds = fl ? FLOOD_KINDS.filter((kind) => fl.d[kind]) : [];
  if (!ta.list.length) return null;
  const mine = new Set(placePts.map((p) => p.tract).filter((x): x is string => !!x));
  const clips: string[] = [], landD: string[] = [], areaD: string[] = [], hotD: string[] = [];
  const clipOf = (prefix: string, t: Tile, size: number) => {
    const id = `${prefix}${t.x}_${t.y}`;
    clips.push(`<clipPath id="${id}"><rect x="${Math.round(t.x * size - x0)}" y="${Math.round(t.y * size - y0)}" width="${Math.ceil(size) + 1}" height="${Math.ceil(size) + 1}"/></clipPath>`);
    return id;
  };
  for (const t of tl.list) {
    const d = tilePaths(t, tl.size, box, () => true);
    if (d) landD.push(`<path clip-path="url(#${clipOf("l", t, tl.size)})" d="${d}"/>`);
  }
  for (const t of ta.list) {
    const all = tilePaths(t, ta.size, box, () => true);
    if (!all) continue;
    const c = clipOf("t", t, ta.size);
    areaD.push(`<path clip-path="url(#${c})" d="${all}"/>`);
    const hot = tilePaths(t, ta.size, box, (id) => mine.has(id));
    if (hot) hotD.push(`<path clip-path="url(#${c})" d="${hot}"/>`);
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${svgPaint(null).style}<defs>${clips.join("")}</defs>` +
    `<rect width="${w}" height="${h}" fill="${P.water}"/>` +
    `<g fill="${P.land}" stroke="${P.coast}" stroke-width="1">${landD.join("")}</g>` +
    `<g fill="${P.neutral}" stroke="${P.water}" stroke-width="1">${areaD.join("")}</g>` +
    (floodKinds.length
      ? `<clipPath id="fland">${landD.join("")}</clipPath>` +
        `<pattern id="fhatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="2" height="6" fill="${FLOOD_LOOK.sandy.fill}"/></pattern>` +
        `<g clip-path="url(#fland)">${floodKinds.map((kind) => (FLOOD_LOOK[kind].hatch ? `<path fill="url(#fhatch)" d="${fl!.d[kind]}"/>` : `<path fill="${FLOOD_LOOK[kind].fill}" stroke="${FLOOD_LOOK[kind].fill}" stroke-width="1" stroke-linejoin="round" d="${fl!.d[kind]}"/>`)).join("")}</g>`
      : "") +
    (fl ? "" : `<g fill="${P.selection}" fill-opacity="0.08" stroke="${P.selection}" stroke-width="1.5">${hotD.join("")}</g>`) +
    `</svg>`;
  const k = 2 ** zoom;
  const pins = placePts.map((p) => (p.at ? ([worldX(p.at[0], 0) * k - x0, worldY(p.at[1], 0) * k - y0] as [number, number]) : null));
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const a = placePts[0]?.at, b = placePts[1]?.at;
  return {
    svg, w, h, pins, zoom,
    per100: (100 * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * k),
    ...(opts.flood ? { flood: fl ? { kinds: floodKinds.map((kind) => ({ kind, ...FLOOD_LOOK[kind] })), asOf: fl.asOf } : null } : {}),
    meters: a && b ? meters(a, b) : null,
    apart: placePts.map((p) => (a && p.at ? meters(a, p.at) : null)),
    center: [pts.reduce((s, p) => s + p[0], 0) / pts.length, lat],
  };
}

// --- Cubes, denominators, lotfacts, schools ---
interface AreaCube {
  year: number;
  period: string;
  ids: string[];
  at: Map<string, number>;
  values: number[];
  sorted: number[];
  median: number | null;
}

async function areaCube(ds: string, cat: string | undefined, grain: "tract" | "nta" | "zip"): Promise<AreaCube | null> {
  const m = await manifest(ds).catch(() => undefined);
  const entry = m?.cubes[`${ds}.${grain}.2020${cat ? `.${cat}` : ""}`];
  const path = entry ? (entry.series.nominal ?? Object.values(entry.series)[0]) : undefined;
  if (!m || !entry || !path) return null;
  const [list, c] = await Promise.all([ids(entry.ids), cube(path)]);
  const full = c.years.filter((y) => !(entry.periods[y.year] ?? "").includes("to date"));
  const y = (full.length ? full : c.years).at(-1);
  if (!y) return null;
  const k = entry.scale ?? 1;
  const values = Array.from(y.value, (v) => (v === NO_VALUE ? 0 : v * k));
  return {
    year: y.year, period: entry.periods[y.year] ?? String(y.year), ids: list,
    at: new Map(list.map((id, i) => [id, i])), values,
    sorted: [...values].sort((a, b) => a - b), median: median(values),
  };
}

const grainsOf = async (def: MeasureDef, buildings: boolean): Promise<Grain[]> => {
  const g: Grain[] = [];
  if (def.lane && buildings) g.push("lot");
  if (def.dataset) {
    const m = await manifest(def.dataset).catch(() => undefined);
    for (const level of ["tract", "nta", "zip"] as const) {
      if (m?.cubes[`${def.dataset}.${level}.2020${def.cat ? `.${def.cat}` : ""}`]) g.push(level);
    }
  }
  return g;
};

const mapHref = (ds: string, cat: string | undefined, grain: string, id: string) =>
  `/?layers=${encodeURIComponent(ds)},boro&level=${grain}&sel=${grain}:${id}${cat ? `&cat=${encodeURIComponent(cat)}` : ""}`;

async function areaDenoms(grain: "tract" | "nta" | "zip", id: string): Promise<Record<Denom, number | null> & { busy: number | null }> {
  const set = await datasetFile<AcsSet>("acs");
  const row = set?.[grain][id];
  const homes = set ? acsValue(set, row, "housing_units").e : null;
  const residents = set ? acsValue(set, row, "population").e : null;
  const busy = set ? jobsPerResident(set, grain, id) : null;
  if (homes != null) return { homes, residents, busy };
  const bf = grain === "nta" ? undefined : await buildingsFiles();
  const p = bf?.places ? `${bf.places}${grain}/${id}.json` : undefined;
  const lots = p ? await keptJson<PlaceLots>(p).catch(() => undefined) : undefined;
  return { homes: lots?.units ?? null, residents, busy };
}

type SchoolsSet = { schools: Record<string, SchoolRow> };
async function schoolsFor(at: [number, number] | null, zoned: readonly string[]): Promise<SchoolsSet | undefined> {
  const files = at ? (await manifest("schools").catch(() => undefined))?.files : undefined;
  const rows = at ? await areaRows<[string, SchoolRow]>(files?.areas, at[0], at[1], AREA_REACH.schools) : null;
  if (!rows) return datasetFile<SchoolsSet>("schools");
  const schools = Object.fromEntries(rows);
  const away = [...new Set(zoned.filter((d) => !schools[d]).map(schoolDistrict))];
  if (!away.length) return { schools };
  const dir = files?.districts;
  if (!dir) return datasetFile<SchoolsSet>("schools");
  const more = await Promise.all(away.map((d) => keptJson<SchoolsSet>(`${dir}${d}.json`)));
  for (const f of more) Object.assign(schools, f?.schools);
  return { schools };
}

type LotFactsIndex = {
  fields: string[];
  as_of: Record<string, string>;
  zones: Record<string, Record<string, [string | null, string | null]>>;
  stations: Record<string, [string, string, number, number]>;
  parks: Record<string, [string, number | null, string, number, number]>;
  storm_scenarios?: [string, string][];
  storm_missing?: string[];
};
type LotFactsRow = (string | number | number[] | null)[];

function stormOfLot(v: unknown, idx: LotFactsIndex): (number | null)[] | null {
  const missing = new Set(idx.storm_missing ?? []);
  const keys = idx.storm_scenarios?.map((x) => x[0]) ?? [];
  const known = Array.isArray(v) ? (v as number[]) : null;
  if (!missing.size || !keys.length) return known;
  return keys.map((k, i) => (missing.has(k) ? null : (known?.[i] ?? 0)));
}

export async function lotFactsFiles(bbl: string) {
  const m = await manifest("lotfacts").catch(() => undefined);
  const idxP = m?.files?.index, lotsP = m?.files?.lots;
  if (!idxP || !lotsP) return null;
  return Promise.all([
    keptJson<LotFactsIndex>(idxP),
    keptJson<{ v: number; lots: Record<string, LotFactsRow> }>(`${lotsP}${blockOf(bbl)}.json`).catch(() => undefined),
  ]);
}

export function warmSchools(at: [number, number]): void {
  void manifest("schools").then((m) => areaRows(m?.files?.areas, at[0], at[1], AREA_REACH.schools)).catch(() => undefined);
}

export async function lotNear(bbl: string, at: [number, number] | null = null): Promise<LotNear | null> {
  const files = await lotFactsFiles(bbl);
  if (!files) return null;
  const [idx, block] = files;
  const row = block?.lots[bbl];
  if (!idx || !row) return null;
  const f = (k: string) => row[idx.fields.indexOf(k)] ?? null;
  const park = (id: unknown, d: unknown) => {
    const p = typeof id === "string" || typeof id === "number" ? idx.parks[String(id)] : undefined;
    return p && typeof d === "number" ? { name: p[0], acres: p[1], m: d } : null;
  };
  const st = f("station"), stm = f("station_m"), s = st != null ? idx.stations[String(st)] : undefined;
  const schools: LotNear["schools"] = (["es", "ms", "hs"] as const).map((level) => {
    const z = f(level);
    const hit = z != null ? idx.zones[level]?.[String(z)] : undefined;
    return { level, dbns: hit?.[0] ? hit[0].split(",").map((x) => x.trim()).filter(Boolean) : [], remark: hit?.[1] ?? null, info: [] };
  });
  const sch = await schoolsFor(at, schools.flatMap((z) => z.dbns)).catch(() => undefined);
  const info = (dbns: string[]): SchoolInfo[] =>
    dbns.flatMap((dbn) => {
      const r = sch?.schools[dbn];
      if (!r) return [];
      const m: SchoolInfo["m"] = {};
      for (const k of ["ela", "math", "grad_4yr", "college_18mo"] as const) {
        const x = r[5]?.[k];
        if (x && x[0] != null) m[k] = [x[0], x[1] ?? null];
      }
      const dist = at && r[3] != null && r[4] != null ? metersApart(at, [r[3], r[4]]) : null;
      return [{ dbn, name: r[0], year: r[2] != null ? String(r[2]) : null, dist, m }];
    });
  for (const z of schools) {
    z.info = info(z.dbns);
    if (at && sch) z.nearby = info(nearestSchools(sch.schools, at, z.level, new Set(z.dbns)).map((x) => x.dbn));
  }
  const dates = Object.values(idx.as_of).filter(Boolean).sort();
  return {
    schools,
    station: s && typeof stm === "number" ? { name: s[0], routes: s[1], m: stm, id: String(st) } : null,
    park: park(f("park"), f("park_m")),
    largePark: park(f("large_park"), f("large_park_m")),
    flood: idx.fields.includes("fema")
      ? {
          fema: typeof f("fema") === "string" ? (f("fema") as string) : null,
          storm: stormOfLot(f("storm"), idx),
          sandy: idx.fields.includes("sandy") ? (f("sandy") === 2 ? "part" : f("sandy") === 1) : null,
        }
      : null,
    asOf: dates.at(-1) ?? null,
  };
}

function latestRent(r: RentSeries | null): CompareEntity["rent"] {
  const last = r?.points.filter((p) => p.v != null).at(-1);
  if (!r || !last) return null;
  const typical = r.compare?.find((c) => c.key === "typical")?.values[r.points.indexOf(last)] ?? null;
  return { v: last.v!, m: last.m, period: last.period, top: last.top, level: r.level, typical, pctile: r.stand?.amount?.pct ?? null };
}

async function entityOf(ref: EntityRef): Promise<{ e: CompareEntity; b?: BuildingView }> {
  const pl = await places();
  const blank = { ref, key: entityStr(ref), tract: null, nta: null, zip: null, near: null, rent: null, at: null } as const;
  if (ref.kind === "lot") {
    const b = await loadBuilding(ref.id);
    if ("missing" in b) {
      return {
        e: {
          ...blank, title: msg.side_cmp_lot_title({ id: ref.id }), where: BOROUGH[ref.id[0]!] ?? "", href: `/b/${ref.id}`,
          gone: b.missing !== "data", missing: b.missing === "data" ? msg.side_cmp_missing_data() : msg.side_cmp_missing_lot(),
        },
      };
    }
    const { lot, place } = b, named = lotName(b.status);
    const at: [number, number] | null = lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : null;
    return {
      b,
      e: {
        ...blank, title: named ?? buildingTitle(b), ...(named ? { listed: buildingTitle(b) } : {}),
        where: [place.ntaName, `${place.borough}${lot.z ? ` ${lot.z}` : ""}`].filter(Boolean).join(", "),
        href: `/b/${ref.id}`,
        lot: {
          homes: lot.u, year: lot.y, floors: lot.f, kind: buildingClass(lot.c), cls: lot.c,
          owner: lot.o ? prettyOwner(lot.o) : null, ownerHidden: lot.oh === "small",
          network: b.network ? { id: b.network.id, name: b.network.name, lots: b.network.n, homes: b.network.units } : null,
        },
        tract: place.tract ? { id: place.tract, name: place.tractName ?? place.tract } : null,
        nta: place.nta ? { id: place.nta, name: place.ntaName ?? place.nta } : null,
        zip: lot.z, near: await lotNear(ref.id, at).catch(() => null), rent: latestRent(b.rent), at,
      },
    };
  }
  if (ref.kind === "tract") {
    const t = pl?.tract[ref.id];
    if (!t) return { e: { ...blank, title: msg.side_cmp_tract_title({ id: ref.id }), where: "", href: `/t/${ref.id}`, missing: msg.side_cmp_missing_tract(), gone: !!pl } };
    const nta = { id: t[1], name: pl?.nta[t[1]]?.[0] ?? t[1] };
    return { e: { ...blank, title: t[0], where: `${nta.name}, ${t[2]}`, href: `/t/${ref.id}`, tract: { id: ref.id, name: t[0] }, nta, rent: latestRent(await rentFor("tract", ref.id, nta).catch(() => null)), at: [t[3], t[4]] } };
  }
  if (ref.kind === "nta") {
    const n = pl?.nta[ref.id];
    if (!n) return { e: { ...blank, title: ref.id, where: "", href: `/n/${ref.id}`, missing: msg.side_cmp_missing_nta(), gone: !!pl } };
    return { e: { ...blank, title: n[0], where: n[1], href: `/n/${ref.id}`, nta: { id: ref.id, name: n[0] }, rent: latestRent(await rentFor("nta", ref.id).catch(() => null)) } };
  }
  return { e: { ...blank, title: msg.side_cmp_zip_title({ id: ref.id }), where: "", href: `/z/${ref.id}`, zip: ref.id, rent: latestRent(await rentFor("zip", ref.id).catch(() => null)) } };
}

function areaFor(e: CompareEntity, grain: Grain): { kind: Grain; id: string; name: string } | null {
  if (grain === "lot") return e.ref.kind === "lot" ? { kind: "lot", id: e.ref.id, name: e.title } : null;
  if (grain === "tract") return e.tract ? { kind: "tract", id: e.tract.id, name: e.tract.name.replace("Census tract", "Tract") } : null;
  if (grain === "nta") return e.nta ? { kind: "nta", id: e.nta.id, name: e.nta.name } : null;
  return e.zip ? { kind: "zip", id: e.zip, name: `ZIP ${e.zip}` } : null;
}

export async function loadCompare(
  refs: EntityRef[],
  preset: Preset,
  names?: string[],
  opts: { flood?: boolean } = {},
): Promise<CompareView> {
  const all = await Promise.all(refs.map(entityOf));
  const { kept: loaded, notFound, refs: keptRefs, names: keptNames } = dropGone(all, refs, names);
  const entities = keptNames ? nameEntities(loaded.map((x) => x.e), keptRefs, keptNames) : loaded.map((x) => x.e);
  const bf = await buildingsFiles();
  const buildings = !!bf;
  const lanesMeta = (bf?.m.headline as { lanes?: { key: string; last: number | null }[] } | undefined)?.lanes ?? [];
  const end = Math.max(0, ...lanesMeta.map((l) => l.last ?? 0));
  const lotWindow = end ? msg.side_cmp_window({ month: monthShort(end) }) : null;
  const known = new Set(BUILDING_LANES.map((l) => l.key as string));
  const cubes = new Map<string, Promise<AreaCube | null>>();
  const getCube = (ds: string, cat: string | undefined, g: "tract" | "nta" | "zip") => {
    const k = `${ds}|${cat ?? ""}|${g}`;
    if (!cubes.has(k)) cubes.set(k, areaCube(ds, cat, g).catch(() => null));
    return cubes.get(k)!;
  };

  const cellFor = async (def: MeasureDef, e: CompareEntity, b: BuildingView | undefined, published: Grain[]): Promise<Cell | null> => {
    if (e.missing && e.ref.kind !== "lot") return null;
    const self = e.ref.kind as Grain;
    const usable = published.filter((g) => g !== "lot" || (b && def.lane && known.has(def.lane.split(":")[0]!) && (!def.lane.includes(":") || Object.keys(b.lot.e).some((k) => k.startsWith(`${def.lane!.split(":")[0]}:`)))));
    const r0 = resolveGrain(self, usable);
    if (!r0) return null;
    const r = { grain: r0.grain as Grain, via: r0.via }, area = areaFor(e, r.grain);
    if (!area) return null;
    const denom: Denom | null = def.denominator === "homes" || def.denominator === "residents" ? def.denominator : null;
    if (self === "lot" && r.grain !== "lot" && denom === "homes" && b && !(b.lot.u ?? 0)) return null;
    if (r.grain === "lot") {
      const v = laneSum(b!.lot.e[def.lane!], end - 11, end), base = denom ? b!.lot.u : null;
      return {
        v, per: perThousand(v, base), base, denom: denom ? "homes" : null, grain: "lot", via: false, area,
        window: lotWindow ?? "", typical: null, pctile: null, href: laneHref(e.ref.id, def.lane),
        months: Array.from({ length: 12 }, (_, k) => laneSum(b!.lot.e[def.lane!], end - 11 + k, end - 11 + k)),
      };
    }
    const c = await getCube(def.dataset!, def.cat, r.grain);
    if (!c) return null;
    const i = c.at.get(area.id), v = i == null ? 0 : c.values[i]!;
    const dn = denom ? await areaDenoms(r.grain, area.id) : null;
    const use: Denom | null = !dn ? null : dn[denom!] != null ? denom : dn.homes != null ? "homes" : null;
    const busy = use === "residents" && (dn!.busy ?? 0) >= BUSY_RATIO ? dn!.busy : null;
    const base = use && !busy && (dn![use] ?? 0) >= MIN_DENOMINATOR[use] ? dn![use] : null;
    return {
      v, per: perThousand(v, base), base, denom: base != null ? use : null, grain: r.grain, via: r.via, area,
      window: c.period, typical: c.median, pctile: i == null ? null : percentileOf(c.sorted, v),
      href: mapHref(def.dataset!, def.cat, r.grain, area.id), ...(busy ? { busy } : {}),
    };
  };

  const groups = await Promise.all(preset.groups.map(async (g) => ({
    title: g.title,
    rows: (await Promise.all(g.measures.map(async (def) => {
      const published = await grainsOf(def, buildings);
      return { def, cells: await Promise.all(entities.map((e, i) => cellFor(def, e, loaded[i]!.b, published))) };
    }))).filter((r) => r.cells.some((c) => c != null)),
  })));

  await Promise.all([districts(entities), worthOf(entities, preset)]);
  const mapPlaces = entities.map((e) => ({ at: e.at, tract: e.tract?.id ?? (e.ref.kind === "tract" ? e.ref.id : null) }));
  const map = await (opts.flood ? compareMap(mapPlaces, 760, 620, { flood: true }) : compareMap(mapPlaces)).catch(() => null);
  return {
    preset: { id: preset.id, title: preset.title, notYet: preset.notYet ?? [] },
    entities, notFound, groups: groups.filter((g) => g.rows.length),
    lotWindow, lotTo: end ? monthShort(end) : null,
    lotMonths: end ? Array.from({ length: 12 }, (_, k) => monthShort(end - 11 + k).split(" ")[0]!) : [],
    buildings, map,
  };
}

async function districts(entities: CompareEntity[]) {
  const set = await datasetFile<PumsRentSet>("pumsrent");
  if (!set) return;
  for (const e of entities) {
    e.district = districtOf(e.tract ? districtRent(set, "tract", e.tract.id) : e.nta ? districtRent(set, "nta", e.nta.id) : null);
  }
}

async function worthOf(entities: CompareEntity[], preset: Preset) {
  const m = await manifest("standouts").catch(() => undefined);
  if (!m?.profiles) return;
  const lots = !!(m.headline as { lots?: boolean } | undefined)?.lots;
  const skip = worthSkip(preset);
  await Promise.all(entities.map(async (e) => {
    const at: { level: StandoutLevel & ("tract" | "nta"); id: string; name: string } | null = e.tract
      ? { level: "tract", id: e.tract.id, name: e.tract.name.replace("Census tract", "Tract") }
      : e.nta ? { level: "nta", id: e.nta.id, name: e.nta.name } : null;
    const lot = e.ref.kind === "lot" && lots && (e.lot?.homes ?? 0) >= STANDOUT_MIN_HOMES ? e.ref.id : null;
    const [area, block] = await Promise.all([
      at ? keptJson<unknown>(`${m.profiles}${at.level}/${at.id}.json`).catch(() => undefined) : undefined,
      lot ? keptJson<unknown>(`${m.profiles}lot/${blockOf(lot)}.json`).catch(() => undefined) : undefined,
    ]);
    const cands: WorthPick[] = [
      ...(lot && isStandoutBlock(block) ? (block.lots[lot] ?? []).map((s) => ({ s, scope: "building" as const })) : []),
      ...(at && isStandoutArea(area) ? area.items.map((s) => ({ s, scope: at.level })) : []),
    ];
    const items = pickWorth(cands, skip).map(({ s, scope }) => {
      const [ds, cat] = s.m.split(".");
      return scope === "building"
        ? { m: s.m, text: lotStandoutSentence(s), facts: lotStandoutFacts(s), href: laneHref(lot!, s.m), bad: isNegative(s), scope }
        : { m: s.m, text: standoutSentence(s, at!.level), facts: standoutFacts(s), href: mapHref(ds!, cat, at!.level, at!.id), bad: isNegative(s), scope };
    });
    const also = isStandoutArea(area) ? (area.breaks[0]?.text ?? null) : null;
    if (items.length || also) e.worth = { ...(at ?? { level: "tract" as const, id: "", name: e.title }), items, also };
  }));
}

export async function bblOfBin(bin: string): Promise<string | null> {
  if (!/^[1-5]\d{6}$/.test(bin)) return null;
  const m = await manifest("binbbl");
  if (!m?.profiles) return null;
  const shard = await keptJson<Record<string, string>>(`${m.profiles}${bin.slice(0, 4)}.json`).catch(() => undefined);
  return shard?.[bin.slice(4)] ?? null;
}
