// Server-only reads for the building and place pages. Everything comes from published files (C4):
// the root manifest, dataset manifests, one block file, one owner shard, the tract's rent profile
// and series cubes. Hashed files never change, so they are kept in the isolate between requests.
import { CubeFlag, decodeCube, decodeDataset, decodeRoot, NO_VALUE, type Cube, type DatasetManifest } from "@bludhaven/schema";
import { blockOf, ownerKey, ownerShard, type BlockFile, type OwnerFile, type PlaceLots } from "@bludhaven/schema/building";
import { isNetworkId, networkShard, type NetworkFile, type NetworkIndex } from "@bludhaven/schema/owners";
import { indexEntry } from "@bludhaven/catalog";
import { serverPubFetch } from "../../lib/pub.server";
import type { Places } from "../../lib/data";
import type { BuildingView, NetworkSummary, NetworkView, PlaceEvents, PlaceKind, PlaceView, RentSeries } from "./types";
import { blockNeighbors, placeLinks } from "./links";
import { median, stand } from "./stand";

const LIVE_MS = 60_000;
const KEEP = 48;
const live = new Map<string, { at: number; v: Promise<unknown> }>();
const kept = new Map<string, Promise<unknown>>();

/** A file that can change (manifest.json): cached for a minute. */
function fresh<T>(path: string, f: () => Promise<T>): Promise<T> {
  const hit = live.get(path);
  if (hit && Date.now() - hit.at < LIVE_MS) return hit.v as Promise<T>;
  const v = f();
  live.set(path, { at: Date.now(), v });
  v.catch(() => live.delete(path));
  return v;
}
/** An immutable file: kept, least recently used dropped first. */
export function immutable<T>(path: string, f: () => Promise<T>): Promise<T> {
  const hit = kept.get(path);
  if (hit) {
    kept.delete(path);
    kept.set(path, hit);
    return hit as Promise<T>;
  }
  const v = f();
  kept.set(path, v);
  v.catch(() => kept.delete(path));
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return v;
}

export async function json<T>(path: string): Promise<T | undefined> {
  const r = await serverPubFetch(path);
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return (await r.json()) as T;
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
    return decodeCube(await r.arrayBuffer());
  });
export const ids = (path: string) => immutable(path, async () => (await json<string[]>(path)) ?? []);
export async function places() {
  const geo = await manifest("geo");
  const p = geo?.files?.places;
  return p ? immutable(p, async () => (await json<Places>(p))!) : undefined;
}

export const BOROUGH: Record<string, string> = { "1": "Manhattan", "2": "Bronx", "3": "Brooklyn", "4": "Queens", "5": "Staten Island" };
const COUNTY_BORO: Record<string, string> = { "36061": "1", "36005": "2", "36047": "3", "36081": "4", "36085": "5" };

/** One area's yearly values from a series cube; null where the cube has no value. */
function seriesAt(c: Cube, i: number, scale = 1) {
  return c.years.map((y) => {
    const v = y.value[i]!, m = y.moe[i]!;
    return { year: y.year, v: v === NO_VALUE ? null : v * scale, m: m === NO_VALUE ? null : m * scale, flags: y.flags[i]! };
  });
}

