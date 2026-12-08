// Server-only: everything a compare view needs, read from published files (C4) through the dossier's
// cached readers. A lot brings its building file (monthly lanes, owner, network) and its tract; an
// area brings its own counts. Each measure resolves at the finest grain it is published at, and the
// cubes are read once per request however many entities share them.
import { dropGone, nameEntities } from "./names";
import { m as msg } from "../../paraglide/messages.js";
import { NO_VALUE } from "@bludhaven/schema";
import { acsValue, type AcsSet } from "@bludhaven/schema/sets";
import { AREA_REACH, schoolDistrict } from "@bludhaven/schema/areas";
import {
  blockOf,
  BUILDING_LANES,
  laneSum,
  type PlaceLots,
} from "@bludhaven/schema/building";
import {
  BOROUGH,
  buildingsFiles,
  areaRows,
  cube,
  ids,
  immutable,
  json,
  loadBuilding,
  manifest,
  places,
  rentFor,
} from "../dossier/data.server";
import { buildingTitle, lotName } from "../dossier/meta";
import { buildingClass, monthShort, prettyOwner } from "../dossier/format";
import { median, percentileOf } from "../dossier/stand";
import type { BuildingView, RentSeries } from "../dossier/types";
import {
  entityStr,
  resolveGrain,
  type AreaGrain as Grain,
  type EntityRef,
} from "./grammar";
import type { Preset, PresetMeasure as MeasureDef } from "@bludhaven/catalog";
import { compareMap, type CompareMap } from "./map.server";
import { perThousand, type Cell, type Denom } from "./resolve";
import { districtRent, type PumsRentSet } from "../place/pumsRent";
import { districtOf, isNegative, metersApart, nearestSchools, pickWorth, worthSkip, type District, type SchoolRow, type WorthPick, type WorthScope } from "./extras";
import { isStandoutArea, isStandoutBlock, STANDOUT_MIN_HOMES, type StandoutLevel } from "@bludhaven/schema";
import { lotStandoutFacts, lotStandoutSentence, standoutFacts, standoutSentence } from "../../lib/standouts";
import { laneHref } from "../dossier/links";
import { BUSY_RATIO, jobsPerResident, MIN_DENOMINATOR } from "../../lib/per";

export interface CompareEntity {
  ref: EntityRef;
  key: string;
  title: string;
  /** The lot's own address, or the tract shown, when `title` is the address the person asked for (names.ts). */
  listed?: string;
  /** The address typed for a landmark known by its name, said before its tax lot's address. */
  asked?: string;
  /** Neighborhood, borough and ZIP. */
  where: string;
  href: string;
  missing?: string;
  /** Not in the city's files at all (a lot not in PLUTO, a tract or neighborhood code that doesn't exist): left out of the comparison and named in its place. */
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
  /** Where the lot sits (lotfacts): zoned schools, nearest subway entrance and parks. */
  near: LotNear | null;
  rent: {
    v: number;
    m: number | null;
    period: string;
    top: boolean;
    level: string;
    typical: number | null;
    pctile: number | null;
  } | null;
  /** [lon, lat] when known: the registry link and the map use it. */
  at: [number, number] | null;
  /**
   * Rent without the cap: the community district's median gross rent from ACS microdata (pumsrent),
   * for renters who moved in within two years when the sample allows, else all renters.
   */
  district?: District | null;
  /** Worth knowing about the place's tract (ADR 0018), measures the preset already shows left out. */
  worth?: {
    level: "tract" | "nta"; id: string; name: string;
    /** Strongest first; `bad` when it counts against the home; `scope` says whose record it is. */
    items: { m: string; text: string; facts: string; href: string; bad: boolean; scope: WorthScope }[];
    also: string | null;
  } | null;
}

/** A zoned school with DOE's School Quality Report headline measures: [value, similar schools' average]. */
export interface SchoolInfo {
  dbn: string;
  name: string;
  year: string | null;
  /** Straight-line meters from the lot, when both points are known. */
  dist?: number | null;
  m: Partial<
    Record<
      "ela" | "math" | "grad_4yr" | "college_18mo",
      [number, number | null]
    >
  >;
}

