// Server-only readers for building, place, and owner-network pages, backed by an isolate LRU cache.
import { CubeFlag, decodeCube, decodeDataset, decodeRoot, isStandoutArea, isStandoutBlock, NO_VALUE, STANDOUT_MIN_HOMES, type Cube, type DatasetManifest, type StandoutLevel } from "@bludhaven/schema";
import { areaKey, AREA_REACH, SUBWAY_CORE, type AreaFile } from "@bludhaven/schema/areas";
import { blockOf, ownerKey, ownerShard, type BlockFile, type OwnerFile, type PlaceLots } from "@bludhaven/schema/building";
import { isNetworkId, networkShard, type NetworkFile, type NetworkIndex } from "@bludhaven/schema/owners";
import { decodeRing, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { planTileKey, planTilesNear, type PlanTile } from "@bludhaven/schema/planned";
import { indexEntry } from "@bludhaven/catalog";
import { edgeDrawing, serverPubFetch } from "../../lib/pub.server";
import { keptHit } from "../../lib/timing.server";
import type { Places } from "../../lib/data";
import { isResidentialNta } from "../../lib/view";
import { standingOf } from "../../lib/landlords";
import { lotShown, lotStandoutFacts, lotStandoutSentence, shownOf, standoutFacts, standoutSentence } from "../../lib/standouts";
import { subwayFacts, type SubwayFacts, type SubwayIndex } from "../../lib/subway";
import { openViolationsOf, type OpenViolationsLot } from "./openviol";
import type { BuildingView, NetworkRecord, NetworkSummary, NetworkView, PlaceEvents, PlaceKind, PlaceView, PlanNear, RentSeries, Worth } from "./types";
import { blockNeighbors, placeLinks } from "./links";
import { lotListedAt } from "./listedLot";
import { basemapBase, placeMapSrc, streetMapResponse, streetMapSrc } from "./stage/streetmap.server";
import { groundSrc } from "../owners/ground.server";
import { median, stand } from "./stand";
import { mergeLots } from "./placeLots";
import type { LotSunFile } from "./stage/hologram/lotsun";
import { homeOf, housingKind, type LotStatus } from "./headlines";
import { energyCell, energyView, internetCell, internetView, utilitiesOn, type BlockInternet, type Offer } from "./utilityWords";
import { cellsAround, type NearbyRow } from "./betterNearby";
import { lifeOf, moreLoans, type LotDeeds } from "./life";

const LIVE_MS = 60_000, KEEP_BYTES = 48 * 1024 * 1024, KEEP_MAX = 2000, UNSIZED = 64 * 1024;
const live = new Map<string, { at: number; v: Promise<unknown> }>();
const kept = new Map<string, { v: Promise<unknown>; bytes: number }>();
let keptBytes = 0;
const readCost = new Map<string, number>();

function fresh<T>(path: string, f: () => Promise<T>): Promise<T> {
  const hit = live.get(path);
  if (hit && Date.now() - hit.at < LIVE_MS) return hit.v as Promise<T>;
  const v = f();
  live.set(path, { at: Date.now(), v });
  v.catch(() => live.delete(path));
  return v;
}

export function immutable<T>(path: string, f: () => Promise<T>): Promise<T> {
  const hit = kept.get(path);
  if (hit) { keptHit(); kept.delete(path); kept.set(path, hit); return hit.v as Promise<T>; }
  const v = f(), entry = { v: v as Promise<unknown>, bytes: 0 };
  kept.set(path, entry);
  v.then(
    () => {
      const cost = readCost.get(path) ?? UNSIZED;
      readCost.delete(path);
      if (kept.get(path) !== entry) return;
      entry.bytes = cost; keptBytes += cost; trimKept();
    },
    () => { readCost.delete(path); if (kept.get(path) === entry) kept.delete(path); },
  );
  trimKept();
  return v;
}
function trimKept() {
  while ((keptBytes > KEEP_BYTES || kept.size > KEEP_MAX) && kept.size > 1) {
    const [k, e] = kept.entries().next().value!;
    kept.delete(k); keptBytes -= e.bytes;
  }
}

export async function json<T>(path: string): Promise<T | undefined> {
  const r = await serverPubFetch(path);
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const text = await r.text();
  readCost.set(path, text.length * 3);
  return JSON.parse(text) as T;
}
export const keptJson = <T,>(path: string) => immutable(path, () => json<T>(path));

export const root = () => fresh("manifest.json", async () => decodeRoot(await json("manifest.json")));
export async function manifest(id: string): Promise<DatasetManifest | undefined> {
  const e = (await root()).datasets[id];
  return e ? immutable(e.manifest, async () => decodeDataset(await json(e.manifest))) : undefined;
}
export async function datasetFile<T>(id: string, key = "set"): Promise<T | undefined> {
  const p = (await manifest(id).catch(() => undefined))?.files?.[key];
  return p ? keptJson<T>(p).catch(() => undefined) : undefined;
}
export const cube = (path: string) =>
  immutable(path, async () => {
    const r = await serverPubFetch(path);
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    const buf = await r.arrayBuffer();
    readCost.set(path, buf.byteLength);
    return decodeCube(buf);
  });
export async function areaRows<T>(dir: string | undefined, lon: number, lat: number, reach: number): Promise<T[] | null> {
  if (!dir) return null;
  const f = await keptJson<AreaFile<T>>(`${dir}${areaKey(lon, lat)}.json`);
  return !f ? [] : f.reach >= reach ? f.rows : null;
}
export const ids = (path: string) => immutable(path, async () => (await json<string[]>(path)) ?? []);
export async function places() {
  const p = (await manifest("geo"))?.files?.places;
  return p ? immutable(p, async () => (await json<Places>(p))!) : undefined;
}

export const BOROUGH: Record<string, string> = { "1": "Manhattan", "2": "Bronx", "3": "Brooklyn", "4": "Queens", "5": "Staten Island" };
const COUNTY_BORO: Record<string, string> = { "36061": "1", "36005": "2", "36047": "3", "36081": "4", "36085": "5" };
export const boroughOfCounty = (c: string) => BOROUGH[COUNTY_BORO[c] ?? ""] ?? "";

const typicals = new WeakMap<Cube, (number | null)[]>();
function typicalOf(c: Cube, scale: number, how: "median" | "middle" = "median", idList?: readonly string[]) {
  let m = typicals.get(c);
  if (!m) {
    const keep = idList ? idList.map((id) => isResidentialNta(id)) : undefined;
    m = c.years.map((y) => {
      const xs: number[] = [];
      for (let j = 0; j < y.value.length; j++) if (y.value[j] !== NO_VALUE && (!keep || keep[j])) xs.push(y.value[j]! * scale);
      if (how === "median") return median(xs);
      xs.sort((a, b) => a - b);
      return xs.length ? xs[Math.floor(xs.length / 2)]! : null;
    });
    typicals.set(c, m);
  }
  return m;
}

function seriesAt(c: Cube, i: number, scale = 1) {
  return c.years.map((y) => {
    const v = y.value[i]!, mo = y.moe[i]!;
    return { year: y.year, v: v === NO_VALUE ? null : v * scale, m: mo === NO_VALUE ? null : mo * scale, flags: y.flags[i]! };
  });
}

export async function rentFor(level: "tract" | "nta" | "zip", id: string, parentOf?: { id: string; name: string } | Promise<{ id: string; name: string } | undefined>): Promise<RentSeries | null> {
  const rent = await manifest("rent");
  const entry = rent && Object.values(rent.cubes).find((c) => c.level === level);
  const path = entry?.series["real-all"];
  if (!rent || !entry || !path) return null;
  const ntaEntry = level === "tract" && parentOf ? Object.values(rent.cubes).find((x) => x.level === "nta") : undefined;
  const ntaPath = ntaEntry?.series["real-all"];
  const ntaFiles = ntaEntry && ntaPath ? Promise.all([ids(ntaEntry.ids), cube(ntaPath)]) : undefined;
  ntaFiles?.catch(() => undefined);
  const [list, c] = await Promise.all([ids(entry.ids), cube(path)]);
  const i = list.indexOf(id);
  if (i < 0) return null;
  const scale = entry.scale ?? 1;
  const points = seriesAt(c, i, scale).map((p) => ({ year: p.year, period: entry.periods[p.year] ?? String(p.year), v: p.v, m: p.m, top: (p.flags & CubeFlag.topCoded) !== 0 }));
  const compare: NonNullable<RentSeries["compare"]> = [{ key: "typical", label: `Typical ${level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "tract"}`, values: typicalOf(c, scale) }];
  const parent = await parentOf;
  if (parent && ntaEntry && ntaFiles) {
    const [ntaIds, ntaCube] = await ntaFiles, j = ntaIds.indexOf(parent.id);
    if (j >= 0) {
      const by = new Map(seriesAt(ntaCube, j, ntaEntry.scale ?? 1).map((p) => [p.year, p.v]));
      compare.unshift({ key: "parent", label: parent.name, values: points.map((p) => by.get(p.year) ?? null) });
    }
  }
  return {
    level, baseYear: rent.base_year ?? null, points, source: "ACS 5-year, median gross rent",
    refreshed: (await root()).datasets.rent?.refreshed_at ?? null, compare,
    stand: standing(c, i, scale, points, rent.breaks[level]),
  };
}

function standing(c: Cube, i: number, scale: number, points: RentSeries["points"], bk: DatasetManifest["breaks"][string] | undefined): RentSeries["stand"] {
  const have = points.filter((p) => p.v != null && p.year >= 2009), last = have.at(-1);
  if (!last) return undefined;
  const yl = c.years.find((y) => y.year === last.year)!;
  const vals = (y: Cube["years"][number]) => Array.from(y.value, (v) => (v === NO_VALUE ? null : v * scale));
  const cur = vals(yl);
  const amount = stand("amount", cur.filter((v): v is number => v != null), last.v!, last.m, bk?.amount?.["real-all"] ?? [], last.top);
  const base = have.find((p) => p.year === 2010) ?? have.find((p) => p.year === 2014) ?? have.find((p) => p.year >= 2010);
  let change = null;
  if (base && base !== last && !base.top && !last.top) {
    const yb = c.years.find((y) => y.year === base.year)!, prev = vals(yb), all: number[] = [];
    for (let j = 0; j < cur.length; j++) {
      const a = prev[j], b = cur[j];
      if (a != null && b != null && a > 0 && ((yb.flags[j]! | yl.flags[j]!) & CubeFlag.topCoded) === 0) all.push((b / a - 1) * 100);
    }
    const pct = (last.v! / base.v! - 1) * 100, moe = (Math.sqrt((base.m ?? 0) ** 2 + (last.m ?? 0) ** 2) / base.v!) * 100;
    change = stand("change", all, pct, moe, bk?.change?.pct ?? [-30, -15, -2, 2, 15, 30], false, base.m != null && last.m != null && Math.abs(pct) > moe);
  }
  return { amount, change, basePeriod: base?.period ?? null };
}

const PLACE_EVENTS: { ds: string; label?: string }[] = [
  { ds: "hpd", label: "HPD violations" }, { ds: "hpdcomplaints", label: "Problems reported to HPD" }, { ds: "litigations", label: "Housing court cases" },
  { ds: "evictions", label: "Evictions" }, { ds: "dobviol", label: "DOB violations" }, { ds: "ecb", label: "ECB violations" },
  { ds: "dob", label: "Permits issued (DOB NOW)" }, { ds: "sales", label: "Sales" }, { ds: "311x", label: "311 requests" },
  { ds: "nypd", label: "Crime complaints" }, { ds: "collisions", label: "Crashes" },
];

async function eventsFor(level: "tract" | "nta" | "zip", id: string): Promise<PlaceEvents[]> {
  const out = await Promise.all(PLACE_EVENTS.map(async ({ ds, label }) => {
    const m = await manifest(ds).catch(() => undefined);
    const c = m?.cubes[`${ds}.${level}.2020`], path = c?.series.nominal;
    if (!m || !c || !path) return null;
    const [list, cb] = await Promise.all([ids(c.ids), cube(path).catch(() => undefined)]);
    const i = list.indexOf(id);
    if (i < 0 || !cb) return null;
    const scale = c.scale ?? 1, here = seriesAt(cb, i, scale);
    const typical = typicalOf(cb, scale, "middle", level === "nta" ? list : undefined);
    const h = m.headline as { partialYear?: number | null; throughDate?: string | null; floods?: { cells?: { year: number; count: number; counted: number; tract?: string; nta?: string; zip?: string }[] } } | undefined;
    const capped = (h?.floods?.cells ?? []).filter((f) => f[level] === id).map(({ year, count, counted }) => ({ year, count, counted }));
    return {
      ...(capped.length ? { capped } : {}), ds, label: label ?? indexEntry(ds)?.name ?? ds, unit: c.measure,
      years: here.map((p) => p.year), values: here.map((p) => p.v), typical,
      partialYear: h?.partialYear ?? null, through: h?.throughDate ?? null,
      crosswalked: (c.crosswalked_years?.length ?? 0) > 0, refreshed: m.refreshed_at, source: c.source,
    } satisfies PlaceEvents;
  }));
  return out.filter((x): x is PlaceEvents => !!x && x.values.some((v) => v));
}

export async function buildingsFiles() {
  const m = await manifest("buildings");
  return m?.files?.lots ? { m, lots: m.files.lots, owners: m.files.owners, places: m.files.places } : undefined;
}

async function worthOf(level: StandoutLevel, id: string, skip: ReadonlySet<string> = new Set()): Promise<Worth | null> {
  const dir = (await manifest("standouts").catch(() => undefined) as { profiles?: string } | undefined)?.profiles;
  if (!dir) return null;
  const f = await json<unknown>(`${dir}${level}/${id}.json`).catch(() => undefined);
  if (!isStandoutArea(f)) return null;
  const items = shownOf(f, skip), also = f.breaks[0]?.text ?? null;
  return items.length || also ? { level, id, items: items.map((x) => ({ m: x.m, text: standoutSentence(x, level), facts: standoutFacts(x) })), also } : null;
}

async function worthOfLot(bbl: string): Promise<Worth | null> {
  const m = await manifest("standouts").catch(() => undefined) as { profiles?: string; headline?: { lots?: boolean } } | undefined;
  if (!m?.profiles || !m.headline?.lots) return null;
  const f = await json<unknown>(`${m.profiles}lot/${blockOf(bbl)}.json`).catch(() => undefined);
  if (!isStandoutBlock(f)) return null;
  const items = lotShown(f, bbl);
  return items.length ? { level: "lot", id: bbl, items: items.map((x) => ({ m: x.m, text: lotStandoutSentence(x), facts: lotStandoutFacts(x) })), also: null } : null;
}

export const blockFile = (path: string) => keptJson<BlockFile>(path);
export const footCellFile = (path: string) => keptJson<FootCell>(path);
export const streetMapDrawing = (src: string) =>
  edgeDrawing(src, () => streetMapResponse(new Request(new URL(src, "http://local")), blockFile, footCellFile));

export async function listedElsewhere(bbl: string, asked: string): Promise<string | undefined> {
  const b = await buildingsFiles();
  const block = b && (await blockFile(`${b.lots}${blockOf(bbl)}.json`).catch(() => undefined));
  return block ? lotListedAt(block, bbl, asked) : undefined;
}

export async function loadBuilding(bbl: string, opts: { preview?: string } = {}): Promise<BuildingView | { missing: "data" | "lot" }> {
  const b = await buildingsFiles();
  if (!b) return { missing: "data" };
  const showUtil = utilitiesOn(opts.preview);
  const early = /^[1-5]\d{9}$/.test(bbl) ? earlyReads(bbl, showUtil) : undefined;
  const block = await blockFile(`${b.lots}${blockOf(bbl)}.json`);
  const lot = block?.lots[bbl];
  if (!lot) return { missing: "lot" };
  const at: [number, number] | null = lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : null;
  const plP = places(), footP = manifest("footprints").catch(() => undefined);
  const compareP = import("../compare/data.server");
  const nearP = compareP.then((m) => m.lotNear(bbl, at)).catch(() => null);
  if (at) { void compareP.then((m) => m.warmSchools(at)).catch(() => undefined); warmSubway(at); }

  const [pl, geo, rent, owner, around, network, worth, worthLot, openViol, foot, planned, near, status, nearby, deeds, internet, sun, subway, asp, transit, placenames, restroom, businesses] = await Promise.all([
    plP, manifest("geo"),
    lot.t ? plP.then((p) => { const t0 = p?.tract[lot.t!]; return rentFor("tract", lot.t!, t0 ? { id: t0[1], name: p?.nta[t0[1]]?.[0] ?? t0[1] } : undefined); }) : Promise.resolve(null),
    ownerOf(lot.o, b.owners),
    lot.t && b.places ? json<PlaceLots>(`${b.places}tract/${lot.t}.json`) : Promise.resolve(undefined),
    early?.network ?? networkOf(bbl).catch(() => null),
    lot.t ? worthOf("tract", lot.t).catch(() => null) : Promise.resolve(null),
    (lot.u ?? 0) >= STANDOUT_MIN_HOMES ? worthOfLot(bbl).catch(() => null) : Promise.resolve(null),
    early?.openViol ?? openViolationsAt(bbl).catch(() => null),
    footP,
    at ? footP.then((f) => (f ? plannedNear(bbl, at[0], at[1]) : null)).catch(() => null) : Promise.resolve(null),
    nearP,
    early?.status ?? lotStatus(bbl).catch(() => null),
    at && (lot.u ?? 0) >= 6 ? nearbyRows(b.m.files?.nearby, at).catch(() => null) : Promise.resolve(null),
    early?.deeds ?? lotDeeds(bbl).catch(() => null),
    showUtil ? (early?.internet ?? lotInternet(bbl).catch(() => null)) : Promise.resolve(null),
    at ? footP.then((f) => (f ? (early?.sun ?? lotSun(bbl)) : null)).catch(() => null) : Promise.resolve(null),
    at ? nearP.then((n) => subwayAt(at, n?.station?.id, n?.station?.m)).catch(() => null) : null,
    at ? import("../park/data.server").then((m) => m.aspNear(at[0], at[1], 2)).catch(() => null) : null,
    at ? manifest("transit").catch(() => undefined) : undefined,
    at ? manifest("placenames").catch(() => undefined) : undefined,
    at ? import("../restrooms/data.server").then((m) => m.restroomNear(at[0], at[1])).catch(() => null) : null,
    early?.businesses ?? import("../business/lot.server").then((m) => m.lotBusinesses(bbl)).catch(() => null),
  ]);

  const tiles = basemapBase(geo?.tiles?.basemap?.url), tr = lot.t ? pl?.tract[lot.t] : undefined;
  const h = b.m.headline as BuildingView["meta"];
  const view: BuildingView = {
    bbl, lot,
    place: { tract: lot.t, tractName: tr?.[0] ?? null, nta: tr?.[1] ?? null, ntaName: tr ? (pl?.nta[tr[1]]?.[0] ?? null) : null, borough: BOROUGH[bbl[0]!] ?? "" },
    rent,
    owner: owner ? { name: owner.name, n: owner.n, units: owner.units, lots: owner.lots.filter((l) => l[0] !== bbl).slice(0, 40) } : null,
    around: around ? { lots: around.lots, units: around.units, top: around.top.filter((l) => l[0] !== bbl).slice(0, 8) } : null,
    block: blockNeighbors(block, bbl),
    network, worth, worthLot, openViol,
    footprints: at ? (foot?.files?.cells ?? null) : null,
    planned, near, status, subway,
    trip: subway && transit?.files?.graph ? { graph: transit.files.graph, names: placenames?.files?.index ?? null, places: at ? (geo?.files?.places ?? null) : null } : null,
    asp, restroom, businesses,
    utilities: showUtil ? { internet: internet ? internetView(internet) : null, energy: energyView(status?.energy), nycha: housingKind(lot) === "public", homes: housingKind(lot) !== "none" } : null,
    housing: housingKind(lot), sun,
    map: tiles && at ? streetMapSrc(bbl, tiles, b.lots, foot?.files?.cells) : null,
    meta: { ...h, refreshed: b.m.refreshed_at },
  };
  const year = new Date(b.m.refreshed_at).getUTCFullYear();
  const events = lifeOf(lot, status, deeds?.lot, near?.flood?.sandy, year);
  const life = events.length >= 3 ? { events, through: deeds?.through ?? null, loans: moreLoans(deeds?.lot) } : null;
  const sale = deeds?.lot?.sales?.find((x) => x[1] > 1000);
  const lastDeed = sale ? { d: sale[0], usd: sale[1], lots: sale[2], part: sale[3] != null && sale[3] < 100 } : null;
  const home = homeOf(view, nearby, deeds?.lot ?? null);
  if (view.utilities) {
    const net = view.utilities.homes ? internetCell(view.utilities.internet) : null;
    home.basics = { ...home.basics, ...(net ? { internet: net } : {}), ...(view.utilities.energy ? { energy: energyCell(view.utilities.energy) } : {}) };
  }
  return { ...view, home, life, lastDeed };
}

function earlyReads(bbl: string, showUtil: boolean) {
  const sun = lotSun(bbl);
  sun.catch(() => undefined);
  void import("../compare/data.server").then((m) => m.lotFactsFiles(bbl)).catch(() => undefined);
  return {
    network: networkOf(bbl).catch(() => null), openViol: openViolationsAt(bbl).catch(() => null),
    status: lotStatus(bbl).catch(() => null), deeds: lotDeeds(bbl).catch(() => null),
    internet: showUtil ? lotInternet(bbl).catch(() => null) : null, sun,
    businesses: import("../business/lot.server").then((m) => m.lotBusinesses(bbl)).catch(() => null),
  };
}

function warmSubway(at: [number, number]) {
  void manifest("subwayfacts").then((m) => {
    const core = m?.files?.[SUBWAY_CORE], track = m?.files?.track;
    if (core && track) return Promise.all([keptJson<SubwayIndex>(core), areaRows(track, at[0], at[1], AREA_REACH.track)]);
  }).catch(() => undefined);
}

async function lotSun(bbl: string): Promise<BuildingView["sun"]> {
  const m = await manifest("lotsun").catch(() => undefined), dir = m?.files?.lots;
  const h = m?.headline as { winter?: string; summer?: string } | undefined;
  if (!dir || !h?.winter || !h.summer) return null;
  const lot = (await keptJson<LotSunFile>(`${dir}${bbl.slice(0, 6)}.json`))?.lots?.[bbl];
  return lot ? { lot, days: { winter: h.winter, summer: h.summer } } : null;
}

async function lotDeeds(bbl: string): Promise<{ lot: LotDeeds | null; through: string | null } | null> {
  const files = (await manifest("lotdeeds").catch(() => undefined))?.files;
  if (!files?.lots) return null;
  const [f, idx] = await Promise.all([
    keptJson<{ lots?: Record<string, LotDeeds> }>(`${files.lots}${bbl.slice(0, 6)}.json`),
    files.index ? keptJson<{ through?: string }>(files.index).catch(() => undefined) : undefined,
  ]);
  return { lot: f?.lots?.[bbl] ?? null, through: idx?.through ?? null };
}

async function nearbyRows(dir: string | undefined, at: [number, number]): Promise<NearbyRow[] | null> {
  if (!dir) return null;
  const cells = await Promise.all(cellsAround(at[0], at[1]).map((k) => keptJson<{ b?: NearbyRow[] }>(`${dir}${k}.json`).catch(() => undefined)));
  return cells.flatMap((c) => c?.b ?? []);
}

async function subwayAt(at: [number, number], homeId?: string, homeM?: number): Promise<SubwayFacts | null> {
  const files = (await manifest("subwayfacts").catch(() => undefined))?.files, core = files?.[SUBWAY_CORE];
  if (core && files?.track) {
    const [ix, cells] = await Promise.all([keptJson<SubwayIndex>(core), areaRows<SubwayIndex["track"]["cells"][number]>(files.track, at[0], at[1], AREA_REACH.track)]);
    if (ix && cells) return subwayFacts({ ...ix, track: { cell_m: ix.track.cell_m, cells } }, at, homeId, homeM);
  }
  const ix = files?.index ? await keptJson<SubwayIndex>(files.index) : undefined;
  return ix ? subwayFacts(ix, at, homeId, homeM) : null;
}

async function lotInternet(bbl: string): Promise<BlockInternet | null> {
  const dir = (await manifest("broadband").catch(() => undefined))?.files?.lots;
  if (!dir) return null;
  const f = await keptJson<{ as_of?: string | null; cb?: Record<string, Offer[]>; lots?: Record<string, string> }>(`${dir}${blockOf(bbl)}.json`);
  const cb = f?.lots?.[bbl], offers = cb ? f?.cb?.[cb] : undefined;
  return offers ? { as_of: f?.as_of ?? null, offers, ...(cb!.length < 15 ? { near: true } : {}) } : null;
}

async function lotStatus(bbl: string): Promise<LotStatus | null> {
  const dir = (await manifest("lotstatus").catch(() => undefined))?.files?.lots;
  if (!dir) return null;
  return (await keptJson<{ lots?: Record<string, LotStatus> }>(`${dir}${bbl.slice(0, 6)}.json`))?.lots?.[bbl] ?? null;
}

const PLAN_REACH_M = 500, PLAN_MAX = 4;
const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

async function plannedNear(bbl: string, lon: number, lat: number): Promise<PlanNear[] | null> {
  const dir = (await manifest("planned").catch(() => undefined))?.files?.tiles;
  if (!dir) return null;
  const [x, y] = footXY(lon, lat);
  const tiles = await Promise.all(planTilesNear(x, y, PLAN_REACH_M).map((t) => keptJson<PlanTile>(`${dir}${planTileKey(...t)}.json`).catch(() => undefined)));
  const out: PlanNear[] = [];
  for (const t of tiles)
    for (const [job, b, hDm, stories, status, since, address, cell, rings] of t?.b ?? []) {
      if (b === bbl || !rings[0]) continue;
      const r = decodeRing(rings[0], cell);
      let d = Infinity;
      for (let i = 0; i < r.length; i++) {
        const [ax, ay] = r[i]!, [bx, by] = r[(i + 1) % r.length]!, ex = bx - ax, ey = by - ay, L = ex * ex + ey * ey;
        const u = L ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / L)) : 0;
        d = Math.min(d, Math.hypot(ax + ex * u - x, ay + ey * u - y));
      }
      const h = hDm / 10;
      if (d > Math.min(PLAN_REACH_M, 6 * h)) continue;
      const cx = r.reduce((a, p) => a + p[0], 0) / r.length - x, cy = r.reduce((a, p) => a + p[1], 0) / r.length - y;
      out.push({ job, bbl: b, address, stories, heightM: h, status, since, distM: Math.round(d), side: COMPASS[Math.round(((Math.atan2(cx, cy) * 180) / Math.PI + 360) % 360 / 45) % 8]!, cell, rings });
    }
  return out.sort((a, b) => a.distM - b.distM).slice(0, PLAN_MAX);
}

