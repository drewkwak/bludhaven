// Server-only reads for the building and place pages. Everything comes from published files (C4):
// the root manifest, dataset manifests, one block file, one owner shard, the tract's rent profile
// and series cubes. Hashed files never change, so they are kept in the isolate between requests.
import { openViolationsOf, type OpenViolationsLot } from "./openviol";
import { CubeFlag, decodeCube, decodeDataset, decodeRoot, NO_VALUE, type Cube, type DatasetManifest } from "@bludhaven/schema";
import { areaKey, type AreaFile, AREA_REACH, SUBWAY_CORE } from "@bludhaven/schema/areas";
import { blockOf, ownerKey, ownerShard, type BlockFile, type OwnerFile, type PlaceLots } from "@bludhaven/schema/building";
import { isNetworkId, networkShard, type NetworkFile, type NetworkIndex } from "@bludhaven/schema/owners";
import { indexEntry } from "@bludhaven/catalog";
import { edgeDrawing, serverPubFetch } from "../../lib/pub.server";
import { keptHit } from "../../lib/timing.server";
import type { Places } from "../../lib/data";
import type { BuildingView, NetworkRecord, NetworkSummary, NetworkView, PlaceEvents, PlaceKind, PlaceView, RentSeries } from "./types";
import { blockNeighbors, placeLinks } from "./links";
import { lotListedAt } from "./listedLot";
import { basemapBase, placeMapSrc, streetMapResponse, streetMapSrc } from "./stage/streetmap.server";
import { groundSrc } from "../owners/ground.server";
import { isStandoutArea, isStandoutBlock, STANDOUT_MIN_HOMES, type StandoutLevel } from "@bludhaven/schema";
import { lotShown, lotStandoutFacts, lotStandoutSentence, shownOf, standoutFacts, standoutSentence } from "../../lib/standouts";
import type { Worth } from "./types";
import { median, stand } from "./stand";
import { mergeLots } from "./placeLots";
import { isResidentialNta } from "../../lib/view";
import { decodeRing, footXY } from "@bludhaven/schema/footprints";
import { planTileKey, planTilesNear, type PlanTile } from "@bludhaven/schema/planned";
import type { PlanNear } from "./types";
import { standingOf } from "../../lib/landlords";
import type { LotSunFile } from "./stage/hologram/lotsun";
import { homeOf, housingKind, type LotStatus } from "./headlines";
import { energyCell, energyView, internetCell, internetView, utilitiesOn, type BlockInternet, type Offer } from "./utilityWords";
import { subwayFacts, type SubwayFacts, type SubwayIndex } from "../../lib/subway";
import { cellsAround, type NearbyRow } from "./betterNearby";
import type { FootCell } from "@bludhaven/schema/footprints";
import { lifeOf, moreLoans, type LotDeeds } from "./life";
import { streetRows, type TractStreetsFile } from "./streets";

const LIVE_MS = 60_000;
// Immutable files are kept by an estimate of the memory they hold, not by count. A building page
// reads about 57 files and a place page about 35; a count of 160 let three or four pages push out
// the city-wide sets and manifests every page shares, so a warm isolate read most of them again.
// JSON is counted at three times its size once parsed; binary cubes at their size.
const KEEP_BYTES = 48 * 1024 * 1024;
const KEEP_MAX = 2000;
/** What an unsized entry (one not read through json() or cube()) is counted as. */
const UNSIZED = 64 * 1024;
const live = new Map<string, { at: number; v: Promise<unknown> }>();
const kept = new Map<string, { v: Promise<unknown>; bytes: number }>();
let keptBytes = 0;
/** The estimated memory of the last read of each path, taken by immutable() when the read settles. */
const readCost = new Map<string, number>();

