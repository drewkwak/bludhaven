// C4 publish: hashed immutable files first, then the dataset manifest, then the root rebuild.
// A dataset manifest is written only after every file it names is in the store, so a publish
// that dies halfway leaves the previous version live.
import { createHash } from "node:crypto";
import {
  decodeDataset,
  decodeRoot,
  MANIFEST_SCHEMA_VERSION,
  type ChangelogEntry,
  type DatasetManifest,
  type RootManifest,
} from "@bludhaven/schema";
import { splitAreas } from "@bludhaven/schema/areas";
import { config, paths } from "../config";
import { driftAccepted, headlineDrift } from "../quality/expect";
import { pool } from "./pool";
import { LocalStore, R2Store, type Store } from "./store";

export const PUB = "pub/";

export function openStore(): Store {
  return config.r2 ? new R2Store(config.r2) : new LocalStore(paths.bucket());
}

export const hash8 = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex").slice(0, 8);

/** Upload one immutable file; returns its path relative to pub/. */
export async function putHashed(store: Store, dir: string, name: string, ext: string, body: Uint8Array | string) {
  const rel = `${dir}/${name}.${hash8(body)}.${ext}`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body);
  return rel;
}

/**
 * Upload a point set split into area files (see @bludhaven/schema/areas); returns the directory
 * relative to pub/, named by the content so a rebuild with other rows lands on a new path.
 */