async function openViolationsAt(bbl: string): Promise<BuildingView["openViol"]> {
  const m = await manifest("hpdopen").catch(() => undefined);
  const [p, n] = m?.files?.lots5 ? [m.files.lots5, 5] : [m?.files?.lots, 4];
  if (!p) return null;
  const f = (await keptJson<Record<string, OpenViolationsLot>>(`${p}${bbl.slice(0, n)}.json`).catch(() => undefined))?.[bbl];
  if (!f) return null;
  return { open: f.open ?? {}, worst: openViolationsOf(f), onFloors: openViolationsOf(f, 10).flatMap((x) => (x.story != null ? [{ cls: x.cls, story: x.story }] : [])) };
}

async function ownerOf(name: string | undefined, prefix: string | undefined) {
  if (!name || !prefix) return undefined;
  const k = ownerKey(name);
  return (await json<OwnerFile>(`${prefix}${ownerShard(k)}.json`))?.[k];
}

async function ownersFiles() {
  const m = await manifest("owners");
  return m?.files?.networks && m.files.lots ? { m, networks: m.files.networks, lots: m.files.lots } : undefined;
}
const networkFile = (prefix: string, id: string) => keptJson<NetworkFile>(`${prefix}${id}.json`);

async function networkOf(bbl: string): Promise<NetworkSummary | null> {
  const o = await ownersFiles();
  if (!o) return null;
  const hit = (await keptJson<NetworkIndex>(`${o.lots}${networkShard(bbl)}.json`))?.[bbl];
  const f = hit ? await networkFile(o.networks, hit[0]) : undefined;
  if (!f) return null;
  const mine = f.lots.find((l) => l[0] === bbl);
  return {
    record: await recordOf(f.id).catch(() => null),
    id: f.id, name: f.name, office: !!f.office, n: f.n, units: f.units, orgs: f.orgs.length,
    via: (mine?.[3] ?? []).map((i) => f.keys[i]!).filter(Boolean),
    lots: f.lots.filter((l) => l[0] !== bbl).slice(0, 10).map(([b, a, u]) => [b, a, u]),
  };
}