export interface LotNear {
  /** Zoned schools by level: DBNs (one or several) and DOE's remark; null outside any zone. */
  schools: {
    level: "es" | "ms" | "hs";
    dbns: string[];
    remark: string | null;
    info: SchoolInfo[];
    /** The nearest schools of this level the lot isn't zoned for, within 2 km, nearest first. */
    nearby?: SchoolInfo[];
  }[];
  station: { name: string; routes: string; m: number; id?: string } | null;
  park: { name: string; acres: number | null; m: number } | null;
  largePark: { name: string; acres: number | null; m: number } | null;
  /** FEMA zone at the lot's point (VE, AE, …, "0.2%"; null outside), and DEP's stormwater category per scenario (0 = dry), null when none floods it. */
  /** sandy: true when the lot's point was inside Sandy's surge, "part" when only some of its buildings were (lotfacts 2). */
  flood: { fema: string | null; storm: (number | null)[] | null; sandy?: boolean | "part" | null } | null;
  asOf: string | null;
}

export interface CompareRow {
  def: MeasureDef;
  cells: (Cell | null)[];
}
export interface CompareView {
  preset: { id: string; title: string; notYet: string[] };
  entities: CompareEntity[];
  /** Asked-for places the city's files don't have, in the order asked. */
  notFound: { ref: EntityRef; title: string; why: string }[];
  groups: { title: string; rows: CompareRow[] }[];
  /** "12 months to Oct 2026": the window every lot lane uses. */
  lotWindow: string | null;
  /** The window's last month: "Oct 2026". */
  lotTo?: string | null;
  buildings: boolean;
  /** Month names across the lot window, oldest first ("Dec", "Jan", …). */
  lotMonths: string[];
  /** The places on the tract map, drawn on the server; null without points or tiles. */
  map: CompareMap | null;
}

interface AreaCube {
  year: number;
  period: string;
  ids: string[];
  at: Map<string, number>;
  values: number[];
  sorted: number[];
  median: number | null;
}

/** One dataset's cube at a grain, reduced to its latest full year. */
async function areaCube(
  ds: string,
  cat: string | undefined,
  grain: "tract" | "nta" | "zip",
): Promise<AreaCube | null> {
  const m = await manifest(ds).catch(() => undefined);
  const entry = m?.cubes[`${ds}.${grain}.2020${cat ? `.${cat}` : ""}`];
  const path = entry
    ? (entry.series.nominal ?? Object.values(entry.series)[0])
    : undefined;
  if (!m || !entry || !path) return null;
  const [list, c] = await Promise.all([
    ids(entry.ids),
    cube(path),
  ]);
  const full = c.years.filter(
    (y) => !(entry.periods[y.year] ?? "").includes("to date"),
  );
  const y = (full.length ? full : c.years)[
    (full.length ? full : c.years).length - 1
  ];
  if (!y) return null;
  const k = entry.scale ?? 1;
  const values = Array.from(y.value, (v) => (v === NO_VALUE ? 0 : v * k));
  const sorted = [...values].sort((a, b) => a - b);
  return {
    year: y.year,
    period: entry.periods[y.year] ?? String(y.year),
    ids: list,
    at: new Map(list.map((id, i) => [id, i])),
    values,
    sorted,
    median: median(values),
  };
}

const GRAINS_OF = async (
  def: MeasureDef,
  buildings: boolean,
): Promise<Grain[]> => {
  const g: Grain[] = [];
  if (def.lane && buildings) g.push("lot");
  if (def.dataset) {
    const m = await manifest(def.dataset).catch(() => undefined);
    for (const level of ["tract", "nta", "zip"] as const)
      if (
        m?.cubes[`${def.dataset}.${level}.2020${def.cat ? `.${def.cat}` : ""}`]
      )
        g.push(level);
  }
  return g;
};

const mapHref = (
  ds: string,
  cat: string | undefined,
  grain: string,
  id: string,
) =>
  `/?layers=${encodeURIComponent(ds)},boro&level=${grain}&sel=${grain}:${id}${cat ? `&cat=${encodeURIComponent(cat)}` : ""}`;

