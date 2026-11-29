// Reads what lib/measures lines up: each measure's tract series cube, the place's tracts and the
// ACS homes and residents. Loaded with the measures panel only. One load per place and measure list,
// shared by the maps on the stage and the cards in the panel.
import { acsValue, CubeFlag, NO_VALUE, type AcsSet, type Cube, type MeasureRef } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadCube, loadIds, loadManifest } from "./data";
import {
  defOf,
  loadPickable,
  ratePer,
  refKey,
  SPAN_YEARS,
  tooFew,
  type MeasureDef,
  type MeasureSeries,
} from "./measures";
import { lastFullYear } from "./nightNoise";
import { MIN_DENOMINATOR } from "./per";
import { loadAcs } from "./rates";

const total = (c: Cube, year: number, pos: readonly number[] | null) => {
  const y = c.years.find((q) => q.year === year);
  if (!y) return null;
  let n = 0;
  const add = (i: number) => {
    const v = y.value[i]!;
    if (v !== NO_VALUE && !(y.flags[i]! & CubeFlag.held)) n += v;
  };
  if (pos) pos.forEach(add);
  else for (let i = 0; i < y.value.length; i++) add(i);
  return n;
};

async function one(
  boot: Boot,
  ref: MeasureRef,
  tracts: readonly string[],
  acs: AcsSet,
  pick: readonly MeasureDef[],
  wide?: { name: string; tracts: readonly string[] },
): Promise<MeasureSeries | null> {
  const m = await loadManifest(boot.root, boot.datasets, ref.dataset);
  const e = m?.cubes[`${ref.dataset}.tract.2020${ref.cat ? `.${ref.cat}` : ""}`];
  const path = e && e.unit === "count" ? (e.series.nominal ?? Object.values(e.series)[0]) : undefined;
  if (!e || !path) return null;
  const [ids, c] = await Promise.all([loadIds(e.ids), loadCube(path)]);
  const all = c.years.map((y) => y.year);
  const last = lastFullYear(all, e.periods);
  if (last == null) return null;
  const sc = e.scale ?? 1;
  const def = defOf(ref, pick);
  const field = def.per === "homes" ? "housing_units" : "population";
  const min = MIN_DENOMINATOR[def.per];
  const from = Math.max(all[0]!, last - SPAN_YEARS + 1);
  const span = last - from + 1;
  const index = new Map(ids.map((id, i) => [id, i]));
  const pos: number[] = [];
  let den = 0;
  const rateOf = (id: string) => {
    const i = index.get(id);
    if (i == null) return { id, count: 0, rate: null };
    let count = 0;
    for (let y = from; y <= last; y++) count += (total(c, y, [i]) ?? 0) * sc;
    return { id, count, rate: ratePer(count, acsValue(acs, acs.tract[id], field).e, span, min) };
  };
  const rows = tracts.map((id) => {
    const i = index.get(id);
    if (i != null) {
      pos.push(i);
      den += acsValue(acs, acs.tract[id], field).e ?? 0;
    }
    return rateOf(id);
  });
  const cityDen = acsValue(acs, acs.city.nyc, field).e;
  const years = all.filter((y) => y <= last);
  const here = years.map((y) => {
    const n = total(c, y, pos);
    return n == null || den < min ? null : (n * sc * 1000) / den;
  });
  const city = years.map((y) => {
    const n = total(c, y, null);
    return n == null || !cityDen ? null : (n * sc * 1000) / cityDen;
  });
  return {
    def,
    tracts: rows,
    years,
    here,
    city,
    from,
    to: last,
    ...tooFew(rows),
    ...(sc > 1 ? { coarse: true } : {}),
    ...(wide ? { wide: { name: wide.name, tracts: wide.tracts.map(rateOf) } } : {}),
  };
}

const cache = new Map<string, Promise<(MeasureSeries | null)[]>>();

/** The measures for one place, in order; a measure with no tract counts comes back null. */
export function loadMeasures(
  boot: Boot,
  refs: readonly MeasureRef[],
  tracts: readonly string[],
  wide?: { name: string; tracts: readonly string[] },
): Promise<(MeasureSeries | null)[]> {
  const key = `${refs.map(refKey).join(",")}@${tracts.length}:${tracts[0] ?? ""}:${tracts[tracts.length - 1] ?? ""}:${wide?.name ?? ""}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const [acs, pick] = await Promise.all([loadAcs(boot), loadPickable()]);
      if (!acs) return refs.map(() => null);
      return Promise.all(refs.map((r) => one(boot, r, tracts, acs, pick, wide).catch(() => null)));
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
