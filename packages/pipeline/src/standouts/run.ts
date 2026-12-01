// bun pipeline standouts (ADR 0018): every published count cube and category, at each level it is
// published at, scanned for places that stand apart from their borough; one small file per place,
// published as the "standouts" dataset. Reads only published files, so it runs after the cubes.
import { acsValue, decodeCube, decodeDataset, decodeRoot, LAYER_RE, NO_VALUE, STANDOUT_BAR, STANDOUTS_SCHEMA_VERSION, type AcsSet, type Standout, type DatasetManifest, type StandoutArea, type StandoutLevel } from "@bludhaven/schema";
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import { readFindings } from "../discover/run";
import { Duck } from "../duck";
import { hasLotWarehouse } from "../lots/peers";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { polarityOf, relevanceOf } from "./relevance";
import { lotStandouts } from "./lots";
import { withoutCapped, type CappedCell } from "./capped";
import { scanLevel, type MeasureIn, type Place } from "./scan";

const LEVELS: StandoutLevel[] = ["tract", "nta", "zip"];
const TOP = 15;
/** Fewer homes than this and a place is not compared (ADR 0018, 1). */
// A tract needs as many homes as the app's own floor for a rate per home (lib/per MIN_DENOMINATOR):
// a 56-home office tract read "2,036 felonies per 1,000 homes" (place audit, cause O).
export const MIN_HOMES: Record<StandoutLevel, number> = { tract: 200, nta: 500, zip: 500 };
/** Stock tables and our own derived sets: counts of what exists, not of what happens. */
// Energy benchmarking counts buildings by property type, which says nothing about living there
// ("the second highest rate of non-refrigerated warehouse", place audit cause O).
const SKIP = new Set(["rent", "geo", "around", "standouts", "findings", "pluto", "acs", "landlords", "binbbl", "energy"]);
/**
 * Measures that size the records rather than count events: bedbug filings' `units` is the homes in
 * the filing buildings, not infested homes, and read as "the third highest rate of units". All rodent
 * inspections count the Health Department's visits, which are most where its rat program works, not
 * rats: the standout is its "failed for rat activity" category instead.
 */
const SKIP_MEASURES = new Set(["bedbugs.units", "rodents"]);
/** Jobs for every resident at which a place is a business district (ADR 0032): rates per home there count commuters. */
const BUSY_RATIO = 2;
const BORO: Record<string, string> = { "36005": "Bronx", "36047": "Brooklyn", "36061": "Manhattan", "36081": "Queens", "36085": "Staten Island" };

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

