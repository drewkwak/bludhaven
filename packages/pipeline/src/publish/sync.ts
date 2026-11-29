// Copy the local bucket to R2, and seed the refresh job's state.
//
//   bun pipeline sync:r2          pub/ and control/ (what the Workers read, and the publish pointers)
//   bun pipeline sync:r2 state    state/: everything a refresh run needs to rebuild without re-pulling
//                                 history (raw point pulls with their watermarks, the lookups, the
//                                 shapes the build places points on)
//   bun pipeline sync:r2 dataset <id>
//                                 one dataset, merged: its files and control pointer, then the remote
//                                 root with only that dataset's entry replaced. Run it from a DATA_DIR
//                                 that built just that dataset, so another build's half-written files
//                                 never reach the bucket and no other dataset's entry can be dropped.
//
// Hashed files are immutable, so a key that already exists is skipped; pointers (manifest.json,
// changelog.json, releases.json, control/*) are always rewritten, root manifest last.
import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { config, paths } from "../config";
import { log } from "../log";
import { R2Store } from "./store";

const POINTERS = /(^pub\/(manifest|changelog|releases)\.json$)|(^control\/)|(meta\.json$)|(etags\.json$)/;

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (!e.name.includes(".tmp-")) out.push(p);
  }
  return out;
}

const typeOf = (k: string) => (k.endsWith(".json") ? "application/json" : k.endsWith(".csv") ? "text/csv" : "application/octet-stream");

async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await f();
    } catch (e) {
      if (attempt >= 5) throw e;
      await Bun.sleep(1000 * 2 ** attempt);
    }
  }
}

async function upload(r2: R2Store, items: { key: string; file: string }[], label: string) {
  let done = 0, skipped = 0, bytes = 0;
  const queue = [...items];
  const work = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      const item = it;
      if (!POINTERS.test(item.key) && (await retry(() => r2.exists(item.key)))) { skipped++; continue; }
      const body = new Uint8Array(await Bun.file(item.file).arrayBuffer());
      await retry(() => r2.put(item.key, body, typeOf(item.key)));
      done++;
      bytes += body.byteLength;
      if (done % 500 === 0) log(`${label}: ${done} uploaded, ${skipped} already there, ${(bytes / 1e6).toFixed(0)} MB`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, work));
  log(`${label}: ${done} uploaded (${(bytes / 1e6).toFixed(0)} MB), ${skipped} already there`);
}

/** The keys a merged one-dataset upload sends: everything under pub/ but the shared pointers, and its own control file. */
export const mergeKey = (key: string, id: string) =>
  key === `control/${id}.json` || (key.startsWith("pub/") && !/^pub\/(manifest|changelog|releases)\.json$/.test(key));

export async function syncR2(what = "pub", id?: string) {
  if (!config.r2) throw new Error("set R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET");
  const r2 = new R2Store(config.r2);
  if (what === "state") {
    const roots = [paths.raw("points"), paths.warehouse("ref"), paths.work("tiles")];
    const items: { key: string; file: string }[] = [];
    for (const root of roots)
      for (const f of await walk(root))
        if (!f.endsWith(".pmtiles")) items.push({ key: `state/${relative(config.dataDir, f)}`, file: f });
    const size = (await Promise.all(items.map((i) => stat(i.file).then((s) => s.size)))).reduce((a, b) => a + b, 0);
    log(`state: ${items.length} files, ${(size / 1e9).toFixed(2)} GB`);
    await upload(r2, items, "state");
    return;
  }
  const bucket = paths.bucket();
  const all = (await walk(bucket)).map((f) => ({ key: relative(bucket, f), file: f }));
  if (what === "dataset") {
    if (!id) throw new Error("usage: bun pipeline sync:r2 dataset <id>");
    const local = JSON.parse(await Bun.file(paths.bucket("pub/manifest.json")).text()) as { datasets: Record<string, unknown> };
    const entry = local.datasets[id];
    if (!entry) throw new Error(`${id} is not in the local root manifest: build it first`);
    const files = all.filter((i) => mergeKey(i.key, id));
    await upload(r2, files, id);
    const remote = JSON.parse(new TextDecoder().decode((await r2.get("pub/manifest.json"))!)) as { generated_at: string; datasets: Record<string, unknown> };
    const before = Object.keys(remote.datasets).length;
    const next = { ...remote, generated_at: new Date().toISOString(), datasets: { ...remote.datasets, [id]: entry } };
    if (Object.keys(next.datasets).length < before) throw new Error("the merged root would lose datasets");
    await r2.put("pub/manifest.json", JSON.stringify(next, null, 1), "application/json");
    log(`root: ${id} merged; ${before} -> ${Object.keys(next.datasets).length} datasets`);
    return;
  }
  const root = all.filter((i) => i.key === "pub/manifest.json");
  await upload(r2, all.filter((i) => i.key !== "pub/manifest.json"), "pub");
  await upload(r2, root, "root");
}
