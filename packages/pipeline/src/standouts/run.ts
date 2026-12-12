// bun pipeline standouts (ADR 0018 & ADR 0020): every published count cube and category scanned for
// places standing apart from their borough, plus lot standouts against peer buildings.
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import { acsValue, decodeCube, decodeDataset, decodeRoot, LAYER_RE, NO_VALUE, STANDOUT_BAR, STANDOUT_MIN_HOMES, STANDOUTS_SCHEMA_VERSION, type AcsSet, type DatasetManifest, type Standout, type StandoutArea, type StandoutBlock, type StandoutLevel } from "@bludhaven/schema";
import { blockOf } from "@bludhaven/schema/building";
import { withDuck, type Duck } from "../duck";
import { BORO_NAME, COUNTY_NAME } from "../io/fields";
import { log } from "../log";
import { bandOf, eraOf, hasLotWarehouse, loadLots, measureOf, widenGroups, type LotData } from "../lots/peers";
import { openStore, PUB, publishSet, readPubJson } from "../publish/publish";
import { polarityOf, relevanceOf, scanLevel, withoutCapped, type CappedCell, type MeasureIn, type Place } from "./scan";

export { BORO_NAME };

const LEVELS: StandoutLevel[] = ["tract", "nta", "zip"];
const TOP = 15;
/** Fewer homes than this and a place is not compared (ADR 0018, 1). */
export const MIN_HOMES: Record<StandoutLevel, number> = { tract: 200, nta: 500, zip: 500 };
/** Stock tables and our own derived sets: counts of what exists, not of what happens. */
const SKIP = new Set(["rent", "geo", "around", "standouts", "findings", "pluto", "acs", "landlords", "binbbl", "energy"]);
const SKIP_MEASURES = new Set(["bedbugs.units", "rodents"]);
const BUSY_RATIO = 2;

/** A ZIP's borough by its USPS prefix; Queens takes the 110s and 111–116 it owns. */
export function boroughOfZip(z: string): string | undefined {
  const n = Number(z);
  if (n >= 10001 && n <= 10282) return "Manhattan";
  if (n >= 10301 && n <= 10314) return "Staten Island";
  if (n >= 10451 && n <= 10475) return "Bronx";
  if (n >= 11201 && n <= 11256) return "Brooklyn";
  if ((n >= 11004 && n <= 11109) || (n >= 11351 && n <= 11697)) return "Queens";
  return undefined;
}

/** Every lot's standouts from loaded lot data, as block files (only blocks with at least one). */
export function scanLots(data: LotData, nowYear: number): StandoutBlock[] {
  const lots = widenGroups(data.lots.filter((l) => l.homes >= STANDOUT_MIN_HOMES));
  const byBbl = new Map(lots.map((l) => [l.bbl, l]));
  const places: Place[] = lots.map((l) => ({ id: l.bbl, borough: l.group, homes: l.homes }));
  const measures: MeasureIn[] = [];
  for (const [key, byYear] of data.counts) {
    const year = data.latest.get(key);
    const cur = year == null ? undefined : byYear.get(year);
    if (year == null || !cur || year < nowYear - 3) continue;
    const me = data.measures.get(key) ?? measureOf(key);
    const prev = byYear.get(year - 1);
    measures.push({ m: key, dataset: me.lane, label: me.label, polarity: "worse", relevance: me.relevance, year, cur, ...(prev ? { prev } : {}) });
  }
  const out = scanLevel(places, measures, STANDOUT_MIN_HOMES);
  const blocks = new Map<string, StandoutBlock>();
  for (const [bbl, items] of out) {
    const l = byBbl.get(bbl)!;
    const homes = bandOf(l.homes)!;
    const fixed: Standout[] = items.map((s) => ({ ...s, borough: BORO_NAME[l.boro] ?? s.borough, peer: { homes, built: l.era ? eraOf(l.built) : [null, null] } }));
    const blk = blockOf(bbl);
    const b = blocks.get(blk) ?? blocks.set(blk, { level: "lot", id: blk, lots: {} }).get(blk)!;
    b.lots[bbl] = fixed;
  }
  return [...blocks.values()];
}