/** Population and housing units by area (ACS 5-year): the denominators for area rates. */
async function acs(): Promise<AcsSet | undefined> {
  const m = await manifest("acs").catch(() => undefined);
  const p = m?.files?.set;
  return p
    ? immutable(p, () => json<AcsSet>(p)).catch(() => undefined)
    : undefined;
}
/**
 * Homes and residents in an area. ACS first; without it, homes fall back to the residential units on
 * the area's tax lots (PLUTO, from the building files), and residents are unknown.
 */
async function areaDenoms(
  grain: "tract" | "nta" | "zip",
  id: string,
): Promise<Record<Denom, number | null> & { busy: number | null }> {
  const set = await acs();
  const row = set?.[grain][id];
  const homes = set ? acsValue(set, row, "housing_units").e : null;
  const residents = set ? acsValue(set, row, "population").e : null;
  if (homes != null) return { homes, residents, busy: set ? jobsPerResident(set, grain, id) : null };
  const bf = grain === "nta" ? undefined : await buildingsFiles();
  const p = bf?.places ? `${bf.places}${grain}/${id}.json` : undefined;
  const lots = p
    ? await immutable(p, () => json<PlaceLots>(p)).catch(() => undefined)
    : undefined;
  return { homes: lots?.units ?? null, residents, busy: set ? jobsPerResident(set, grain, id) : null };
}

type SchoolsSet = { schools: Record<string, SchoolRow> };
async function schoolsSet(): Promise<SchoolsSet | undefined> {
  const m = await manifest("schools").catch(() => undefined);
  const p = m?.files?.set;
  return p ? immutable(p, () => json<SchoolsSet>(p)) : undefined;
}
/**
 * The schools a lot's report names: those within reach of `at` from its area file, plus any zoned
 * school outside it from its district's file. The whole set when the set has no such files.
 */
async function schoolsFor(at: [number, number] | null, zoned: readonly string[]): Promise<SchoolsSet | undefined> {
  const files = at ? (await manifest("schools").catch(() => undefined))?.files : undefined;
  const rows = at ? await areaRows<[string, SchoolRow]>(files?.areas, at[0], at[1], AREA_REACH.schools) : null;
  if (!rows) return schoolsSet();
  const schools = Object.fromEntries(rows);
  const away = [...new Set(zoned.filter((d) => !schools[d]).map(schoolDistrict))];
  if (!away.length) return { schools };
  const dir = files?.districts;
  if (!dir) return schoolsSet();
  // A district with no file has no reported schools: the zoned DBN has no report.
  const more = await Promise.all(away.map((d) => immutable(`${dir}${d}.json`, () => json<SchoolsSet>(`${dir}${d}.json`))));
  for (const f of more) Object.assign(schools, f?.schools);
  return { schools };
}

type LotFactsIndex = {
  fields: string[];
  as_of: Record<string, string>;
  zones: Record<string, Record<string, [string | null, string | null]>>;
  stations: Record<string, [string, string, number, number]>;
  parks: Record<string, [string, number | null, string, number, number]>;
  /** Scenario keys, in the order of each lot's storm values. */
  storm_scenarios?: [string, string][];
  /** Scenarios this build couldn't read: unknown, not "no flooding". */
  storm_missing?: string[];
};
type LotFactsRow = (string | number | number[] | null)[];

/** A lot's storm values with the scenarios this build couldn't read set to null (unknown). */
function stormOfLot(v: unknown, idx: LotFactsIndex): (number | null)[] | null {
  const missing = new Set(idx.storm_missing ?? []);
  const keys = idx.storm_scenarios?.map((x) => x[0]) ?? [];
  const known = Array.isArray(v) ? (v as number[]) : null;
  if (!missing.size || !keys.length) return known;
  return keys.map((k, i) => (missing.has(k) ? null : (known?.[i] ?? 0)));
}

/** The lotfacts index and the lot's block file (both kept), or null when the set isn't published. */
export async function lotFactsFiles(bbl: string) {
  const m = await manifest("lotfacts").catch(() => undefined);
  const idxP = m?.files?.index,
    lotsP = m?.files?.lots;
  if (!idxP || !lotsP) return null;
  const blockP = `${lotsP}${blockOf(bbl)}.json`;
  return Promise.all([
    immutable(idxP, () => json<LotFactsIndex>(idxP)),
    immutable(blockP, () =>
      json<{ v: number; lots: Record<string, LotFactsRow> }>(blockP),
    ).catch(() => undefined),
  ]);
}