export async function putAreas<T>(store: Store, dir: string, rows: readonly T[], at: (row: T) => readonly [number, number] | null, reach: number) {
  const files = splitAreas(rows, at, reach);
  const bodies = [...files].map(([k, f]) => [k, JSON.stringify(f)] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const base = `${dir}/areas.${hash8(bodies.map((b) => b.join("\n")).join("\n"))}/`;
  await pool(bodies, async ([k, body]) => {
    if (!(await store.exists(PUB + base + k + ".json"))) await store.put(`${PUB}${base}${k}.json`, body, "application/json");
  }, 16);
  return base;
}

export const newVersion = (body: string) => {
  const t = new Date().toISOString().slice(0, 16).replace(/:/g, "") + "Z";
  return `${t}-${hash8(body).slice(0, 6)}`;
};

interface Control {
  current: string;
  history: string[];
  paused: boolean;
}

const controlKey = (dataset: string) => `control/${dataset}.json`;
export const manifestRel = (dataset: string, version: string) => `manifests/${dataset}/${version}.json`;
const enc = (o: unknown) => JSON.stringify(o);
const dec = <T>(b: Uint8Array | undefined): T | undefined =>
  b ? (JSON.parse(new TextDecoder().decode(b)) as T) : undefined;

export async function readControl(store: Store, dataset: string) {
  return dec<Control>(await store.get(controlKey(dataset)));
}

/** Read and JSON-parse a published file under `pub/`, or undefined when missing. */
export async function readPubJson<T>(store: Store, rel: string): Promise<T | undefined> {
  return dec<T>(await store.get(PUB + rel));
}

/** Read a published geography's ordered ID list (e.g. "tract-2020", "nta-2020", "zip-2020"). */
export async function readGeoIds(store: Store, key: string): Promise<string[]> {
  const root = await readPubJson<RootManifest>(store, "manifest.json");
  const geo = root?.datasets.geo ? await readPubJson<DatasetManifest>(store, root.datasets.geo.manifest) : undefined;
  const rel = geo?.ids?.[key];
  const list = rel ? await readPubJson<string[]>(store, rel) : undefined;
  if (!Array.isArray(list)) throw new Error(`geo: no ${key} id list published`);
  return list;
}

/** Whether `dataset` was refreshed within the last `everyDays` days; returns its ISO timestamp or false. */
export async function isFresh(store: Store, dataset: string, everyDays: number): Promise<string | false> {
  const ctl = await readControl(store, dataset);
  if (!ctl) return false;
  const m = await readPubJson<{ refreshed_at?: string }>(store, manifestRel(dataset, ctl.current));
  return m?.refreshed_at && Date.now() - Date.parse(m.refreshed_at) < everyDays * 864e5 ? m.refreshed_at : false;
}

/** Eight hex of the sha256 over header strings and every block's key and body, in order. */
export function contentHash(head: string[], blocks: [string, unknown][]) {
  const h = createHash("sha256");
  for (const x of head) h.update(x).update("\n");
  for (const [k, v] of blocks) h.update(k).update("\t").update(JSON.stringify(v)).update("\n");
  return h.digest("hex").slice(0, 8);
}

export type PublishSetSpec = Partial<
  Pick<DatasetManifest, "refreshed_at" | "source_updated_at" | "watermark" | "inputs" | "years" | "breaks" | "cubes">
> &
  Omit<
    DatasetManifest,
    "schema_version" | "version" | "refreshed_at" | "source_updated_at" | "watermark" | "inputs" | "years" | "breaks" | "cubes"
  >;

/** Publish a dataset manifest with standard empty defaults for non-cube sets. */
export function publishSet(store: Store, spec: PublishSetSpec, opts: { rebuild?: boolean } = {}) {
  return publishDataset(
    store,
    {
      refreshed_at: new Date().toISOString(),
      source_updated_at: {},
      watermark: null,
      inputs: {},
      years: {},
      breaks: {},
      cubes: {},
      ...spec,
    },
    opts,
  );
}

/**
 * Upload per-tax-block JSON files + index.json under `<dataset>/<contentHash>/` via pool() and
 * publish the dataset manifest.
 */
export async function publishLotBlocks(
  store: Store,
  spec: {
    dataset: string;
    blocks: Map<string, unknown>;
    index: unknown;
    head: string[];
    wrap?: (lots: unknown) => unknown;
    source_updated_at?: Record<string, string>;
    inputs?: Record<string, string>;
    headline?: Record<string, unknown>;
    changes: DatasetManifest["changes"];
  },
) {
  const list = [...spec.blocks].sort(([a], [b]) => a.localeCompare(b));
  const set = contentHash(spec.head, list);
  const base = `${spec.dataset}/${set}/`;
  const wrap = spec.wrap ?? ((lots: unknown) => ({ v: 1, lots }));
  await pool(list, ([k, v]) => store.put(`${PUB}${base}lots/${k}.json`, JSON.stringify(wrap(v)), "application/json"), 16);
  await store.put(`${PUB}${base}index.json`, JSON.stringify(spec.index), "application/json");
  return publishSet(store, {
    dataset: spec.dataset,
    source_updated_at: spec.source_updated_at ?? {},
    inputs: spec.inputs ?? {},
    files: { index: `${base}index.json`, lots: `${base}lots/` },
    headline: spec.headline,
    changes: spec.changes,
  });
}

/** Write the dataset manifest (after its files are uploaded), point the dataset at it, rebuild the root. */
export async function publishDataset(store: Store, m: Omit<DatasetManifest, "schema_version" | "version">, opts: { rebuild?: boolean } = {}) {
  const draft = { schema_version: MANIFEST_SCHEMA_VERSION, ...m };
  const version = newVersion(enc(draft));
  const manifest = decodeDataset({ ...draft, version }); // fails loudly on a bad manifest
  const named = [...new Set(Object.values(manifest.cubes).flatMap((c) => [...Object.values(c.series), ...Object.values(c.slices).flatMap((s) => Object.values(s)), c.ids]))];
  const have = await pool(named, (p) => store.exists(PUB + p));
  const missing = named.filter((_, i) => !have[i]);
  if (missing.length) throw new Error(`manifest names a missing file: ${missing[0]}`);
  const prev = await readControl(store, m.dataset);
  // Headline counts that halved or doubled since the last build stop the publish (quality/expect.ts).
  if (prev?.current && m.changes?.kind !== "correction") {
    const last = await manifestAt(store, manifestRel(m.dataset, prev.current));
    const moved = headlineDrift(last?.headline, manifest.headline);
    if (moved.length) {
      const msg = `${m.dataset}: headline moved too far since ${prev.current}:\n  ${moved.join("\n  ")}\n  (check by hand, then rerun with PUBLISH_ACCEPT_DRIFT=${m.dataset})`;
      if (!driftAccepted(m.dataset)) throw new Error(`${msg.replace(":\n", ", nothing published:\n")}`);
      console.warn(msg);
    }
  }
  await store.put(PUB + manifestRel(m.dataset, version), JSON.stringify(manifest, null, 1), "application/json");
  if (prev?.paused) {
    console.warn(`${m.dataset} is paused (rolled back); the new manifest is stored but not made current.`);
    return version;
  }
  await store.put(
    controlKey(m.dataset),
    enc({ current: version, history: [...(prev?.history ?? []), version], paused: false } satisfies Control),
  );
  // A batch (the quality step) publishes many datasets and rebuilds the root once at the end.
  if (opts.rebuild !== false) await rebuildRoot(store);
  return version;
}

/** Point a dataset back at an earlier manifest and pause it. */
export async function rollback(store: Store, dataset: string, version: string) {
  const c = await readControl(store, dataset);
  if (!c?.history.includes(version)) throw new Error(`${dataset} has no version ${version}`);
  const m = decodeDataset(dec(await store.get(PUB + manifestRel(dataset, version))));
  const rb = { ...m, changes: { kind: "rollback" as const, summary: `Rolled back to ${version}` } };
  const rbVersion = newVersion(enc(rb));
  await store.put(PUB + manifestRel(dataset, rbVersion), JSON.stringify({ ...rb, version: rbVersion }, null, 1));
  await store.put(controlKey(dataset), enc({ current: rbVersion, history: [...c.history, rbVersion], paused: true }));
  await rebuildRoot(store);
}
/** Datasets that are the app's own precomputed pages, not data anyone reads: kept off the changelog. */
const UNLISTED = new Set(["placeviews"]);

/** The root and the changelog are rebuilt from every dataset manifest, so a cancelled rebuild is fixed by the next. */
const seen = new WeakMap<Store, Map<string, DatasetManifest>>();
export async function manifestAt(store: Store, rel: string) {
  let memo = seen.get(store);
  if (!memo) seen.set(store, (memo = new Map()));
  const hit = memo.get(rel);
  if (hit) return hit;
  const m = dec<DatasetManifest>(await store.get(PUB + rel));
  if (m) memo.set(rel, m);
  return m;
}

export async function rebuildRoot(store: Store) {
  const controls = (await store.list("control/")).filter((k) => k.endsWith(".json"));
  const datasets: Record<string, RootManifest["datasets"][string]> = {};
  const log: ChangelogEntry[] = [];
  // Every version's manifest, fetched in parallel. Versions are immutable, so a process that
  // publishes many datasets (points:cubes) reads each one once, not once per publish.
  const cs = await pool(controls, async (key) => [key.replace(/^control\//, "").replace(/\.json$/, ""), dec<Control>(await store.get(key))] as const);
  const ms = new Map(await pool(cs.flatMap(([d, c]) => (c ? c.history.map((v) => manifestRel(d, v)) : [])), async (rel) => [rel, await manifestAt(store, rel)] as const));
  for (const [dataset, c] of cs) {
    if (!c) continue;
    for (const v of c.history) {
      const m = ms.get(manifestRel(dataset, v));
      if (!m) continue;
      if (v === c.current)
        datasets[dataset] = { version: v, manifest: manifestRel(dataset, v), refreshed_at: m.refreshed_at, ...(c.paused ? { paused: true } : {}) };
      // Quality corrections (ADR 0019) only add flags and metadata, and file corrections only change
      // how the same data is stored; neither is news.
      if (UNLISTED.has(dataset)) continue;
      if (m.changes.kind === "correction" && /^(Quality|Files):/.test(m.changes.summary)) continue;
      log.push({
        at: m.refreshed_at,
        kind: "data",
        dataset,
        version: v,
        title: m.changes.kind === "rollback" ? `${dataset}: rollback` : `${dataset}: ${m.changes.summary}`,
        summary: m.changes.summary,
        ...(m.changes.rows ? { rows: m.changes.rows } : {}),
        url: `/d/${dataset}`,
      });
    }
  }
  const releases = dec<ChangelogEntry[]>(await store.get(PUB + "releases.json")) ?? [];
  const root = decodeRoot({ schema_version: MANIFEST_SCHEMA_VERSION, generated_at: new Date().toISOString(), datasets });
  await store.put(PUB + "manifest.json", JSON.stringify(root, null, 1), "application/json");
  const all = [...log, ...releases].sort((a, b) => b.at.localeCompare(a.at));
  await store.put(PUB + "changelog.json", JSON.stringify(all, null, 1), "application/json");
  return root;
}