export async function lotStandouts(d: Duck, nowYear: number): Promise<{ blocks: StandoutBlock[]; lots: number; measures: number } | null> {
  const data = await loadLots(d);
  return { blocks: scanLots(data, nowYear), lots: data.lots.filter((l) => l.homes >= STANDOUT_MIN_HOMES).length, measures: data.counts.size };
}

export async function buildStandouts() {
  const store = openStore();
  const root = decodeRoot(await readPubJson(store, "manifest.json"));
  const geo = decodeDataset(await readPubJson(store, root.datasets.geo!.manifest));
  const places = (await readPubJson<{ tract: Record<string, [string, string, string]>; nta: Record<string, [string, string]>; zip: Record<string, unknown> }>(store, geo.files!.places!))!;
  const nowYear = new Date().getUTCFullYear();

  const homes: Record<StandoutLevel, Map<string, number>> = { tract: new Map(), nta: new Map(), zip: new Map() };
  const acsFile = root.datasets.acs ? decodeDataset(await readPubJson(store, root.datasets.acs.manifest)).files?.set : undefined;
  if (acsFile) {
    const acs = (await readPubJson<AcsSet>(store, acsFile))!;
    for (const l of LEVELS) for (const [id, r] of Object.entries(acs[l])) {
      const e = acsValue(acs, r, "housing_units").e;
      if (e == null) continue;
      const jobs = acs.jobs?.[l]?.[id], pop = acsValue(acs, r, "population").e;
      if (jobs != null && pop && jobs / pop >= BUSY_RATIO) continue;
      homes[l].set(id, e);
    }
  } else if (root.datasets.pluto) {
    const pm = decodeDataset(await readPubJson(store, root.datasets.pluto.manifest));
    for (const l of LEVELS) {
      const c = pm.cubes[`pluto.${l}.2020.units_res`];
      const series = c && (c.series.nominal ?? Object.values(c.series)[0]);
      if (!c || !series) continue;
      const ids = (await readPubJson<string[]>(store, c.ids))!;
      const cube = decodeCube((await store.get(PUB + series))!);
      const y = cube.years[cube.years.length - 1]!;
      ids.forEach((id, i) => { if (y.value[i] !== NO_VALUE) homes[l].set(id, y.value[i]! * (c.scale ?? 1)); });
    }
    log("standouts: no ACS set, so homes are PLUTO residential units");
  }
  const boroughOf: Record<StandoutLevel, (id: string) => string | undefined> = {
    tract: (id) => places.tract[id]?.[2] ?? COUNTY_NAME[id.slice(0, 5)],
    nta: (id) => places.nta[id]?.[1],
    zip: boroughOfZip,
  };

  const measures: Record<StandoutLevel, MeasureIn[]> = { tract: [], nta: [], zip: [] };
  const inputs: Record<string, string> = {};
  for (const [id, e] of Object.entries(root.datasets)) {
    if (!LAYER_RE.test(id) || SKIP.has(id)) continue;
    let m: DatasetManifest;
    try { m = decodeDataset(await readPubJson(store, e.manifest)); } catch { continue; }
    const cats = new Map(((m.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories ?? []).map((c) => [c.key, c.label]));
    const floods = (m.headline as { floods?: { cells?: CappedCell[] } } | undefined)?.floods?.cells;
    const name = (LAYER_INFO as Record<string, { name: string } | undefined>)[id]?.name ?? indexEntry(id)?.name ?? id;
    for (const [key, c] of Object.entries(m.cubes)) {
      const [, level, , cat, extra] = key.split(".");
      if (!LEVELS.includes(level as StandoutLevel) || extra !== undefined || c.unit !== "count") continue;
      if (cat && /^(other|unknown|n|y)$/.test(cat)) continue;
      const series = c.series.nominal ?? Object.values(c.series)[0];
      const bytes = series ? await store.get(PUB + series) : undefined;
      if (!bytes) continue;
      const cube = decodeCube(bytes);
      const full = cube.years.filter((y) => !(c.periods[y.year] ?? "").includes("to date"));
      const cur = full[full.length - 1];
      if (!cur) continue;
      const prev = full.find((y) => y.year === cur.year - 1);
      const ids = (await readPubJson<string[]>(store, c.ids))!;
      const read = (y: typeof cur) => withoutCapped(new Map(ids.flatMap((a, i) => (y.value[i] === NO_VALUE ? [] : [[a, y.value[i]! * (c.scale ?? 1)] as const]))), floods, level as StandoutLevel, y.year);
      const catLabel = cat ? (cats.get(cat) ?? cat.replace(/[-_]/g, " ")).toLowerCase() : undefined;
      const label = catLabel ? `${name}: ${catLabel}` : name;
      const mk = cat ? `${id}.${cat}` : id;
      if (SKIP_MEASURES.has(mk)) continue;
      measures[level as StandoutLevel].push({ m: mk, dataset: id, label, polarity: polarityOf(mk, label, catLabel), relevance: relevanceOf(id, cur.year, nowYear, full.length), year: cur.year, cur: read(cur), ...(prev ? { prev: read(prev) } : {}) });
      inputs[id] = e.version;
    }
  }

  const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const dir = `profiles/standouts/${version}`;
  const counts: Record<string, number> = {};
  let top: { level: StandoutLevel; id: string; s: Standout }[] = [];
  for (const level of LEVELS) {
    const ps: Place[] = [...homes[level]].flatMap(([id, h]) => { const b = boroughOf[level](id); return b ? [{ id, borough: b, homes: h }] : []; });
    const out = scanLevel(ps, measures[level], MIN_HOMES[level]);
    for (const [id, items] of out) {
      const f: StandoutArea = { level, id, items, breaks: [] };
      await store.put(`${PUB}${dir}/${level}/${id}.json`, JSON.stringify(f), "application/json");
    }
    counts[level] = [...out.values()].reduce((a, x) => a + x.length, 0);
    if (level === "nta") {
      const seen = new Set<string>();
      top = [...out].flatMap(([id, xs]) => xs.map((x) => ({ level, id, s: x }))).sort((a, b) => b.s.score - a.s.score || Math.abs(b.s.z) - Math.abs(a.s.z))
        .filter((x) => x.s.score >= STANDOUT_BAR && !seen.has(x.s.m.split(".")[0]!) && !!seen.add(x.s.m.split(".")[0]!)).slice(0, TOP);
    }
    log(`standouts: ${level}: ${measures[level].length} measures × ${ps.length} places → ${counts[level]} standouts in ${out.size} places`);
  }
  if (hasLotWarehouse()) {
    await withDuck(async (d) => {
      const r = await lotStandouts(d, nowYear);
      if (r) {
        for (const b of r.blocks) await store.put(`${PUB}${dir}/lot/${b.id}.json`, JSON.stringify(b), "application/json");
        counts.lot = r.blocks.reduce((a, b) => a + Object.values(b.lots).reduce((x, s) => x + s.length, 0), 0);
        log(`standouts: lot: ${r.measures} measures × ${r.lots.toLocaleString()} lots → ${counts.lot} standouts on ${r.blocks.reduce((a, b) => a + Object.keys(b.lots).length, 0)} lots in ${r.blocks.length} blocks`);
      }
    });
  } else log("standouts: no lot warehouse (run buildings:build), so no lot standouts");
  await publishSet(store, {
    dataset: "standouts",
    inputs,
    profiles: dir + "/",
    headline: { schema_version: STANDOUTS_SCHEMA_VERSION, levels: LEVELS, lots: counts.lot != null, counts, top },
    changes: { kind: "publish", summary: `Standouts: ${Object.values(counts).reduce((a, b) => a + b, 0)} across ${LEVELS.join(", ")}` },
  });
}