interface LandlordTop { measures: string[]; min_homes: number; from: number; to: number }

async function recordOf(id: string): Promise<NetworkRecord | null> {
  const f = (await manifest("landlords"))?.files;
  if (!f?.top || !f.dist || !f.stats) return null;
  const sh = id.slice(0, 2);
  const [top, dist, stats, worst] = await Promise.all([
    keptJson<LandlordTop>(f.top),
    keptJson<{ dist: Record<string, number[]> }>(f.dist),
    keptJson<Record<string, number[]>>(`${f.stats}${sh}.json`),
    f.worst ? keptJson<Record<string, [string, string | null, number, number]>>(`${f.worst}${sh}.json`).catch(() => undefined) : undefined,
  ]);
  const row = stats?.[id], w = worst?.[id];
  if (!top || !row) return null;
  const v = standingOf(row, top.measures, "hpdviol", dist?.dist.hpdviol, top.min_homes);
  if (!v) return null;
  const c = standingOf(row, top.measures, "hpdcomp", dist?.dist.hpdcomp, top.min_homes);
  return {
    from: top.from, to: top.to, homes: v.homes, lots: v.lots, ranked: v.ranked, minHomes: top.min_homes,
    violations: v.count, per100: v.per100, pct: v.pct, median: v.median, complaints: c?.count ?? null,
    worst: w ? { bbl: w[0], address: w[1], homes: w[2], violations: w[3] } : null,
  };
}