export async function buildStandouts() {
  const store = openStore();
  const json = async (p: string) => JSON.parse(new TextDecoder().decode(await store.get(PUB + p)));
  const root = decodeRoot(await json("manifest.json"));
  const geo = decodeDataset(await json(root.datasets.geo!.manifest));
  const places = (await json(geo.files!.places!)) as { tract: Record<string, [string, string, string]>; nta: Record<string, [string, string]>; zip: Record<string, unknown> };
  const nowYear = new Date().getUTCFullYear();

  // Homes per place: the ACS set when it is built, else PLUTO's residential units.
  const homes: Record<StandoutLevel, Map<string, number>> = { tract: new Map(), nta: new Map(), zip: new Map() };
  const acsFile = root.datasets.acs ? decodeDataset(await json(root.datasets.acs.manifest)).files?.set : undefined;
  if (acsFile) {
    const acs = (await json(acsFile)) as AcsSet;
    for (const l of LEVELS) for (const [id, r] of Object.entries(acs[l])) {
      const e = acsValue(acs, r, "housing_units").e;
      if (e == null) continue;
      // A business district leads every per-home rate on its commuters (Midtown, place audit cause A).
      const jobs = acs.jobs?.[l]?.[id], pop = acsValue(acs, r, "population").e;
      if (jobs != null && pop && jobs / pop >= BUSY_RATIO) continue;
      homes[l].set(id, e);
    }
  } else if (root.datasets.pluto) {
    const pm = decodeDataset(await json(root.datasets.pluto.manifest));
    for (const l of LEVELS) {
      const c = pm.cubes[`pluto.${l}.2020.units_res`];
      const series = c && (c.series.nominal ?? Object.values(c.series)[0]);
      if (!c || !series) continue;
      const ids = (await json(c.ids)) as string[];
      const cube = decodeCube((await store.get(PUB + series))!);
      const y = cube.years[cube.years.length - 1]!;
      ids.forEach((id, i) => { if (y.value[i] !== NO_VALUE) homes[l].set(id, y.value[i]! * (c.scale ?? 1)); });
    }
    log("standouts: no ACS set, so homes are PLUTO residential units");
  }
  const boroughOf: Record<StandoutLevel, (id: string) => string | undefined> = {
    tract: (id) => places.tract[id]?.[2] ?? BORO[id.slice(0, 5)],
    nta: (id) => places.nta[id]?.[1],
    zip: boroughOfZip,
  };

  const measures: Record<StandoutLevel, MeasureIn[]> = { tract: [], nta: [], zip: [] };
  const inputs: Record<string, string> = {};
  for (const [id, e] of Object.entries(root.datasets)) {
    if (!LAYER_RE.test(id) || SKIP.has(id)) continue;
    let m: DatasetManifest;
    try { m = decodeDataset(await json(e.manifest)); } catch { continue; }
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
      const ids = (await json(c.ids)) as string[];
      const read = (y: typeof cur) => withoutCapped(new Map(ids.flatMap((a, i) => (y.value[i] === NO_VALUE ? [] : [[a, y.value[i]! * (c.scale ?? 1)] as const]))), floods, level as StandoutLevel, y.year);
      const catLabel = cat ? (cats.get(cat) ?? cat.replace(/[-_]/g, " ")).toLowerCase() : undefined;
      const label = catLabel ? `${name}: ${catLabel}` : name;
      const mk = cat ? `${id}.${cat}` : id;
      if (SKIP_MEASURES.has(mk)) continue;
      measures[level as StandoutLevel].push({ m: mk, dataset: id, label, polarity: polarityOf(mk, label, catLabel), relevance: relevanceOf(id, cur.year, nowYear, full.length), year: cur.year, cur: read(cur), ...(prev ? { prev: read(prev) } : {}) });
      inputs[id] = e.version;
    }
  }

  // Published findings ride along as trend breaks; review ones never leave the server (ADR 0014).
  const breaks = new Map<string, { id: string; text: string }[]>();
  for (const f of (await readFindings(store)).file?.findings ?? [])
    if (f.status === "published" && (f.level === "nta" || f.level === "zip")) (breaks.get(`${f.level}:${f.geo_id}`) ?? breaks.set(`${f.level}:${f.geo_id}`, []).get(`${f.level}:${f.geo_id}`)!).push({ id: f.id, text: f.text });

  const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const dir = `profiles/standouts/${version}`;
  const counts: Record<string, number> = {};
  /** The city's strongest standouts, one per dataset, for "what's the weirdest pattern?" (neighborhoods: names people know). */
  let top: { level: StandoutLevel; id: string; s: Standout }[] = [];
  for (const level of LEVELS) {
    const ps: Place[] = [...homes[level]].flatMap(([id, h]) => { const b = boroughOf[level](id); return b ? [{ id, borough: b, homes: h }] : []; });
    const out = scanLevel(ps, measures[level], MIN_HOMES[level]);
    const ids = new Set([...out.keys(), ...[...breaks.keys()].filter((k) => k.startsWith(level + ":")).map((k) => k.slice(level.length + 1))]);
    for (const id of ids) {
      const f: StandoutArea = { level, id, items: out.get(id) ?? [], breaks: breaks.get(`${level}:${id}`) ?? [] };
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
  // Lots against buildings like them (ADR 0020), when buildings:build has written the lot warehouse.
  if (hasLotWarehouse()) {
    const d = await Duck.open();
    try {
      const r = await lotStandouts(d, nowYear);
      if (r) {
        for (const b of r.blocks) await store.put(`${PUB}${dir}/lot/${b.id}.json`, JSON.stringify(b), "application/json");
        counts.lot = r.blocks.reduce((a, b) => a + Object.values(b.lots).reduce((x, s) => x + s.length, 0), 0);
        log(`standouts: lot: ${r.measures} measures × ${r.lots.toLocaleString()} lots → ${counts.lot} standouts on ${r.blocks.reduce((a, b) => a + Object.keys(b.lots).length, 0)} lots in ${r.blocks.length} blocks`);
      }
    } finally {
      d.close();
    }
  } else log("standouts: no lot warehouse (run buildings:build), so no lot standouts");
  await publishDataset(store, {
    dataset: "standouts",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs,
    years: {},
    breaks: {},
    cubes: {},
    profiles: dir + "/",
    headline: { schema_version: STANDOUTS_SCHEMA_VERSION, levels: LEVELS, lots: counts.lot != null, counts, top },
    changes: { kind: "publish", summary: `Standouts: ${Object.values(counts).reduce((a, b) => a + b, 0)} across ${LEVELS.join(", ")}` },
  } as never);
}