/** A file that can change (manifest.json): cached for a minute. */
function fresh<T>(path: string, f: () => Promise<T>): Promise<T> {
  const hit = live.get(path);
  if (hit && Date.now() - hit.at < LIVE_MS) return hit.v as Promise<T>;
  const v = f();
  live.set(path, { at: Date.now(), v });
  v.catch(() => live.delete(path));
  return v;
}
/** An immutable file: kept, least recently used dropped first once the estimate passes KEEP_BYTES. */
export function immutable<T>(path: string, f: () => Promise<T>): Promise<T> {
  const hit = kept.get(path);
  if (hit) {
    keptHit();
    kept.delete(path);
    kept.set(path, hit);
    return hit.v as Promise<T>;
  }
  const v = f();
  const entry = { v: v as Promise<unknown>, bytes: 0 };
  kept.set(path, entry);
  v.then(
    () => {
      const cost = readCost.get(path) ?? UNSIZED;
      readCost.delete(path);
      if (kept.get(path) !== entry) return;
      entry.bytes = cost;
      keptBytes += cost;
      trimKept();
    },
    () => {
      readCost.delete(path);
      if (kept.get(path) === entry) kept.delete(path);
    },
  );
  trimKept();
  return v;
}
function trimKept() {
  while ((keptBytes > KEEP_BYTES || kept.size > KEEP_MAX) && kept.size > 1) {
    const [k, e] = kept.entries().next().value!;
    kept.delete(k);
    keptBytes -= e.bytes;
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

export const root = () => fresh("manifest.json", async () => decodeRoot(await json("manifest.json")));
export async function manifest(id: string): Promise<DatasetManifest | undefined> {
  const e = (await root()).datasets[id];
  return e ? immutable(e.manifest, async () => decodeDataset(await json(e.manifest))) : undefined;
}
export const cube = (path: string) =>
  immutable(path, async () => {
    const r = await serverPubFetch(path);
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    const buf = await r.arrayBuffer();
    readCost.set(path, buf.byteLength);
    return decodeCube(buf);
  });
/**
 * The rows of a split set's area file for the cell [lon, lat] falls in (kept like any immutable
 * file); [] when the cell has no file (nothing in reach). Null when the set has no area files or
 * they reach less than `reach`: the caller reads the whole set instead.
 */
export async function areaRows<T>(dir: string | undefined, lon: number, lat: number, reach: number): Promise<T[] | null> {
  if (!dir) return null;
  const path = `${dir}${areaKey(lon, lat)}.json`;
  const f = await immutable(path, () => json<AreaFile<T>>(path));
  if (!f) return [];
  return f.reach >= reach ? f.rows : null;
}
export const ids = (path: string) => immutable(path, async () => (await json<string[]>(path)) ?? []);
export async function places() {
  const geo = await manifest("geo");
  const p = geo?.files?.places;
  return p ? immutable(p, async () => (await json<Places>(p))!) : undefined;
}

export const BOROUGH: Record<string, string> = { "1": "Manhattan", "2": "Bronx", "3": "Brooklyn", "4": "Queens", "5": "Staten Island" };
const COUNTY_BORO: Record<string, string> = { "36061": "1", "36005": "2", "36047": "3", "36081": "4", "36085": "5" };

/**
 * The typical area of each year of a cube, scaled: the median, or for counts the middle value
 * (upper of the two). Worked out once per cube, not on every page: it sorts every area.
 */
const typicals = new WeakMap<Cube, (number | null)[]>();
function typicalOf(c: Cube, scale: number, how: "median" | "middle" = "median", ids?: readonly string[]) {
  let m = typicals.get(c);
  if (!m) {
    // Only neighborhoods people live in: parks, cemeteries and airports pulled the typical
    // neighborhood's crime complaints down to 1,643 from 2,372 (place audit, cause B).
    const keep = ids ? ids.map((id) => isResidentialNta(id)) : undefined;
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

/** One area's yearly values from a series cube; null where the cube has no value. */
function seriesAt(c: Cube, i: number, scale = 1) {
  return c.years.map((y) => {
    const v = y.value[i]!, m = y.moe[i]!;
    return { year: y.year, v: v === NO_VALUE ? null : v * scale, m: m === NO_VALUE ? null : m * scale, flags: y.flags[i]! };
  });
}

export async function rentFor(
  level: "tract" | "nta" | "zip",
  id: string,
  parentOf?: { id: string; name: string } | Promise<{ id: string; name: string } | undefined>,
): Promise<RentSeries | null> {
  const rent = await manifest("rent");
  if (!rent) return null;
  const entry = Object.values(rent.cubes).find((c) => c.level === level);
  const path = entry?.series["real-all"];
  if (!entry || !path) return null;
  // The area's and its neighborhood's files at once, not one after another.
  const ntaEntry = level === "tract" && parentOf ? Object.values(rent.cubes).find((x) => x.level === "nta") : undefined;
  const ntaPath = ntaEntry?.series["real-all"];
  const ntaFiles = ntaEntry && ntaPath ? Promise.all([ids(ntaEntry.ids), cube(ntaPath)]) : undefined;
  ntaFiles?.catch(() => undefined);
  const [list, c] = await Promise.all([ids(entry.ids), cube(path)]);
  const i = list.indexOf(id);
  if (i < 0) return null;
  const scale = entry.scale ?? 1;
  const s = seriesAt(c, i, scale);
  const points = s.map((p) => ({ year: p.year, period: entry.periods[p.year] ?? String(p.year), v: p.v, m: p.m, top: (p.flags & CubeFlag.topCoded) !== 0 }));
  // Every place of this kind, each year: the typical one is the median, not a pooled city figure.
  const compare: NonNullable<RentSeries["compare"]> = [
    { key: "typical", label: `Typical ${level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "tract"}`, values: typicalOf(c, scale) },
  ];
  const parent = await parentOf;
  if (parent && ntaEntry && ntaFiles) {
    const [ntaIds, ntaCube] = await ntaFiles;
    const j = ntaIds.indexOf(parent.id);
    if (j >= 0) {
      const ns = seriesAt(ntaCube, j, ntaEntry.scale ?? 1);
      const by = new Map(ns.map((p) => [p.year, p.v]));
      compare.unshift({ key: "parent", label: parent.name, values: points.map((p) => by.get(p.year) ?? null) });
    }
  }
  return {
    level, baseYear: rent.base_year ?? null, points,
    source: "ACS 5-year, median gross rent",
    refreshed: (await root()).datasets.rent?.refreshed_at ?? null,
    compare,
    stand: standing(c, i, scale, points, rent.breaks[level]),
  };
}

/** The latest estimate and the change since 2010–14 (or the first estimate after it), among all places. */
function standing(c: Cube, i: number, scale: number, points: RentSeries["points"], bk: DatasetManifest["breaks"][string] | undefined): RentSeries["stand"] {
  const have = points.filter((p) => p.v != null && p.year >= 2009);
  const last = have[have.length - 1];
  if (!last) return undefined;
  const yl = c.years.find((y) => y.year === last.year)!;
  const vals = (y: Cube["years"][number]) => Array.from(y.value, (v) => (v === NO_VALUE ? null : v * scale));
  const cur = vals(yl);
  const amount = stand("amount", cur.filter((v): v is number => v != null), last.v!, last.m, bk?.amount?.["real-all"] ?? [], last.top);
  const base = have.find((p) => p.year === 2010) ?? have.find((p) => p.year === 2014) ?? have.find((p) => p.year >= 2010);
  let change = null;
  if (base && base !== last && !base.top && !last.top) {
    const yb = c.years.find((y) => y.year === base.year)!;
    const prev = vals(yb);
    const all: number[] = [];
    for (let j = 0; j < cur.length; j++) {
      const a = prev[j], b = cur[j];
      const capped = ((yb.flags[j]! | yl.flags[j]!) & CubeFlag.topCoded) !== 0;
      if (a != null && b != null && a > 0 && !capped) all.push((b / a - 1) * 100);
    }
    const pct = (last.v! / base.v! - 1) * 100;
    const moe = (Math.sqrt((base.m ?? 0) ** 2 + (last.m ?? 0) ** 2) / base.v!) * 100;
    change = stand("change", all, pct, moe, bk?.change?.pct ?? [-30, -15, -2, 2, 15, 30], false, base.m != null && last.m != null && Math.abs(pct) > moe);
  }
  return { amount, change, basePeriod: base?.period ?? null };
}

/** Yearly counts for a place from the event datasets that have its level, with the city total. */
const PLACE_EVENTS: { ds: string; label?: string }[] = [
  { ds: "hpd", label: "HPD violations" }, { ds: "hpdcomplaints", label: "Problems reported to HPD" }, { ds: "litigations", label: "Housing court cases" },
  { ds: "evictions", label: "Evictions" }, { ds: "dobviol", label: "DOB violations" }, { ds: "ecb", label: "ECB violations" },
  { ds: "dob", label: "Permits issued (DOB NOW)" }, { ds: "sales", label: "Sales" }, { ds: "311x", label: "311 requests" },
  { ds: "nypd", label: "Crime complaints" }, { ds: "collisions", label: "Crashes" },
];

async function eventsFor(level: "tract" | "nta" | "zip", id: string): Promise<PlaceEvents[]> {
  const out = await Promise.all(PLACE_EVENTS.map(async ({ ds, label }) => {
    const m = await manifest(ds).catch(() => undefined);
    const c = m?.cubes[`${ds}.${level}.2020`];
    const path = c?.series.nominal;
    if (!m || !c || !path) return null;
    const [list, cb] = await Promise.all([ids(c.ids), cube(path).catch(() => undefined)]);
    const i = list.indexOf(id);
    if (i < 0 || !cb) return null;
    const scale = c.scale ?? 1;
    const here = seriesAt(cb, i, scale);
    // The median area, so a count reads against a typical place of the same kind.
    const typical = typicalOf(cb, scale, "middle", level === "nta" ? list : undefined);
    const h = m.headline as {
      partialYear?: number | null; throughDate?: string | null;
      floods?: { cells?: { year: number; count: number; counted: number; tract?: string; nta?: string; zip?: string }[] };
    } | undefined;
    const capped = (h?.floods?.cells ?? []).filter((f) => f[level] === id).map(({ year, count, counted }) => ({ year, count, counted }));
    return {
      ...(capped.length ? { capped } : {}),
      ds, label: label ?? indexEntry(ds)?.name ?? ds, unit: c.measure,
      years: here.map((p) => p.year), values: here.map((p) => p.v), typical,
      partialYear: h?.partialYear ?? null, through: h?.throughDate ?? null,
      crosswalked: (c.crosswalked_years?.length ?? 0) > 0, refreshed: m.refreshed_at, source: c.source,
    } satisfies PlaceEvents;
  }));
  return out.filter((x): x is PlaceEvents => !!x && x.values.some((v) => v));
}

export async function buildingsFiles() {
  const m = await manifest("buildings");
  if (!m?.files?.lots) return undefined;
  return { m, lots: m.files.lots, owners: m.files.owners, places: m.files.places, streets: m.files.streets };
}

/** Worth knowing (ADR 0018): what clears the bar for a place, leaving out the measures the page already shows. */
async function worthOf(level: StandoutLevel, id: string, skip: ReadonlySet<string> = new Set()): Promise<Worth | null> {
  const m = await manifest("standouts").catch(() => undefined);
  const dir = (m as { profiles?: string } | undefined)?.profiles;
  if (!dir) return null;
  const f = await json<unknown>(`${dir}${level}/${id}.json`).catch(() => undefined);
  if (!isStandoutArea(f)) return null;
  const items = shownOf(f, skip);
  const also = f.breaks[0]?.text ?? null;
  return items.length || also ? { level, id, items: items.map((x) => ({ m: x.m, text: standoutSentence(x, level), facts: standoutFacts(x) })), also } : null;
}

/** Worth knowing for a lot (ADR 0020): what stands out against buildings like it, from its block's file. */
async function worthOfLot(bbl: string): Promise<Worth | null> {
  const m = await manifest("standouts").catch(() => undefined);
  const dir = (m as { profiles?: string; headline?: { lots?: boolean } } | undefined);
  if (!dir?.profiles || !dir.headline?.lots) return null;
  const f = await json<unknown>(`${dir.profiles}lot/${blockOf(bbl)}.json`).catch(() => undefined);
  if (!isStandoutBlock(f)) return null;
  const items = lotShown(f, bbl);
  return items.length ? { level: "lot", id: bbl, items: items.map((x) => ({ m: x.m, text: lotStandoutSentence(x), facts: lotStandoutFacts(x) })), also: null } : null;
}

/** One block file (hashed, so kept). */
export const blockFile = (path: string) => immutable(path, () => json<BlockFile>(path));
/** One footprints cell (the street map fills a lot's own buildings from it). */
export const footCellFile = (path: string) => immutable(path, () => json<FootCell>(path));
/**
 * A building's street map (/streetmap.svg?…), through edgeDrawing: drawn once per isolate and kept in
 * this data center's cache. `src` is the path and query, as streetMapSrc writes it.
 */
export const streetMapDrawing = (src: string) =>
  edgeDrawing(src, () => streetMapResponse(new Request(new URL(src, "http://local")), blockFile, footCellFile));

/** The lot on the same block that the city lists under the asked address, when this lot isn't listed under it. */
export async function listedElsewhere(bbl: string, asked: string): Promise<string | undefined> {
  const b = await buildingsFiles();
  const block = b && (await blockFile(`${b.lots}${blockOf(bbl)}.json`).catch(() => undefined));
  return block ? lotListedAt(block, bbl, asked) : undefined;
}

export async function loadBuilding(bbl: string, opts: { preview?: string } = {}): Promise<BuildingView | { missing: "data" | "lot" }> {
  const b = await buildingsFiles();
  if (!b) return { missing: "data" };
  const showUtil = utilitiesOn(opts.preview);
  // The reads that need only the BBL start with the block file instead of after it: on a first
  // visit each is an R2 round trip, and waiting for the block first put one more in front of all of
  // them. Each is the same call the page makes below (kept files are shared by path), so what the
  // page shows is unchanged; for a lot that isn't there they are dropped unread.
  const early = /^[1-5]\d{9}$/.test(bbl) ? earlyReads(bbl, showUtil) : undefined;
  const block = await blockFile(`${b.lots}${blockOf(bbl)}.json`);
  const lot = block?.lots[bbl];
  if (!lot) return { missing: "lot" };
  const at: [number, number] | null = lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : null;
  // Every read below starts at once; the few that need another's answer wait on just that one.
  // (In waves, each wave's slowest read held up the next, which was most of the page's server time.)
  const plP = places();
  const footP = manifest("footprints").catch(() => undefined);
  // lotfacts for the home report; imported here, not at the top, since compare's loader imports this file.
  const compareP = import("../compare/data.server");
  const nearP = compareP.then((m) => m.lotNear(bbl, at)).catch(() => null);
  // The schools and subway area files need only the point, not lotfacts' answer: start them now.
  if (at) {
    void compareP.then((m) => m.warmSchools(at)).catch(() => undefined);
    warmSubway(at);
  }
  const [pl, geo, rent, owner, around, network, worth, worthLot, openViol, foot, planned, near, status, nearby, deeds, internet, sun, subway, asp, transit, placenames, restroom, businesses] = await Promise.all([
    plP,
    manifest("geo"),
    lot.t
      ? plP.then((pl) => {
          const t0 = pl?.tract[lot.t!];
          return rentFor("tract", lot.t!, t0 ? { id: t0[1], name: pl?.nta[t0[1]]?.[0] ?? t0[1] } : undefined);
        })
      : Promise.resolve(null),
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
  const tiles = basemapBase(geo?.tiles?.basemap?.url);
  const geoM = at ? geo : undefined;
  const tr = lot.t ? pl?.tract[lot.t] : undefined;
  const h = b.m.headline as BuildingView["meta"];
  const view: BuildingView = {
    bbl, lot,
    place: {
      tract: lot.t, tractName: tr?.[0] ?? null, nta: tr?.[1] ?? null, ntaName: tr ? (pl?.nta[tr[1]]?.[0] ?? null) : null,
      borough: BOROUGH[bbl[0]!] ?? "",
    },
    rent,
    owner: owner ? { name: owner.name, n: owner.n, units: owner.units, lots: owner.lots.filter((l) => l[0] !== bbl).slice(0, 40) } : null,
    around: around ? { lots: around.lots, units: around.units, top: around.top.filter((l) => l[0] !== bbl).slice(0, 8) } : null,
    block: blockNeighbors(block, bbl),
    network,
    worth,
    worthLot,
    openViol,
    footprints: lot.lon != null && lot.lat != null ? (foot?.files?.cells ?? null) : null,
    planned,
    near,
    status,
    subway,
    // Published file paths only: a destination is placed in the browser, so it never reaches the server.
    trip: subway && transit?.files?.graph ? { graph: transit.files.graph, names: placenames?.files?.index ?? null, places: geoM?.files?.places ?? null } : null,
    asp,
    restroom,
    businesses,
    utilities: showUtil
      ? { internet: internet ? internetView(internet) : null, energy: energyView(status?.energy), nycha: housingKind(lot) === "public", homes: housingKind(lot) !== "none" }
      : null,
    housing: housingKind(lot),
    sun,
    map: tiles && lot.lon != null && lot.lat != null ? streetMapSrc(bbl, tiles, b.lots, foot?.files?.cells) : null,
    meta: { ...h, refreshed: b.m.refreshed_at },
  };
  // "Now" is the year the building files were built.
  const year = new Date(b.m.refreshed_at).getUTCFullYear();
  const events = lifeOf(lot, status, deeds?.lot, near?.flood?.sandy, year);
  const life = events.length >= 3 ? { events, through: deeds?.through ?? null, loans: moreLoans(deeds?.lot) } : null;
  const sale = deeds?.lot?.sales?.find((x) => x[1] > 1000);
  const lastDeed = sale ? { d: sale[0], usd: sale[1], lots: sale[2], part: sale[3] != null && sale[3] < 100 } : null;
  const home = homeOf(view, nearby, deeds?.lot ?? null);
  const u = view.utilities;
  if (u) {
    // The basics row names the best internet on the block and the energy grade; #utilities has the rest.
    // Where people live, the internet cell always shows: a plain no-data line rather than a gap.
    const net = u.homes ? internetCell(u.internet) : null;
    home.basics = { ...home.basics, ...(net ? { internet: net } : {}), ...(u.energy ? { energy: energyCell(u.energy) } : {}) };
  }
  return { ...view, home, life, lastDeed };
}

/**
 * The building page's reads that need only the BBL, started together (loadBuilding). Each settles,
 * never rejects, except `sun`, which the page reads only for a lot with a point and footprints.
 */
function earlyReads(bbl: string, showUtil: boolean) {
  const sun = lotSun(bbl);
  sun.catch(() => undefined);
  // lotfacts' block file and index, which lotNear reads first; lotNear asks for the same kept files.
  void import("../compare/data.server").then((m) => m.lotFactsFiles(bbl)).catch(() => undefined);
  return {
    network: networkOf(bbl).catch(() => null),
    openViol: openViolationsAt(bbl).catch(() => null),
    status: lotStatus(bbl).catch(() => null),
    deeds: lotDeeds(bbl).catch(() => null),
    internet: showUtil ? lotInternet(bbl).catch(() => null) : null,
    sun,
    businesses: import("../business/lot.server").then((m) => m.lotBusinesses(bbl)).catch(() => null),
  };
}

/** Starts the reads subwayAt makes for a point (the index without its track cells, and the point's area file). */
function warmSubway(at: [number, number]) {
  void manifest("subwayfacts")
    .then((m) => {
      const core = m?.files?.[SUBWAY_CORE], track = m?.files?.track;
      if (core && track) return Promise.all([immutable(core, () => json<SubwayIndex>(core)), areaRows(track, at[0], at[1], AREA_REACH.track)]);
    })
    .catch(() => undefined);
}

/** The lot's sun worked out ahead (the lotsun set), with the days it is for; null when the set or lot isn't there. */
async function lotSun(bbl: string): Promise<BuildingView["sun"]> {
  const m = await manifest("lotsun").catch(() => undefined);
  const dir = m?.files?.lots;
  const h = m?.headline as { winter?: string; summer?: string } | undefined;
  if (!dir || !h?.winter || !h.summer) return null;
  const path = `${dir}${bbl.slice(0, 6)}.json`;
  const f = await immutable(path, () => json<LotSunFile>(path));
  const lot = f?.lots?.[bbl];
  return lot ? { lot, days: { winter: h.winter, summer: h.summer } } : null;
}

/** The lot's deeds and loans from the lotdeeds set (one file per tax block), and the day ACRIS records run through. */
async function lotDeeds(bbl: string): Promise<{ lot: LotDeeds | null; through: string | null } | null> {
  const files = (await manifest("lotdeeds").catch(() => undefined))?.files;
  if (!files?.lots) return null;
  const path = `${files.lots}${bbl.slice(0, 6)}.json`;
  const [f, idx] = await Promise.all([
    immutable(path, () => json<{ lots?: Record<string, LotDeeds> }>(path)),
    files.index ? immutable(files.index, () => json<{ through?: string }>(files.index!)).catch(() => undefined) : undefined,
  ]);
  return { lot: f?.lots?.[bbl] ?? null, through: idx?.through ?? null };
}

/** The rental buildings in the nine nearby-grid cells around a point (betterNearby.ts), or null without the grid. */
async function nearbyRows(dir: string | undefined, at: [number, number]): Promise<NearbyRow[] | null> {
  if (!dir) return null;
  const cells = await Promise.all(
    cellsAround(at[0], at[1]).map((k) => {
      const path = `${dir}${k}.json`;
      return immutable(path, () => json<{ b?: NearbyRow[] }>(path)).catch(() => undefined);
    }),
  );
  return cells.flatMap((c) => c?.b ?? []);
}

/**
 * The subway from this address, or null when the set isn't there. Reads the index without its track
 * cells plus the cells of this address's area when the set has them, else the whole index.
 */
async function subwayAt(at: [number, number], homeId?: string, homeM?: number): Promise<SubwayFacts | null> {
  const files = (await manifest("subwayfacts").catch(() => undefined))?.files;
  const core = files?.[SUBWAY_CORE];
  if (core && files?.track) {
    const [ix, cells] = await Promise.all([immutable(core, () => json<SubwayIndex>(core)), areaRows<SubwayIndex["track"]["cells"][number]>(files.track, at[0], at[1], AREA_REACH.track)]);
    if (ix && cells) return subwayFacts({ ...ix, track: { cell_m: ix.track.cell_m, cells } }, at, homeId, homeM);
  }
  const path = files?.index;
  if (!path) return null;
  const ix = await immutable(path, () => json<SubwayIndex>(path));
  return ix ? subwayFacts(ix, at, homeId, homeM) : null;
}

/** Internet on the lot's 2020 census block (broadband set, one file per tax block), or null when the set or lot isn't there. */
async function lotInternet(bbl: string): Promise<BlockInternet | null> {
  const dir = (await manifest("broadband").catch(() => undefined))?.files?.lots;
  if (!dir) return null;
  const path = `${dir}${blockOf(bbl)}.json`;
  const f = await immutable(path, () => json<{ as_of?: string | null; cb?: Record<string, Offer[]>; lots?: Record<string, string> }>(path));
  const cb = f?.lots?.[bbl];
  const offers = cb ? f?.cb?.[cb] : undefined;
  // A key shorter than a block (block group or tract): the FCC lists no homes on the lot's own block.
  return offers ? { as_of: f?.as_of ?? null, offers, ...(cb!.length < 15 ? { near: true } : {}) } : null;
}

/** The lot's facts from the lotstatus set (one file per tax block), or null when the set or lot isn't there. */
async function lotStatus(bbl: string): Promise<LotStatus | null> {
  const dir = (await manifest("lotstatus").catch(() => undefined))?.files?.lots;
  if (!dir) return null;
  const path = `${dir}${bbl.slice(0, 6)}.json`;
  const f = await immutable(path, () => json<{ lots?: Record<string, LotStatus> }>(path));
  return f?.lots?.[bbl] ?? null;
}

/** How far the planned set looks around a lot, metres, and how many it sends. */
const PLAN_REACH_M = 500;
const PLAN_MAX = 4;
const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/**
 * Planned buildings that could shade a lot (ADR 0025): within PLAN_REACH_M and within six times their
 * height (a shadow is that long when the sun is under 10 degrees up), the lot's own left out,
 * nearest first.
 */
async function plannedNear(bbl: string, lon: number, lat: number): Promise<PlanNear[] | null> {
  const m = await manifest("planned").catch(() => undefined);
  const dir = m?.files?.tiles;
  if (!dir) return null;
  const [x, y] = footXY(lon, lat);
  const tiles = await Promise.all(
    planTilesNear(x, y, PLAN_REACH_M).map((t) => {
      const path = `${dir}${planTileKey(...t)}.json`;
      return immutable(path, () => json<PlanTile>(path)).catch(() => undefined);
    }),
  );
  const out: PlanNear[] = [];
  for (const t of tiles)
    for (const [job, b, hDm, stories, status, since, address, cell, rings] of t?.b ?? []) {
      if (b === bbl || !rings[0]) continue;
      const r = decodeRing(rings[0], cell);
      let d = Infinity;
      for (let i = 0; i < r.length; i++) {
        const [ax, ay] = r[i]!, [bx, by] = r[(i + 1) % r.length]!;
        const ex = bx - ax, ey = by - ay, L = ex * ex + ey * ey;
        const u = L ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / L)) : 0;
        d = Math.min(d, Math.hypot(ax + ex * u - x, ay + ey * u - y));
      }
      const h = hDm / 10;
      if (d > Math.min(PLAN_REACH_M, 6 * h)) continue;
      const cx = r.reduce((a, p) => a + p[0], 0) / r.length - x, cy = r.reduce((a, p) => a + p[1], 0) / r.length - y;
      const side = COMPASS[Math.round(((Math.atan2(cx, cy) * 180) / Math.PI + 360) % 360 / 45) % 8]!;
      out.push({ job, bbl: b, address, stories, heightM: h, status, since, distM: Math.round(d), side, cell, rings });
    }
  return out.sort((a, b) => a.distM - b.distM).slice(0, PLAN_MAX);
}

/** The lot's open HPD violations by name (hpdopen): files.lots5 + the BBL's first five digits, or
 * files.lots + its first four in sets published before the smaller shards. */
export async function openViolationsAt(bbl: string): Promise<BuildingView["openViol"]> {
  const m = await manifest("hpdopen").catch(() => undefined);
  const [p, n] = m?.files?.lots5 ? [m.files.lots5, 5] : [m?.files?.lots, 4];
  if (!p) return null;
  const path = `${p}${bbl.slice(0, n)}.json`;
  const f = (await immutable(path, () => json<Record<string, OpenViolationsLot>>(path)).catch(() => undefined))?.[bbl];
  if (!f) return null;
  const onFloors = openViolationsOf(f, 10).flatMap((x) => (x.story != null ? [{ cls: x.cls, story: x.story }] : []));
  return { open: f.open ?? {}, worst: openViolationsOf(f), onFloors };
}

async function ownerOf(name: string | undefined, prefix: string | undefined) {
  if (!name || !prefix) return undefined;
  const k = ownerKey(name);
  return (await json<OwnerFile>(`${prefix}${ownerShard(k)}.json`))?.[k];
}

async function ownersFiles() {
  const m = await manifest("owners");
  const networks = m?.files?.networks, lots = m?.files?.lots;
  return m && networks && lots ? { m, networks, lots } : undefined;
}
const networkFile = (prefix: string, id: string) => immutable(`${prefix}${id}.json`, () => json<NetworkFile>(`${prefix}${id}.json`));

/** The lot's network, with this lot's own links and the network's largest other lots. */
async function networkOf(bbl: string): Promise<NetworkSummary | null> {
  const o = await ownersFiles();
  if (!o) return null;
  const idx = await immutable(`${o.lots}${networkShard(bbl)}.json`, () => json<NetworkIndex>(`${o.lots}${networkShard(bbl)}.json`));
  const hit = idx?.[bbl];
  if (!hit) return null;
  const f = await networkFile(o.networks, hit[0]);
  if (!f) return null;
  const mine = f.lots.find((l) => l[0] === bbl);
  const record = await recordOf(f.id).catch(() => null);
  return {
    record,
    id: f.id, name: f.name, office: !!f.office, n: f.n, units: f.units, orgs: f.orgs.length,
    via: (mine?.[3] ?? []).map((i) => f.keys[i]!).filter(Boolean),
    lots: f.lots.filter((l) => l[0] !== bbl).slice(0, 10).map(([b, a, u]) => [b, a, u]),
  };
}

interface LandlordTop { measures: string[]; min_homes: number; from: number; to: number }

/** The network's housing-code record over the landlords index's 36 months (ADR 0015), with its standing. */
async function recordOf(id: string): Promise<NetworkRecord | null> {
  const m = await manifest("landlords");
  const f = m?.files;
  if (!f?.top || !f.dist || !f.stats) return null;
  const sh = id.slice(0, 2);
  const [top, dist, stats, worst] = await Promise.all([
    immutable(f.top, () => json<LandlordTop>(f.top!)),
    immutable(f.dist, () => json<{ dist: Record<string, number[]> }>(f.dist!)),
    immutable(`${f.stats}${sh}.json`, () => json<Record<string, number[]>>(`${f.stats}${sh}.json`)),
    f.worst ? immutable(`${f.worst}${sh}.json`, () => json<Record<string, [string, string | null, number, number]>>(`${f.worst}${sh}.json`)).catch(() => undefined) : undefined,
  ]);
  const w = worst?.[id];
  const row = stats?.[id];
  if (!top || !row) return null;
  const at = (k: string) => standingOf(row, top.measures, k, dist?.dist[k], top.min_homes);
  const v = at("hpdviol"), c = at("hpdcomp");
  if (!v) return null;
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

/** HPD violations on each of a network's lots over the landlords index's window; a lot not listed has none. Null before the index has them. */
async function lotViolationsOf(id: string): Promise<Record<string, number> | null> {
  const f = (await manifest("landlords"))?.files;
  if (!f?.lots) return null;
  const sh = `${f.lots}${id.slice(0, 2)}.json`;
  const rows = await immutable(sh, () => json<Record<string, Record<string, number>>>(sh));
  return rows ? (rows[id] ?? {}) : null;
}

// Finished place views, by data version: a second visit to a place, or a client navigation back to
// it, does no work.
const views = new Map<string, PlaceView>();

declare const __PLACE_VIEW_CODE__: string | undefined;
/** The hash of the code that builds a place view (viewcode.ts), set by the app's build. */
const VIEW_CODE = typeof __PLACE_VIEW_CODE__ === "string" ? __PLACE_VIEW_CODE__ : undefined;

/** Every published dataset a place view reads. The precomputed views record each one's version. */
export const PLACE_VIEW_INPUTS = ["rent", "geo", "buildings", "standouts", ...PLACE_EVENTS.map((e) => e.ds)];

/** What the placeviews manifest carries (bun pipeline placeviews). */
export interface PlaceViewsHeadline {
  code: string;
  /** Each input dataset's version when the views were built; null when it was not published. */
  inputs: Record<string, string | null>;
  counts: Record<string, number>;
}

/**
 * The nightly build's view of a place: one small file instead of a dozen cubes, used only when it
 * was built by this code from exactly the data published now. Anything else is undefined, and the
 * page is built here as before.
 */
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
  const version = (await root()).generated_at;
  const key = `${version} ${kind} ${id}`;
  const done = views.get(key);
  if (done) {
    views.delete(key);
    views.set(key, done);
    return done;
  }
  const v = (await precomputedPlace(kind, id)) ?? (await buildPlace(kind, id));
  if (!("missing" in v)) {
    views.set(key, v);
    if (views.size > 64) views.delete(views.keys().next().value!);
  }
  return v;
}

export async function buildPlace(kind: PlaceKind, id: string): Promise<PlaceView | { missing: true }> {
  // Everything that does not need the place's name starts now, beside the places file: the reads
  // run side by side rather than one after another. The tract's neighborhood comes from places.
  const plP = places();
  const parentP = kind === "tract" ? plP.then((pl) => {
    const t = pl?.tract[id];
    return t ? { id: t[1], name: pl.nta[t[1]]?.[0] ?? t[1] } : undefined;
  }) : undefined;
  const bP = buildingsFiles();
  const early = kind === "nta" || !/^[0-9]{5,11}$/.test(id) ? undefined : {
    rent: rentFor(kind, id, parentP),
    events: eventsFor(kind, id),
    lots: bP.then((b) => (b?.places ? json<PlaceLots>(`${b.places}${kind}/${id}.json`) : undefined)),
    streets: kind === "tract" ? bP.then((b) => (b?.streets ? json<TractStreetsFile>(`${b.streets}tract/${id}.json`) : undefined)) : Promise.resolve(undefined),
  };
  if (early) for (const p of Object.values(early)) p.catch(() => undefined);
  const pl = await plP;
  if (!pl) return { missing: true };
  let name: string, parents: PlaceView["parents"], children: { kind: "tract"; id: string; name: string }[] = [];
  if (kind === "tract") {
    const t = pl.tract[id];
    if (!t) return { missing: true };
    name = t[0];
    parents = [{ kind: "nta", id: t[1], name: pl.nta[t[1]]?.[0] ?? t[1] }, { kind: "borough", id: id.slice(0, 5), name: t[2] }];
  } else if (kind === "nta") {
    const n = pl.nta[id];
    if (!n) return { missing: true };
    name = n[0];
    parents = [{ kind: "borough", id: "", name: n[1] }];
    children = Object.entries(pl.tract).filter(([, t]) => t[1] === id).map(([tid, t]) => ({ kind: "tract" as const, id: tid, name: t[0] }));
  } else {
    if (!/^\d{5}$/.test(id) || (pl.zip && !pl.zip[id])) return { missing: true };
    name = `ZIP ${id}`;
    parents = [];
  }
  const evP = early?.events ?? eventsFor(kind, id);
  const [rent, events, lots, childRent, worth] = await Promise.all([
    early?.rent ?? rentFor(kind, id),
    evP,
    early?.lots ?? (kind === "nta" ? bP.then((b) => (b?.places ? ntaLots(b.places, children.map((c) => c.id)) : undefined)).catch(() => undefined) : undefined),
    kind === "nta" ? childRents(children.map((c) => c.id)) : Promise.resolve({} as Record<string, { v: number | null; m: number | null; top: boolean }>),
    evP.then((ev) => worthOf(kind, id, new Set(ev.map((e) => e.ds)))).catch(() => null),
  ]);
  const [root0, geo, streets] = await Promise.all([root(), manifest("geo"), early?.streets.catch(() => undefined)]);
  const links = placeLinks(pl, kind, id);
  const set = geo?.tiles?.[`${kind}-2020`], tiles = basemapBase(geo?.tiles?.basemap?.url), areaBase = basemapBase(set?.url);
  return {
    kind, id, name, parents,
    map: tiles && areaBase && set && links.at ? placeMapSrc(kind, id, links.at, tiles, areaBase, set.maxzoom) : null,
    children: children.map((c) => ({ ...c, rent: childRent[c.id] ?? null })),
    rent, events, worth,
    lots: lots ? { lots: lots.lots, units: lots.units, top: lots.top.slice(0, 12) } : null,
    streets: streets?.v === 1 ? streetRows(streets) : null,
    buildingsRefreshed: root0.datasets.buildings?.refreshed_at ?? null,
    ...links,
  };
}

/**
 * A neighborhood's homes and busiest buildings, from its tracts' files: the buildings set publishes
 * tracts and ZIP codes only, so no neighborhood page showed Homes or Most active buildings (place
 * audit, cause P). Ranked the way a tract's are: HPD violations, then records of any kind.
 */
export async function ntaLots(base: string, tracts: readonly string[]): Promise<PlaceLots | undefined> {
  const files = await Promise.all(tracts.map((t) => json<PlaceLots>(`${base}tract/${t}.json`).catch(() => undefined)));
  const got = files.filter((f): f is PlaceLots => !!f);
  if (!got.length) return undefined;
  return mergeLots(got);
}


/** The latest rent for each tract of a neighborhood, from the same series cube. */
async function childRents(tracts: string[]) {
  const rent = await manifest("rent");
  const entry = rent && Object.values(rent.cubes).find((c) => c.level === "tract");
  const path = entry?.series["real-all"];
  if (!entry || !path) return {};
  const [list, c] = await Promise.all([ids(entry.ids), cube(path)]);
  const last = c.years[c.years.length - 1]!;
  return Object.fromEntries(tracts.map((t) => {
    const i = list.indexOf(t);
    const v = i >= 0 ? last.value[i]! : NO_VALUE, m = i >= 0 ? last.moe[i]! : NO_VALUE;
    return [t, { v: v === NO_VALUE ? null : v, m: m === NO_VALUE ? null : m, top: i >= 0 && (last.flags[i]! & CubeFlag.topCoded) !== 0 }];
  }));
}

export const boroughOfCounty = (c: string) => BOROUGH[COUNTY_BORO[c] ?? ""] ?? "";