/** Starts the reads schoolsFor makes first for a point (the schools area file), so they wait on nothing else. */
export function warmSchools(at: [number, number]): void {
  void manifest("schools")
    .then((m) => areaRows(m?.files?.areas, at[0], at[1], AREA_REACH.schools))
    .catch(() => undefined);
}

export async function lotNear(bbl: string, at: [number, number] | null = null): Promise<LotNear | null> {
  const files = await lotFactsFiles(bbl);
  if (!files) return null;
  const [idx, block] = files;
  const row = block?.lots[bbl];
  if (!idx || !row) return null;
  const f = (k: string) => row[idx.fields.indexOf(k)] ?? null;
  const park = (id: unknown, d: unknown) => {
    const p =
      typeof id === "string" || typeof id === "number"
        ? idx.parks[String(id)]
        : undefined;
    return p && typeof d === "number"
      ? { name: p[0], acres: p[1], m: d }
      : null;
  };
  const st = f("station"),
    stm = f("station_m");
  const s = st != null ? idx.stations[String(st)] : undefined;
  const schools = (["es", "ms", "hs"] as const).map((level) => {
    const z = f(level);
    const hit = z != null ? idx.zones[level]?.[String(z)] : undefined;
    return {
      level,
      dbns: hit?.[0]
        ? hit[0]
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)
        : [],
      remark: hit?.[1] ?? null,
      info: [] as SchoolInfo[],
    };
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
    if (at && sch) (z as LotNear["schools"][number]).nearby = info(nearestSchools(sch.schools, at, z.level, new Set(z.dbns)).map((x) => x.dbn));
  }
  const dates = Object.values(idx.as_of).filter(Boolean).sort();
  return {
    schools,
    station:
      s && typeof stm === "number"
        ? { name: s[0], routes: s[1], m: stm, id: String(st) }
        : null,
    park: park(f("park"), f("park_m")),
    largePark: park(f("large_park"), f("large_park_m")),
    flood: idx.fields.includes("fema")
      ? {
          fema: typeof f("fema") === "string" ? (f("fema") as string) : null,
          storm: stormOfLot(f("storm"), idx),
          // Inside the 2012 surge (NYC's Sandy inundation zone); null on builds without the column.
          sandy: idx.fields.includes("sandy") ? (f("sandy") === 2 ? "part" : f("sandy") === 1) : null,
        }
      : null,
    asOf: dates[dates.length - 1] ?? null,
  };
}

function latestRent(r: RentSeries | null): CompareEntity["rent"] {
  const pts = r?.points.filter((p) => p.v != null) ?? [];
  const last = pts[pts.length - 1];
  if (!r || !last) return null;
  const typical =
    r.compare?.find((c) => c.key === "typical")?.values[
      r.points.indexOf(last)
    ] ?? null;
  return {
    v: last.v!,
    m: last.m,
    period: last.period,
    top: last.top,
    level: r.level,
    typical,
    pctile: r.stand?.amount?.pct ?? null,
  };
}