export async function loadNetwork(id: string): Promise<NetworkView | { missing: "data" | "network" }> {
  const o = await ownersFiles();
  if (!o) return { missing: "data" };
  if (!isNetworkId(id)) return { missing: "network" };
  const f = await networkFile(o.networks, id);
  if (!f) return { missing: "network" };
  const h = o.m.headline as { networks?: number } | undefined;
  const [geo, record, lotViolations] = await Promise.all([manifest("geo"), recordOf(f.id).catch(() => null), lotViolationsOf(f.id).catch(() => null)]);
  return { file: f, refreshed: o.m.refreshed_at, networks: h?.networks ?? null, city: o.m.files?.city ? `/pub/${o.m.files.city}?type=svg` : null, ground: groundSrc(geo?.tiles?.borough), record, lotViolations };
}

async function lotViolationsOf(id: string): Promise<Record<string, number> | null> {
  const dir = (await manifest("landlords"))?.files?.lots;
  if (!dir) return null;
  const rows = await keptJson<Record<string, Record<string, number>>>(`${dir}${id.slice(0, 2)}.json`);
  return rows ? (rows[id] ?? {}) : null;
}

const views = new Map<string, PlaceView>();
declare const __PLACE_VIEW_CODE__: string | undefined;
const VIEW_CODE = typeof __PLACE_VIEW_CODE__ === "string" ? __PLACE_VIEW_CODE__ : undefined;
export const PLACE_VIEW_INPUTS = ["rent", "geo", "buildings", "standouts", ...PLACE_EVENTS.map((e) => e.ds)];
export interface PlaceViewsHeadline { code: string; inputs: Record<string, string | null>; counts: Record<string, number> }

