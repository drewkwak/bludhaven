import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { monthIndex } from "@bludhaven/schema/building";
import { LocalStore } from "../src/publish/store";
import { PUB } from "../src/publish/publish";
import { buildLandlords, MIN_HOMES, nameFiles, pool, quantiles, rankNetworks, type NetTotals } from "../src/indexes/landlords";

describe("landlords index", () => {
  test("quantiles and pool", async () => {
    expect(quantiles([0, 10])).toHaveLength(101);
    expect(quantiles([0, 10])[50]).toBe(5);
    expect(await pool([3, 1, 2], async (x) => x * 2, 2)).toEqual([6, 2, 4]);
  });

  test("ranks by rate per 100 homes, only networks of MIN_HOMES or more", () => {
    const t = (homes: number, hpd: number): NetTotals => ({ name: "x", lots: 1, homes, counts: [hpd, 0, 0, 0, 0, 0, 0] });
    const nets = new Map([["a", t(100, 50)], ["b", t(1000, 100)], ["c", t(MIN_HOMES - 1, 500)]]);
    const r = rankNetworks(nets);
    expect(r.ranked).toBe(2);
    expect(r.top.hpdviol!.map((x) => [x[0], x[5]])).toEqual([["a", 50], ["b", 10]]);
    expect(r.top.evict).toEqual([]);
  });

  test("builds from published owners and buildings files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "landlords-"));
    const store = new LocalStore(dir);
    const put = (k: string, v: unknown) => store.put(PUB + k, JSON.stringify(v));
    const now = new Date("2026-11-15T00:00:00Z");
    const m = monthIndex(2026, 6);
    const man = (dataset: string, files: Record<string, string>) => ({ schema_version: 1, dataset, version: "v1", refreshed_at: "t", source_updated_at: {}, watermark: null, inputs: {}, years: {}, breaks: {}, cubes: {}, files, changes: { kind: "publish", summary: "" } });
    await put("manifests/owners/v1.json", man("owners", { networks: "owners/n/", lots: "owners/lots/" }));
    await put("manifests/buildings/v1.json", man("buildings", { lots: "buildings/lots/" }));
    await put("manifest.json", { schema_version: 1, generated_at: "t", datasets: {
      owners: { version: "v1", manifest: "manifests/owners/v1.json", refreshed_at: "t" },
      buildings: { version: "v1", manifest: "manifests/buildings/v1.json", refreshed_at: "t" } } });
    await put("owners/lots/3018.json", { "3018350041": ["0a1b2c3d4e", "Acme LLC", 2, 120], "3018350042": ["0a1b2c3d4e", "Acme LLC", 2, 120] });
    const lot = (u: number, hpd: number) => ({ a: null, z: null, t: null, u, ut: null, y: null, f: null, c: null, lu: null, lon: null, lat: null, e: { hpdviol: [m, hpd, m - 60, 99], hpdcomp: [m, hpd > 10 ? 7 : 0], "hpdcomp:HEAT/HOT WATER": [m, hpd > 10 ? 4 : 0], "hpdcomp:HEATING": [m, hpd > 10 ? 1 : 0] } });
    await put("owners/n/0a1b2c3d4e.json", { orgs: [["Acme LLC", 2], ["Roadrunner Realty Corp", 1]] });
    await put("buildings/lots/301835.json", { v: 1, lots: { "3018350041": lot(100, 30), "3018350042": lot(20, 6) } });
    await buildLandlords(store, now);
    const root = JSON.parse(new TextDecoder().decode(await store.get(PUB + "manifest.json")));
    expect(root.datasets.landlords).toBeDefined();
    const mf = JSON.parse(new TextDecoder().decode(await store.get(PUB + root.datasets.landlords.manifest)));
    const top = JSON.parse(new TextDecoder().decode(await store.get(PUB + mf.files.top)));
    expect(top.top.hpdviol[0]).toEqual(["0a1b2c3d4e", "Acme LLC", 2, 120, 36, 30]);
    // Run on Nov 15, the window is the 36 full months to October.
    expect([top.from, top.to]).toEqual([monthIndex(2023, 11), monthIndex(2026, 10)]);
    const stats = JSON.parse(new TextDecoder().decode(await store.get(PUB + mf.files.stats + "0a.json")));
    expect(stats["0a1b2c3d4e"]).toEqual([120, 2, 36, 7, 0, 0, 0, 0, 5]);
    // Its Brooklyn list: the same network, counted over its Brooklyn lots.
    const typed = decodeRoot(JSON.parse(new TextDecoder().decode(await store.get(PUB + "manifest.json"))));
    const lm = decodeDataset(JSON.parse(new TextDecoder().decode(await store.get(PUB + (typed.datasets.landlords?.manifest ?? "")))));
    expect(JSON.parse(new TextDecoder().decode(await store.get(`${PUB}${lm.files?.boros ?? ""}3.json`)))).toMatchObject({ top: { heat: [["0a1b2c3d4e", "Acme LLC", 2, 120, 5, 4.17]] } });
    // Both lots have 30 per 100 homes; the one with more violations is the worst.
    const worst = JSON.parse(new TextDecoder().decode(await store.get(PUB + mf.files.worst + "0a.json")));
    expect(worst["0a1b2c3d4e"]).toEqual(["3018350041", null, 100, 30]);
    // Each lot's violations, for the landlord page's list of its buildings.
    const lots = JSON.parse(new TextDecoder().decode(await store.get(PUB + mf.files.lots + "0a.json")));
    expect(lots["0a1b2c3d4e"]["3018350041"]).toBe(30);
    // The network under its name, and under the organization on its file, so either name finds it.
    // The names folder, found on disk: the manifest is read untyped above.
    const read = async (k: string): Promise<unknown> => {
      const [path] = [...new Bun.Glob(`**/landlords/*/names/${k}.json`).scanSync({ cwd: dir })];
      return JSON.parse(await Bun.file(join(dir, path ?? "none")).text());
    };
    expect(await read("ac")).toEqual([["Acme LLC", "0a1b2c3d4e", 2, 120]]);
    expect(await read("ro")).toEqual([["Roadrunner Realty Corp", "0a1b2c3d4e", 2, 120, 1]]);
  });

  test("names files: an office network only under its organizations, biggest first", () => {
    const t = (name: string, homes: number): NetTotals => ({ name, lots: 2, homes, counts: [] });
    const nets = new Map([["a", t("Pinnacle Group", 900)], ["b", t("185 MADISON AVE", 50)], ["c", t("Pine Street LLC", 10)]]);
    const files = nameFiles(nets, new Map([["b", ["Pine Hill Management Inc"]]]), new Set(["b"]));
    expect((files.get("pi") ?? []).map((r) => r[0])).toEqual(["Pinnacle Group", "Pine Hill Management Inc", "Pine Street LLC"]);
    expect(files.get("18")).toBeUndefined();
    expect(files.get("ll")).toBeUndefined();
  });
});