async function entityOf(
  ref: EntityRef,
): Promise<{ e: CompareEntity; b?: BuildingView }> {
  const pl = await places();
  const key = entityStr(ref);
  const blank = {
    ref,
    key,
    tract: null,
    nta: null,
    zip: null,
    near: null,
    rent: null,
    at: null,
  } as const;
  if (ref.kind === "lot") {
    const b = await loadBuilding(ref.id);
    if ("missing" in b) {
      return {
        e: {
          ...blank,
          title: msg.side_cmp_lot_title({ id: ref.id }),
          where: BOROUGH[ref.id[0]!] ?? "",
          href: `/b/${ref.id}`,
          gone: b.missing !== "data",
          missing:
            b.missing === "data" ? msg.side_cmp_missing_data() : msg.side_cmp_missing_lot(),
        },
      };
    }
    const { lot, place } = b;
    // An official landmark goes by its name, the same as its building page (QA-206): "Empire State
    // Building", with the tax lot's "338 5th Avenue" beside it.
    const named = lotName(b.status);
    return {
      b,
      e: {
        ref,
        key,
        title: named ?? buildingTitle(b),
        ...(named ? { listed: buildingTitle(b) } : {}),
        where: [place.ntaName, `${place.borough}${lot.z ? ` ${lot.z}` : ""}`]
          .filter(Boolean)
          .join(", "),
        href: `/b/${ref.id}`,
        lot: {
          homes: lot.u,
          year: lot.y,
          floors: lot.f,
          kind: buildingClass(lot.c),
          cls: lot.c,
          owner: lot.o ? prettyOwner(lot.o) : null,
          ownerHidden: lot.oh === "small",
          network: b.network
            ? {
                id: b.network.id,
                name: b.network.name,
                lots: b.network.n,
                homes: b.network.units,
              }
            : null,
        },
        tract: place.tract
          ? { id: place.tract, name: place.tractName ?? place.tract }
          : null,
        nta: place.nta
          ? { id: place.nta, name: place.ntaName ?? place.nta }
          : null,
        zip: lot.z,
        near: await lotNear(ref.id, lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : null).catch(() => null),
        rent: latestRent(b.rent),
        at: lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : null,
      },
    };
  }
  if (ref.kind === "tract") {
    const t = pl?.tract[ref.id];
    if (!t)
      return {
        e: {
          ...blank,
          title: msg.side_cmp_tract_title({ id: ref.id }),
          where: "",
          href: `/t/${ref.id}`,
          missing: msg.side_cmp_missing_tract(),
          gone: !!pl,
        },
      };
    const nta = { id: t[1], name: pl?.nta[t[1]]?.[0] ?? t[1] };
    return {
      e: {
        ...blank,
        title: t[0],
        where: `${nta.name}, ${t[2]}`,
        href: `/t/${ref.id}`,
        tract: { id: ref.id, name: t[0] },
        nta,
        rent: latestRent(await rentFor("tract", ref.id, nta).catch(() => null)),
        at: [t[3], t[4]],
      },
    };
  }
  if (ref.kind === "nta") {
    const n = pl?.nta[ref.id];
    if (!n)
      return {
        e: {
          ...blank,
          title: ref.id,
          where: "",
          href: `/n/${ref.id}`,
          missing: msg.side_cmp_missing_nta(),
          gone: !!pl,
        },
      };
    return {
      e: {
        ...blank,
        title: n[0],
        where: n[1],
        href: `/n/${ref.id}`,
        nta: { id: ref.id, name: n[0] },
        rent: latestRent(await rentFor("nta", ref.id).catch(() => null)),
      },
    };
  }
  return {
    e: {
      ...blank,
      title: msg.side_cmp_zip_title({ id: ref.id }),
      where: "",
      href: `/z/${ref.id}`,
      zip: ref.id,
      rent: latestRent(await rentFor("zip", ref.id).catch(() => null)),
    },
  };
}

/** The area a measure falls back to for an entity at a grain, with its name. */
function areaFor(
  e: CompareEntity,
  grain: Grain,
): { kind: Grain; id: string; name: string } | null {
  if (grain === "lot")
    return e.ref.kind === "lot"
      ? { kind: "lot", id: e.ref.id, name: e.title }
      : null;
  if (grain === "tract")
    return e.tract
      ? {
          kind: "tract",
          id: e.tract.id,
          name: e.tract.name.replace("Census tract", "Tract"),
        }
      : null;
  if (grain === "nta")
    return e.nta ? { kind: "nta", id: e.nta.id, name: e.nta.name } : null;
  return e.zip ? { kind: "zip", id: e.zip, name: `ZIP ${e.zip}` } : null;
}