export async function precomputedPlace(kind: PlaceKind, id: string, code = VIEW_CODE): Promise<PlaceView | undefined> {
  if (!code || !/^[0-9A-Z]{5,11}$/.test(id)) return undefined;
  const r = await root();
  if (!r.datasets.placeviews) return undefined;
  const m = (await manifest("placeviews").catch(() => undefined)) as (DatasetManifest & { profiles?: string }) | undefined;
  const h = m?.headline as PlaceViewsHeadline | undefined;
  if (!m?.profiles || h?.code !== code) return undefined;
  if (PLACE_VIEW_INPUTS.some((ds) => (r.datasets[ds]?.version ?? null) !== (h.inputs[ds] ?? null))) return undefined;
  return json<PlaceView>(`${m.profiles}${kind}/${id}.json`).catch(() => undefined);
}

export async function loadPlace(kind: PlaceKind, id: string): Promise<PlaceView | { missing: true }> {
  const key = `${(await root()).generated_at} ${kind} ${id}`;
  const done = views.get(key);
  if (done) { views.delete(key); views.set(key, done); return done; }
  const v = (await precomputedPlace(kind, id)) ?? (await buildPlace(kind, id));
  if (!("missing" in v)) { views.set(key, v); if (views.size > 64) views.delete(views.keys().next().value!); }
  return v;
}

