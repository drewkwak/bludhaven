// Rent-stabilized units by place and tax bill year, as count cubes (dataset "rentstab", measure
// "units") on 2020 tracts, neighborhoods and ZIPs, summed from each lot's tax bill counts (the
// building files' rs table). And the lots that lost the most, for city.json.
//
// A lot counts in a year only when it has a bill that year: a missing bill is a gap, not a zero, so
// a place's sum can dip in a year when its bills are missing. The sources change in 2018 (taxbills.nyc
// to JustFix's DOF scrape), which the caption says.
import { encodeCube } from "@bludhaven/schema";
import { cellOf } from "../cubes/cell";
import type { Duck } from "../duck";
import { log } from "../log";
import { publishDataset, putHashed, PUB } from "../publish/publish";
import type { Store } from "../publish/store";
const LEVELS = [["tract", "tract-2020"], ["nta", "nta-2020"], ["zip", "zip-2020"]] as const;

/**
 * Bill years whose count is exactly twice the same count in the years on both sides (QA-109): the
 * statement scrapes sometimes read a lot's units twice (599 Baltic St: 70, 140, then 70 again), in
 * about 500 lot-years, most in 2012 and 2022. Each comes back with the count it doubled. A real
 * doubling that lasts more than one year is kept. Rows must be sorted by lot, then year.
 */
export function doubledYears(rows: readonly { bbl: string; y: number; u: number }[]): { bbl: string; y: number; u: number }[] {
  const out: { bbl: string; y: number; u: number }[] = [];
  for (let i = 1; i + 1 < rows.length; i++) {
    const [p, r, n] = [rows[i - 1]!, rows[i]!, rows[i + 1]!];
    if (p.bbl !== r.bbl || n.bbl !== r.bbl || p.y !== r.y - 1 || n.y !== r.y + 1) continue;
    if (p.u > 0 && p.u === n.u && r.u === 2 * p.u) out.push({ bbl: r.bbl, y: r.y, u: p.u });
  }
  return out;
}

/** Puts back the counts doubledYears finds in the rs table (bbl, y, u). Returns how many it fixed. */
export async function undouble(d: Duck): Promise<number> {
  const fix = doubledYears(await d.all<{ bbl: string; y: number; u: number }>(`SELECT bbl, y, u FROM rs ORDER BY bbl, y`));
  for (let i = 0; i < fix.length; i += 1000) {
    const values = fix.slice(i, i + 1000).map((f) => `('${f.bbl}', ${f.y}, ${f.u})`).join(", ");
    await d.run(`UPDATE rs SET u = f.u FROM (VALUES ${values}) f(bbl, y, u) WHERE rs.bbl = f.bbl AND rs.y = f.y`);
  }
  return fix.length;
}

/** One lot's units in the first and last bill years of the build, and the drop. */
export interface StabLot { bbl: string; a: string | null; first: number; last: number }

/** The lots that lost the most stabilized units between the build's first and last bill years. */
export function stabLost(lots: StabLot[], k = 100) {
  return lots.filter((l) => l.first > l.last).toSorted((x, y) => y.first - y.last - (x.first - x.last) || x.bbl.localeCompare(y.bbl)).slice(0, k)
    .map((l) => [l.bbl, l.a, l.first, l.last] as const);
}

/** Sums per area and year into one count cube per year and a series, in the ids file's order. */
export function cubeYears(rows: { g: string; y: number; u: number }[], ids: string[]) {
  const idx = new Map(ids.map((id, i) => [id, i]));
  const years = [...new Set(rows.map((r) => r.y))].sort((a, b) => a - b);
  const max = Math.max(1, ...rows.map((r) => r.u));
  const scale = Math.max(1, Math.ceil(max / 65000));
  const out = years.map((year) => {
    const value = new Uint16Array(ids.length).fill(0);
    const moe = new Uint16Array(ids.length).fill(65535);
    const flags = new Uint8Array(ids.length).fill(0);
    for (const r of rows) if (r.y === year) {
      const i = idx.get(r.g);
      if (i !== undefined) { const c = cellOf(r.u, scale); value[i] = c.value; flags[i] = c.flags; }
    }
    return { year, value, moe, flags };
  });
  return { years, scale, cube: out };
}

