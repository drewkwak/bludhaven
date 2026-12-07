// Reads what a chain (lib/chain) needs: each step's area cube at one level, the ACS residents and
// homes and the land area of every area. Loaded with the chain panel only. A step published by tract
// is added up into neighborhoods; one published only by ZIP code puts the whole chain on ZIP codes.
import { domainOfId } from "@bludhaven/catalog";
import {
  acsValue,
  CubeFlag,
  NO_VALUE,
  type AcsSet,
  type Chain,
  type ChainGrain,
  type ChainStep,
  type CubeEntry,
  type DatasetManifest,
  type MeasureRef,
} from "@bludhaven/schema";
import type { AreaSet } from "./area";
import type { Boot } from "./boot";
import { pickGrain, ntaBoro, zipBoro, type ChainArea, type ChainCol } from "./chain";
import { loadCube, loadIds, loadManifest, type Places } from "./data";
import { defOf, loadPickable, type MeasureDef } from "./measures";
import { lastFullYear } from "./nightNoise";
import { isBusy } from "./per";
import { pubJson } from "./pub";
import { LEVEL_CUBES, reliable } from "./view";
import { loadAcs } from "./rates";
import { m as msg } from "../paraglide/messages.js";

/** Measures whose catalog name reads like a form field. */
const LABEL: Record<string, () => string> = {
  "liquor.food-and-beverage-business": msg.ch_bars,
  "noise311.": msg.ch_noise,
  "noise311.night": msg.ch_noise_night,
  "noise311.day": msg.ch_noise_day,
  "311x.": msg.ch_311_all,
  // Names in the page's language: the catalog's names are English only (QA-394).
  "hpd.": msg.ch_m_hpd,
  "hpdcomplaints.": msg.ch_m_hpdcomplaints,
  "rodents.": msg.ch_m_rodents,
  "rodents.failed-for-rat-activity": msg.ch_m_rats_failed,
  "evictions.": msg.ch_m_evictions,
  "nypd.": msg.ch_m_nypd,
  "nypd.felony": msg.ch_m_felony,
  "nypd.misdemeanor": msg.ch_m_misdemeanor,
  "shootings.": msg.ch_m_shootings,
  "arrests.": msg.ch_m_arrests,
  "collisions.": msg.ch_m_collisions,
  "collisions.injured": msg.ch_m_hurt,
  "collisions.killed": msg.ch_m_killed,
  "collisions.pedestrians_injured": msg.ch_m_peds,
  "collisions.cyclists_injured": msg.ch_m_cyclists,
  "bedbugs.infested_units": msg.ch_m_bedbugs,
  "trees.": msg.ch_m_trees,
  "ems.": msg.ch_m_ems,
  "fdny.structural-fires": msg.ch_m_fires,
  "dobviol.": msg.ch_m_dobviol,
  "litigations.": msg.ch_m_litigations,
  "311x.heat-hot-water": msg.ch_m_heat,
  "311x.illegal-parking": msg.ch_m_parking,
  "311x.blocked-driveway": msg.ch_m_driveway,
  "liquor.": msg.ch_m_liquor,
  "liquor.liquor-store": msg.ch_m_liquor_store,
  "dobcomplaints.": msg.ch_m_dobcomplaints,
  "dobcomplaints.elevator-defective-inoperative": msg.ch_m_elevator,
  "dobcomplaints.illegal-conversion": msg.ch_m_conversion,
  "dobcomplaints.after-hours-work-illegal": msg.ch_m_afterhours,
  "311x.street-condition": msg.ch_m_street,
  "311x.abandoned-vehicle": msg.ch_m_abandoned,
  "311x.plumbing": msg.ch_m_plumbing,
  "grades.": msg.ch_m_grades,
  "grades.c": msg.ch_m_grades_c,
  "crimetypes.": msg.ch_m_crimetypes,
  "crimetypes.felony-assault": msg.ch_m_fassault,
  "crimetypes.robbery": msg.ch_m_robbery,
  "crimetypes.burglary": msg.ch_m_burglary,
  "crimetypes.car-theft": msg.ch_m_cartheft,
  "crimetypes.murder": msg.ch_m_murder,
};

/** A chain measure's plain name in the page's language, where it has its own (else the catalog's). */
export function chainLabel(m: MeasureRef): string | undefined {
  if (m.dataset === "rent") return msg.ch_m_rent();
  if (m.dataset === "acs") return CENSUS[m.cat ?? ""]?.label();
  return LABEL[`${m.dataset}.${m.cat ?? ""}`]?.();
}

const GRAINS: readonly ChainGrain[] = ["tract", "nta", "zip"];
const key = (r: MeasureRef, g: ChainGrain) => `${r.dataset}.${g}.2020${r.cat ? `.${r.cat}` : ""}`;

/** How a measure is counted by default: housing per home, licenses as they are, the rest per resident. */
const BASE_BY_DOMAIN: Record<string, ChainCol["base"]> = { housing: "homes", buildings: "homes", business: "raw" };
const baseFor = (dataset: string): ChainCol["base"] => BASE_BY_DOMAIN[domainOfId(dataset)] ?? "res";