export async function buildPlace(kind: PlaceKind, id: string): Promise<PlaceView | { missing: true }> {
  const plP = places(), bP = buildingsFiles();
  const parentP = kind === "tract" ? plP.then((p) => { const t = p?.tract[id]; return t ? { id: t[1], name: p.nta[t[1]]?.[0] ?? t[1] } : undefined; }) : undefined;
  const early = kind === "nta" || !/^[0-9]{5,11}$/.test(id) ? undefined : {
    rent: rentFor(kind, id, parentP), events: eventsFor(kind, id),
    lots: bP.then((b) => (b?.places ? json<PlaceLots>(`${b.places}${kind}/${id}.json`) : undefined)),
  };
  if (early) for (const p of Object.values(early)) p.catch(() => undefined);
  const pl = await plP;
  if (!pl) return { missing: true };
  let name: string, parents: PlaceView["parents"], children: { kind: "tract"; id: string; name: string }[] = [];
  if (kind === "tract") {
    const t = pl.tract[id];
    if (!t) return { missing: true };
    name = t[0]; parents = [{ kind: "nta", id: t[1], name: pl.nta[t[1]]?.[0] ?? t[1] }, { kind: "borough", id: id.slice(0, 5), name: t[2] }];
  } else if (kind === "nta") {
    const n = pl.nta[id];
    if (!n) return { missing: true };
    name = n[0]; parents = [{ kind: "borough", id: "", name: n[1] }];
    children = Object.entries(pl.tract).filter(([, t]) => t[1] === id).map(([tid, t]) => ({ kind: "tract" as const, id: tid, name: t[0] }));
  } else {
    if (!/^\d{5}$/.test(id) || (pl.zip && !pl.zip[id])) return { missing: true };
    name = `ZIP ${id}`; parents = [];
  }
  const evP = early?.events ?? eventsFor(kind, id);
  const [rent, events, lots, childRent, worth, root0, geo] = await Promise.all([
    early?.rent ?? rentFor(kind, id), evP,
    early?.lots ?? (kind === "nta" ? bP.then((b) => (b?.places ? ntaLots(b.places, children.map((c) => c.id)) : undefined)).catch(() => undefined) : undefined),
    kind === "nta" ? childRents(children.map((c) => c.id)) : Promise.resolve({} as Record<string, { v: number | null; m: number | null; top: boolean }>),
    evP.then((ev) => worthOf(kind, id, new Set(ev.map((e) => e.ds)))).catch(() => null),
    root(), manifest("geo"),
  ]);
  const links = placeLinks(pl, kind, id), set = geo?.tiles?.[`${kind}-2020`], tiles = basemapBase(geo?.tiles?.basemap?.url), areaBase = basemapBase(set?.url);
  return {
    kind, id, name, parents,
    map: tiles && areaBase && set && links.at ? placeMapSrc(kind, id, links.at, tiles, areaBase, set.maxzoom) : null,
    children: children.map((c) => ({ ...c, rent: childRent[c.id] ?? null })),
    rent, events, worth,
    lots: lots ? { lots: lots.lots, units: lots.units, top: lots.top.slice(0, 12) } : null,
    buildingsRefreshed: root0.datasets.buildings?.refreshed_at ?? null,
    ...links,
  };
}

export async function ntaLots(base: string, tracts: readonly string[]): Promise<PlaceLots | undefined> {
  const got = (await Promise.all(tracts.map((t) => json<PlaceLots>(`${base}tract/${t}.json`).catch(() => undefined)))).filter((f): f is PlaceLots => !!f);
  return got.length ? mergeLots(got) : undefined;
}

async function childRents(tracts: string[]) {
  const rent = await manifest("rent"), entry = rent && Object.values(rent.cubes).find((c) => c.level === "tract"), path = entry?.series["real-all"];
  if (!entry || !path) return {};
  const [list, c] = await Promise.all([ids(entry.ids), cube(path)]), last = c.years.at(-1)!;
  return Object.fromEntries(tracts.map((t) => {
    const i = list.indexOf(t), v = i >= 0 ? last.value[i]! : NO_VALUE, mo = i >= 0 ? last.moe[i]! : NO_VALUE;
    return [t, { v: v === NO_VALUE ? null : v, m: mo === NO_VALUE ? null : mo, top: i >= 0 && (last.flags[i]! & CubeFlag.topCoded) !== 0 }];
  }));
}