export async function publishRentstab(d: Duck, store: Store, credits: string[]) {
  const span = await d.one<{ y0: number | null; y1: number | null }>(`SELECT min(y) y0, max(y) y1 FROM rs`);
  if (span?.y0 == null || span.y1 == null) return null;
  const read = async <T>(path: string) => { const b = await store.get(PUB + path); return b ? JSON.parse(new TextDecoder().decode(b)) as T : null; };
  const root = await read<{ datasets: Record<string, { manifest: string }> }>("manifest.json");
  const geo = root?.datasets.geo ? await read<{ ids: Record<string, string>; files?: Record<string, string> }>(root.datasets.geo.manifest) : null;
  if (!geo) {
    log("rentstab: no geo manifest yet, cubes skipped");
    return null;
  }
  const places = geo.files?.places ? await read<{ tract: Record<string, [string, string, ...unknown[]]> }>(geo.files.places) : null;
  if (places) {
    await d.run(`CREATE OR REPLACE TEMP TABLE tnta (t VARCHAR, n VARCHAR)`);
    const pairs = Object.entries(places.tract).map(([t, x]) => `('${t}', '${String(x[1]).replace(/'/g, "''")}')`);
    for (let i = 0; i < pairs.length; i += 1000) await d.run(`INSERT INTO tnta VALUES ${pairs.slice(i, i + 1000).join(",")}`);
  }
  const cubes: Record<string, Parameters<typeof publishDataset>[1]["cubes"][string]> = {};
  const yearsBy: Record<string, number[]> = {};
  const breaks: Record<string, { amount: { count: number[] } }> = {};
  for (const [level, tiles] of LEVELS) {
    if (!geo.ids[tiles] || (level === "nta" && !places)) continue;
    const g = level === "tract" ? "l.t" : level === "zip" ? "l.z" : "x.n";
    const rows = (await d.all<{ g: string; y: number; u: number }>(`SELECT ${g} g, rs.y::INT y, sum(rs.u)::BIGINT u FROM rs JOIN lots l USING (bbl)
      ${level === "nta" ? "JOIN tnta x ON x.t = l.t" : ""} WHERE ${g} IS NOT NULL GROUP BY ALL`)).map((r) => ({ g: r.g, y: Number(r.y), u: Number(r.u) }));
    const ids = (await read<string[]>(geo.ids[tiles])) ?? [];
    const { years, scale, cube } = cubeYears(rows, ids);
    const name = `rentstab.${level}.2020`;
    const slices: Record<string, Record<string, string>> = {};
    for (const y of cube) slices[y.year] = { nominal: await putHashed(store, "cubes/rentstab", `${name}.y${y.year}`, "bin", encodeCube({ kind: "slice", basis: "nominal", dollarYear: 0, nAreas: ids.length, years: [y] })) };
    const series = { nominal: await putHashed(store, "cubes/rentstab", `${name}.series`, "bin", encodeCube({ kind: "series", basis: "nominal", dollarYear: 0, nAreas: ids.length, years: cube })) };
    const last = rows.filter((r) => r.y === years[years.length - 1] && r.u > 0).map((r) => r.u).sort((a, b) => a - b);
    breaks[level] = { amount: { count: [1, 2, 3, 4, 5, 6].map((i) => last[Math.floor((i / 7) * (last.length - 1))] ?? 0) } };
    yearsBy[level] = years;
    cubes[name] = { source: "rentstab", level, vintage: 2020, ids: geo.ids[tiles], tiles, measure: "units", unit: "count", scale, slices, series,
      periods: Object.fromEntries(years.map((y) => [y, `${y} tax bills`])) };
  }
  if (!Object.keys(cubes).length) return null;
  const city = await d.all<{ y: number; u: number }>(`SELECT y::INT y, sum(u)::BIGINT u FROM rs GROUP BY 1 ORDER BY 1`);
  const v = await publishDataset(store, {
    dataset: "rentstab",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: { rentstab: "raw/buildings/rentstab" },
    years: yearsBy,
    breaks,
    cubes,
    headline: { city: { years: city.map((r) => Number(r.y)), values: city.map((r) => Number(r.u)) }, sources: credits, caveat: "A lot counts only in years it has a tax bill; sources change in 2018." },
    changes: { kind: "publish", summary: `Rent-stabilized units by place, ${span.y0} to ${span.y1}`, rows: { added: city.length, changed: 0, deleted: 0 } },
  });
  log(`rentstab: ${Object.keys(cubes).join(", ")}; ${v}`);
  return { y0: span.y0, y1: span.y1 };
}
