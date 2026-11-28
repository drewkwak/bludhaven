// The Around index (interaction model v4, "Around, as a verb"): for every tract, the latest full
// year's count of every event dataset there, with the year before, so a right-click on the map can
// list "HPD violations here: 1,240" without loading thirty cubes. Derived only from published cubes;
// one small file per tract, published as the "around" dataset.
import { decodeCube, decodeDataset, decodeRoot, NO_VALUE, type DatasetManifest } from "@bludhaven/schema";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";

const LAYER_RE = /^[a-z0-9]{1,16}$/;

/** Per tract: dataset -> [year, count, count the year before]. */
type Row = Record<string, [number, number, number | null]>;

export async function buildAround() {
  const store = openStore();
  const json = async (p: string) => JSON.parse(new TextDecoder().decode(await store.get(PUB + p)));
  const root = decodeRoot(await json("manifest.json"));
  const rows = new Map<string, Row>();
  const used: string[] = [];
  for (const [id, e] of Object.entries(root.datasets)) {
    if (!LAYER_RE.test(id) || id === "rent" || id === "geo" || id === "around") continue;
    let m: DatasetManifest;
    try { m = decodeDataset(await json(e.manifest)); } catch { continue; }
    const c = m.cubes[`${id}.tract.2020`];
    if (!c) continue;
    const series = c.series.nominal ?? Object.values(c.series)[0];
    if (!series) continue;
    const ids = (await json(c.ids)) as string[];
    const bytes = await store.get(PUB + series);
    if (!bytes) continue;
    const cube = decodeCube(bytes);
    // The latest year that is not partial ("to date"), else the latest.
    const full = cube.years.filter((y) => !(c.periods[y.year] ?? "").includes("to date"));
    const ys = full.length ? full : cube.years;
    const cur = ys[ys.length - 1];
    if (!cur) continue;
    const prev = cube.years.find((y) => y.year === cur.year - 1);
    const scale = c.scale ?? 1;
    used.push(id);
    for (let i = 0; i < ids.length; i++) {
      const v = cur.value[i]!;
      if (v === NO_VALUE || v === 0) continue;
      const p = prev && prev.value[i] !== NO_VALUE ? prev.value[i]! * scale : null;
      const row = rows.get(ids[i]!) ?? rows.set(ids[i]!, {}).get(ids[i]!)!;
      row[id] = [cur.year, Math.round(v * scale), p == null ? null : Math.round(p)];
    }
  }
  const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const dir = `profiles/around/${version}`;
  for (const [tract, row] of rows) await store.put(`${PUB}${dir}/tract/${tract}.json`, JSON.stringify(row), "application/json");
  log(`around: ${rows.size} tracts × ${used.length} datasets`);
  await publishDataset(store, {
    dataset: "around",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: Object.fromEntries(used.map((d) => [d, root.datasets[d]!.version])),
    years: {},
    breaks: {},
    cubes: {},
    profiles: dir + "/",
    headline: { datasets: used },
    changes: { kind: "publish", summary: `What is in each tract, from ${used.length} datasets` },
  } as never);
}