export async function loadCompare(
  refs: EntityRef[],
  preset: Preset,
  /** The addresses asked for, one per ref (?n=): each home is named by its own (names.ts). */
  names?: string[],
  /** Draw the flood map shapes on the map (a page led by its flood maps). */
  opts: { flood?: boolean } = {},
): Promise<CompareView> {
  const all = await Promise.all(refs.map(entityOf));
  // Homes the city's files don't have are named once and left out, so nothing is compared against an empty dossier.
  const { kept: loaded, notFound, refs: keptRefs, names: keptNames } = dropGone(all, refs, names);
  const entities = keptNames ? nameEntities(loaded.map((x) => x.e), keptRefs, keptNames) : loaded.map((x) => x.e);
  const bf = await buildingsFiles();
  const buildings = !!bf;
  const lanesMeta =
    (
      bf?.m.headline as
        { lanes?: { key: string; last: number | null }[] } | undefined
    )?.lanes ?? [];
  const end = Math.max(0, ...lanesMeta.map((l) => l.last ?? 0));
  const lotWindow = end ? msg.side_cmp_window({ month: monthShort(end) }) : null;
  const known = new Set(BUILDING_LANES.map((l) => l.key as string));

  const cubes = new Map<string, Promise<AreaCube | null>>();
  const getCube = (
    ds: string,
    cat: string | undefined,
    g: "tract" | "nta" | "zip",
  ) => {
    const k = `${ds}|${cat ?? ""}|${g}`;
    if (!cubes.has(k))
      cubes.set(
        k,
        areaCube(ds, cat, g).catch(() => null),
      );
    return cubes.get(k)!;
  };

  const cellFor = async (
    def: MeasureDef,
    e: CompareEntity,
    b: BuildingView | undefined,
    published: Grain[],
  ): Promise<Cell | null> => {
    if (e.missing && e.ref.kind !== "lot") return null;
    const self = e.ref.kind as Grain;
    const usable = published.filter(
      (g) =>
        g !== "lot" ||
        (b &&
          def.lane &&
          known.has(def.lane.split(":")[0]!) &&
          // A lane by type ("hpdcomp:HEAT/HOT WATER") only where the files split by type; else the tract's.
          (!def.lane.includes(":") || Object.keys(b.lot.e).some((k) => k.startsWith(`${def.lane!.split(":")[0]}:`)))),
    );
    const r0 = resolveGrain(self, usable);
    if (!r0) return null;
    const r = { grain: r0.grain as Grain, via: r0.via };
    const area = areaFor(e, r.grain);
    if (!area) return null;
    const denom: Denom | null =
      def.denominator === "homes" || def.denominator === "residents"
        ? def.denominator
        : null;
    // A lot with no homes has no home to measure: the tract's heat complaints or bedbugs would read as
    // the building's (QA-201, the Empire State Building's "Heat and hot water problems 22").
    if (self === "lot" && r.grain !== "lot" && denom === "homes" && b && !(b.lot.u ?? 0)) return null;
    if (r.grain === "lot") {
      const v = laneSum(b!.lot.e[def.lane!], end - 11, end);
      // A building's residents aren't published; its homes are, so a lot rate is always per home.
      const base = denom ? b!.lot.u : null;
      return {
        v,
        per: perThousand(v, base),
        base,
        denom: denom ? "homes" : null,
        grain: "lot",
        via: false,
        area,
        window: lotWindow ?? "",
        typical: null,
        pctile: null,
        href: laneHref(e.ref.id, def.lane),
        months: Array.from({ length: 12 }, (_, k) => laneSum(b!.lot.e[def.lane!], end - 11 + k, end - 11 + k)),
      };
    }
    const c = await getCube(def.dataset!, def.cat, r.grain);
    if (!c) return null;
    const i = c.at.get(area.id);
    const v = i == null ? 0 : c.values[i]!;
    // Per residents when the population is known, else per homes, else a bare count.
    const dn = denom ? await areaDenoms(r.grain, area.id) : null;
    const use: Denom | null = !dn
      ? null
      : dn[denom!] != null
        ? denom
        : dn.homes != null
          ? "homes"
          : null;
    // Too few residents or homes for a rate to mean anything (a tract of offices: "159 felonies per
    // 1,000 residents", QA-201): the bare count instead, as the area pages do.
    // In a business district a rate per resident counts the commuters (ADR 0032): the bare count, said why.
    const busy = use === "residents" && (dn!.busy ?? 0) >= BUSY_RATIO ? dn!.busy : null;
    const base = use && !busy && (dn![use] ?? 0) >= MIN_DENOMINATOR[use] ? dn![use] : null;
    return {
      v,
      per: perThousand(v, base),
      base,
      denom: base != null ? use : null,
      grain: r.grain,
      via: r.via,
      area,
      window: c.period,
      typical: c.median,
      pctile: i == null ? null : percentileOf(c.sorted, v),
      href: mapHref(def.dataset!, def.cat, r.grain, area.id),
      ...(busy ? { busy } : {}),
    };
  };

  const groups = await Promise.all(
    preset.groups.map(async (g) => ({
      title: g.title,
      rows: (
        await Promise.all(
          g.measures.map(async (def) => {
            const published = await GRAINS_OF(def, buildings);
            const cells = await Promise.all(
              entities.map((e, i) => cellFor(def, e, loaded[i]!.b, published)),
            );
            return { def, cells };
          }),
        )
      ).filter((r) => r.cells.some((c) => c != null)),
    })),
  );

  await Promise.all([districts(entities), worthOf(entities, preset)]);
  const places = entities.map((e) => ({ at: e.at, tract: e.tract?.id ?? (e.ref.kind === "tract" ? e.ref.id : null) }));
  // Led by its flood maps, one home's map is taller: it fills the pane the verdict would share.
  const map = await (opts.flood ? compareMap(places, 760, 620, { flood: true }) : compareMap(places)).catch(() => null);
  return {
    preset: { id: preset.id, title: preset.title, notYet: preset.notYet ?? [] },
    entities,
    notFound,
    groups: groups.filter((g) => g.rows.length),
    lotWindow,
    lotTo: end ? monthShort(end) : null,
    lotMonths: end ? Array.from({ length: 12 }, (_, k) => monthShort(end - 11 + k).split(" ")[0]!) : [],
    buildings,
    map,
  };
}