/** County FIPS of an area's borough, by level. */
const BORO: Record<ChainGrain, (id: string) => string | undefined> = {
  tract: (id) => id.slice(0, 5),
  nta: ntaBoro,
  zip: zipBoro,
};

export type ChainData =
  | {
      ok: true;
      grain: ChainGrain;
      areas: ChainArea[];
      /** Every area of the level citywide, for the city rate and median (QA: a borough's own median misled). */
      cityAreas: ChainArea[];
      steps: { step: ChainStep; col: ChainCol }[];
    }
  /** A step with no area counts, or two steps no one level holds. */
  | { ok: false; why: "missing" | "levels"; step?: number };

/** Adds a tract's count into its area's: an unknown count leaves the sum as it was. */
const addInto = (sum: number | null | undefined, x: number | null) => (x == null ? (sum ?? null) : (sum ?? 0) + x);

async function readCol(
  e: CubeEntry,
  at: ChainGrain,
  grain: ChainGrain,
  places: Places,
): Promise<{ year: number; values: Record<string, number | null> } | null> {
  const path = e.series.nominal ?? Object.values(e.series)[0];
  if (!path) return null;
  const [ids, c] = await Promise.all([loadIds(e.ids), loadCube(path)]);
  const years = c.years.map((y) => y.year);
  const year = lastFullYear(years, e.periods) ?? years[years.length - 1];
  const y = c.years.find((q) => q.year === year);
  if (year == null || !y) return null;
  const sc = e.scale ?? 1;
  const values: Record<string, number | null> = {};
  ids.forEach((id, i) => {
    const v = y.value[i] ?? NO_VALUE;
    const x = v === NO_VALUE || (y.flags[i] ?? 0) & CubeFlag.held ? null : v * sc;
    if (at === grain) values[id] = x;
    else {
      // Tract counts added up into their neighborhoods.
      const to = places.tract[id]?.[1];
      if (to) values[to] = addInto(values[to], x);
    }
  });
  return { year, values };
}

async function colFor(
  s: ChainStep,
  { m, have }: { m: DatasetManifest | undefined; have: Set<ChainGrain> },
  grain: ChainGrain,
  ctx: { places: Places; pick: MeasureDef[] },
): Promise<ChainCol | null> {
  const at: ChainGrain = have.has(grain) ? grain : "tract";
  const e = m?.cubes[key(s.measure, at)];
  // Only counts add up; a median by tract says nothing about the neighborhood's.
  if (!e || (at !== grain && e.unit !== "count")) return null;
  const r = await readCol(e, at, grain, ctx.places).catch(() => null);
  if (!r) return null;
  const own = LABEL[`${s.measure.dataset}.${s.measure.cat ?? ""}`];
  return {
    label: own ? own() : defOf(s.measure, ctx.pick).label,
    unit: e.unit === "count" ? "count" : "value",
    base: baseFor(s.measure.dataset),
    dataset: s.measure.dataset,
    ...r,
  };
}

const loadArea = (boot: Boot) =>
  loadManifest(boot.root, boot.datasets, "area")
    .then((am) => (am?.files?.area ? pubJson<AreaSet>(am.files.area) : null))
    .catch(() => null);

function areasOf(
  grain: ChainGrain,
  chain: Chain,
  places: Places,
  sets: { acs: AcsSet; area: AreaSet | null },
): ChainArea[] {
  const { acs, area } = sets;
  const km = area?.areas[grain];
  // A tract's name says only its number: the borough goes with it ("Census tract 249, Brooklyn").
  const tractName = (id: string) => {
    const t = places.tract[id];
    return t ? `${t[0]}, ${places.borough[id.slice(0, 5)]?.[0] ?? ""}`.replace(/, $/, "") : undefined;
  };
  const names: Record<ChainGrain, (id: string) => string | undefined> = {
    nta: (id) => places.nta[id]?.[0],
    tract: tractName,
    zip: (id) => id,
  };
  const sc = chain.scope;
  return Object.keys(acs[grain]).flatMap((id) => {
    const boro = BORO[grain](id);
    if (!boro || (sc.kind === "borough" && boro !== sc.id) || (sc.kind === "nta" && places.tract[id]?.[1] !== sc.id))
      return [];
    // Parks, cemeteries, airports, rail yards and islands are neighborhoods only on the map: a code's
    // fifth character past 0 marks one (Randall's Island, Central Park), and its few residents make
    // any rate a fluke (QA-395).
    if (grain === "nta" && id[4] !== "0") return [];
    const row = acs[grain][id];
    const pop = acsValue(acs, row, "population").e,
      homes = acsValue(acs, row, "housing_units").e;
    return [
      { id, name: names[grain](id) ?? id, boro, pop, homes, km2: km?.[id]?.[0] ?? null, busy: isBusy(acs, grain, id) },
    ];
  });
}