export async function rentFor(level: "tract" | "nta" | "zip", id: string, parent?: { id: string; name: string }): Promise<RentSeries | null> {
  const rent = await manifest("rent");
  if (!rent) return null;
  const entry = Object.values(rent.cubes).find((c) => c.level === level);
  const path = entry?.series["real-all"];
  if (!entry || !path) return null;
  const i = (await ids(entry.ids)).indexOf(id);
  if (i < 0) return null;
  const c = await cube(path);
  const scale = entry.scale ?? 1;
  const s = seriesAt(c, i, scale);
  const points = s.map((p) => ({ year: p.year, period: entry.periods[p.year] ?? String(p.year), v: p.v, m: p.m, top: (p.flags & CubeFlag.topCoded) !== 0 }));
  // Every place of this kind, each year: the typical one is the median, not a pooled city figure.
  const col = (y: Cube["years"][number]) => {
    const xs: (number | null)[] = [];
    for (let j = 0; j < y.value.length; j++) xs.push(y.value[j] === NO_VALUE ? null : y.value[j]! * scale);
    return xs;
  };
  const compare: NonNullable<RentSeries["compare"]> = [
    { key: "typical", label: `Typical ${level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "tract"}`, values: c.years.map((y) => median(col(y))) },
  ];
  if (parent && level === "tract") {
    const ntaEntry = Object.values(rent.cubes).find((x) => x.level === "nta");
    const ntaPath = ntaEntry?.series["real-all"];
    const j = ntaEntry ? (await ids(ntaEntry.ids)).indexOf(parent.id) : -1;
    if (ntaEntry && ntaPath && j >= 0) {
      const ns = seriesAt(await cube(ntaPath), j, ntaEntry.scale ?? 1);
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
  const base = have.find((p) => p.year === 2014) ?? have.find((p) => p.year >= 2010);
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
  { ds: "hpd", label: "HPD violations" }, { ds: "hpdcomplaints", label: "HPD complaints" }, { ds: "litigations", label: "Housing court cases" },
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
    const list = await ids(c.ids);
    const i = list.indexOf(id);
    if (i < 0) return null;
    const cb = await cube(path).catch(() => undefined);
    if (!cb) return null;
    const scale = c.scale ?? 1;
    const here = seriesAt(cb, i, scale);
    // The median area, so a count reads against a typical place of the same kind.
    const typical = cb.years.map((y) => {
      const xs: number[] = [];
      for (let j = 0; j < y.value.length; j++) if (y.value[j] !== NO_VALUE) xs.push(y.value[j]! * scale);
      xs.sort((a, b) => a - b);
      return xs.length ? xs[Math.floor(xs.length / 2)]! : null;
    });
    const h = m.headline as { partialYear?: number | null; throughDate?: string | null } | undefined;
    return {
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
  return { m, lots: m.files.lots, owners: m.files.owners, places: m.files.places };
}

export async function loadBuilding(bbl: string): Promise<BuildingView | { missing: "data" | "lot" }> {
  const b = await buildingsFiles();
  if (!b) return { missing: "data" };
  const block = await immutable(`${b.lots}${blockOf(bbl)}.json`, () => json<BlockFile>(`${b.lots}${blockOf(bbl)}.json`));
  const lot = block?.lots[bbl];
  if (!lot) return { missing: "lot" };
  const pl = await places();
  const t0 = lot.t ? pl?.tract[lot.t] : undefined;
  const [rent, owner, around, network] = await Promise.all([
    lot.t ? rentFor("tract", lot.t, t0 ? { id: t0[1], name: pl?.nta[t0[1]]?.[0] ?? t0[1] } : undefined) : Promise.resolve(null),
    ownerOf(lot.o, b.owners),
    lot.t && b.places ? json<PlaceLots>(`${b.places}tract/${lot.t}.json`) : Promise.resolve(undefined),
    networkOf(bbl).catch(() => null),
  ]);
  const tr = lot.t ? pl?.tract[lot.t] : undefined;
  const h = b.m.headline as BuildingView["meta"];
  return {
    bbl, lot,
    place: {
      tract: lot.t, tractName: tr?.[0] ?? null, nta: tr?.[1] ?? null, ntaName: tr ? (pl?.nta[tr[1]]?.[0] ?? null) : null,
      borough: BOROUGH[bbl[0]!] ?? "",
    },
    rent,
    owner: owner ? { name: owner.name, n: owner.n, units: owner.units, lots: owner.lots.filter((l) => l[0] !== bbl).slice(0, 40) } : null,
    around: around ? { lots: around.lots, units: around.units, top: around.top.filter((l) => l[0] !== bbl).slice(0, 8) } : null,
    block: blockNeighbors(block!, bbl),
    network,
    meta: { ...h, refreshed: b.m.refreshed_at },
  };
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
  return {
    id: f.id, name: f.name, office: !!f.office, n: f.n, units: f.units, orgs: f.orgs.length,
    via: (mine?.[3] ?? []).map((i) => f.keys[i]!).filter(Boolean),
    lots: f.lots.filter((l) => l[0] !== bbl).slice(0, 10).map(([b, a, u]) => [b, a, u]),
  };
}

export async function loadNetwork(id: string): Promise<NetworkView | { missing: "data" | "network" }> {
  const o = await ownersFiles();
  if (!o) return { missing: "data" };
  if (!isNetworkId(id)) return { missing: "network" };
  const f = await networkFile(o.networks, id);
  if (!f) return { missing: "network" };
  const h = o.m.headline as { networks?: number } | undefined;
  return { file: f, refreshed: o.m.refreshed_at, networks: h?.networks ?? null };
}

export async function loadPlace(kind: PlaceKind, id: string): Promise<PlaceView | { missing: true }> {
  const pl = await places();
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
  const b = await buildingsFiles();
  const [rent, events, lots, childRent] = await Promise.all([
    rentFor(kind, id, kind === "tract" ? parents.find((p) => p.kind === "nta") : undefined),
    eventsFor(kind, id),
    b?.places && kind !== "nta" ? json<PlaceLots>(`${b.places}${kind}/${id}.json`) : Promise.resolve(undefined),
    kind === "nta" ? childRents(children.map((c) => c.id)) : Promise.resolve({} as Record<string, { v: number | null; m: number | null; top: boolean }>),
  ]);
  const root0 = await root();
  return {
    kind, id, name, parents,
    children: children.map((c) => ({ ...c, rent: childRent[c.id] ?? null })),
    rent, events,
    lots: lots ? { lots: lots.lots, units: lots.units, top: lots.top.slice(0, 12) } : null,
    buildingsRefreshed: root0.datasets.buildings?.refreshed_at ?? null,
    ...placeLinks(pl, kind, id),
  };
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