/** Each tract, lot or neighborhood's community district rent, uncapped (pumsrent). */
async function districts(entities: CompareEntity[]) {
  const m = await manifest("pumsrent").catch(() => undefined);
  const p = m?.files?.set;
  const set = p ? await immutable(p, () => json<PumsRentSet>(p)).catch(() => undefined) : undefined;
  if (!set) return;
  for (const e of entities) {
    e.district = districtOf(e.tract ? districtRent(set, "tract", e.tract.id) : e.nta ? districtRent(set, "nta", e.nta.id) : null);
  }
}

/** Worth knowing for each place's tract (a neighborhood's own file for a neighborhood), read on the server. */
async function worthOf(entities: CompareEntity[], preset: Preset) {
  const m = await manifest("standouts").catch(() => undefined);
  if (!m?.profiles) return;
  const lots = !!(m.headline as { lots?: boolean } | undefined)?.lots;
  const skip = worthSkip(preset);
  const read = (path: string) => immutable(path, () => json<unknown>(path)).catch(() => undefined);
  await Promise.all(
    entities.map(async (e) => {
      const at: { level: StandoutLevel & ("tract" | "nta"); id: string; name: string } | null = e.tract
        ? { level: "tract", id: e.tract.id, name: e.tract.name.replace("Census tract", "Tract") }
        : e.nta
          ? { level: "nta", id: e.nta.id, name: e.nta.name }
          : null;
      const lot = e.ref.kind === "lot" && lots && (e.lot?.homes ?? 0) >= STANDOUT_MIN_HOMES ? e.ref.id : null;
      const [area, block] = await Promise.all([
        at ? read(`${m.profiles}${at.level}/${at.id}.json`) : undefined,
        lot ? read(`${m.profiles}lot/${blockOf(lot)}.json`) : undefined,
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
    }),
  );
}

/** BIN -> BBL from the binbbl index, so an address picked in search becomes a lot. */
export async function bblOfBin(bin: string): Promise<string | null> {
  if (!/^[1-5]\d{6}$/.test(bin)) return null;
  const m = await manifest("binbbl");
  if (!m?.profiles) return null;
  const p = `${m.profiles}${bin.slice(0, 4)}.json`;
  const shard = await immutable(p, () => json<Record<string, string>>(p)).catch(
    () => undefined,
  );
  return shard?.[bin.slice(4)] ?? null;
}