/** The areas, columns and level for a chain, or why it cannot run. */
/** Census values a chain can use, from the ACS set every area already carries (ADR 0041). */
const CENSUS: Record<string, { field: Parameters<typeof acsValue>[2]; label: () => string }> = {
  median_household_income: { field: "median_household_income", label: msg.ch_m_income },
};
const censusOf = (s: ChainStep) => (s.measure.dataset === "acs" ? CENSUS[s.measure.cat ?? ""] : undefined);

/** A census value by area, as it stands: a median adds up to nothing, so each level reads its own. */
function censusCol(s: ChainStep, acs: AcsSet, grain: ChainGrain): ChainCol | null {
  const c = censusOf(s);
  if (!c) return null;
  const values: Record<string, number | null> = {};
  for (const [id, row] of Object.entries(acs[grain])) values[id] = acsValue(acs, row, c.field).e;
  const city = acsValue(acs, acs.city.nyc, c.field).e;
  return { label: c.label(), unit: "value", base: "raw", dataset: "acs", year: censusYear(acs), values, city };
}

/** The last year of the ACS set's five ("2024 5-year" is 2024). */
const censusYear = (acs: AcsSet) => Number(/\d{4}/.exec(acs.vintage)?.[0] ?? 0);

/** Median gross rent by area: the latest ACS year at each level, survey estimates the Census calls unreliable left out. */
async function rentCol(rent: DatasetManifest, grain: ChainGrain): Promise<ChainCol | null> {
  const key = LEVEL_CUBES[grain];
  const e = key ? rent.cubes[key] : undefined;
  const year = [...(rent.years[grain] ?? [])].reverse().find((y) => e?.slices[y]?.nominal !== undefined);
  const path = year === undefined ? undefined : e?.slices[year]?.nominal;
  if (!e || year === undefined || path === undefined) return null;
  const [ids, c] = await Promise.all([loadIds(e.ids), loadCube(path)]);
  const y = c.years[0];
  if (!y) return null;
  const values: Record<string, number | null> = {};
  ids.forEach((id, i) => {
    const v = y.value[i] ?? NO_VALUE,
      moe = y.moe[i] ?? NO_VALUE;
    values[id] = v === NO_VALUE || !reliable(v, moe === NO_VALUE ? null : moe) ? null : v;
  });
  return { label: msg.ch_m_rent(), unit: "value", base: "raw", dataset: "rent", year, values };
}

const rentLevels = (rent: DatasetManifest | undefined) =>
  new Set(
    GRAINS.filter(
      (g) => rent !== undefined && LEVEL_CUBES[g] !== undefined && rent.cubes[LEVEL_CUBES[g] ?? ""] !== undefined,
    ),
  );

export async function loadChain(boot: Boot, chain: Chain, places: Places): Promise<ChainData> {
  const [pick, acs, area, ...ms] = await Promise.all([
    loadPickable(),
    loadAcs(boot),
    loadArea(boot),
    ...chain.steps.map((s) =>
      censusOf(s) || s.measure.dataset === "rent"
        ? Promise.resolve(undefined)
        : loadManifest(boot.root, boot.datasets, s.measure.dataset),
    ),
  ]);
  const rent = boot.datasets.rent;
  const levelsOf = (st: ChainStep, j: number): Set<ChainGrain> => {
    if (st.measure.dataset === "rent") return rentLevels(rent);
    if (censusOf(st)) return new Set(GRAINS.filter((g) => acs?.[g] !== undefined));
    return new Set(GRAINS.filter((g) => ms[j]?.cubes[key(st.measure, g)] !== undefined));
  };
  const have = chain.steps.map(levelsOf);
  const missing = have.findIndex((h) => !h.size);
  if (missing >= 0) return { ok: false, why: "missing", step: missing };
  // Inside a neighborhood the areas are its tracts.
  const grain = pickGrain(have, chain.scope.kind === "nta" ? "tract" : chain.grain);
  if (!grain || !acs) return { ok: false, why: "levels" };
  const colOf = (st: ChainStep, j: number): Promise<ChainCol | null> => {
    if (censusOf(st)) return Promise.resolve(censusCol(st, acs, grain));
    if (st.measure.dataset === "rent") return rent ? rentCol(rent, grain).catch(() => null) : Promise.resolve(null);
    return colFor(st, { m: ms[j], have: have[j] ?? new Set() }, grain, { places, pick });
  };
  const cols = await Promise.all(chain.steps.map(colOf));
  const steps = chain.steps.flatMap((step, j) => {
    const col = cols[j];
    return col ? [{ step, col }] : [];
  });
  if (steps.length < chain.steps.length) return { ok: false, why: "missing", step: cols.findIndex((c) => !c) };
  const areas = areasOf(grain, chain, places, { acs, area });
  const cityAreas = chain.scope.kind === "city" ? areas : areasOf(grain, { ...chain, scope: { kind: "city" } }, places, { acs, area });
  return { ok: true, grain, areas, cityAreas, steps };
}
