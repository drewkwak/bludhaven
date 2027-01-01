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
import { LocalStore, R2Store, retryTransient, type Store, within } from "./store";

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
  await Promise.all(Array.from({ length: 16 }, async (_, w) => {
    for (let i = w; i < bodies.length; i += 16) {
      const [k, body] = bodies[i]!;
      if (!(await store.exists(PUB + base + k + ".json"))) await store.put(`${PUB}${base}${k}.json`, body, "application/json");
    }
  }));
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

/** Longer than a store's own retries take (33 s of waits), so only a read that never answers is cut off. */
const READ_MS = 60_000;
export const readSmall = (store: Store, key: string, ms = READ_MS) => retryTransient(() => within(ms, () => store.get(key)), key);
const seen = new WeakMap<Store, Map<string, DatasetManifest>>();
export async function manifestAt(store: Store, rel: string) {
  let memo = seen.get(store);
  if (!memo) seen.set(store, (memo = new Map()));
  const hit = memo.get(rel);
  if (hit) return hit;
  const m = dec<DatasetManifest>(await readSmall(store, PUB + rel));
  if (m) memo.set(rel, m);
  return m;
}

/** What the changelog needs of one version's manifest. */
type Note = Pick<DatasetManifest, "refreshed_at" | "changes">;
/**
 * Every version's note in one file, outside pub/. Each publishing step is a process of its own, and
 * without this each one read every version ever published: thousands of billed reads a step, and
 * more each day. Versions never change, so a note can't go stale, and a note lost
 * when two jobs write at once is read again from its manifest.
 */
export const NOTES_KEY = "state/manifest-notes.json";
/** Fewer new notes than this are left for a later process to save: a few reads cost less than writing the whole file on every publish. */
export const NOTES_SAVE_AT = 50;
const noted = new WeakMap<Store, { notes: Map<string, Note>; unsaved: number }>();

async function notesOf(store: Store, rels: string[]): Promise<Map<string, Note>> {
  let n = noted.get(store);
  if (!n) {
    const saved = await readSmall(store, NOTES_KEY);
    let had: Record<string, Note> = {};
    try {
      had = dec<Record<string, Note>>(saved) ?? {};
    } catch {
      console.warn(`${NOTES_KEY} can't be read; starting it again from the manifests`);
    }
    noted.set(store, (n = { notes: new Map(Object.entries(had)), unsaved: 0 }));
  }
  const { notes } = n;
  const fresh = rels.filter((rel) => !notes.has(rel));
  await pool(fresh, async (rel) => {
    const m = await manifestAt(store, rel);
    if (!m) return;
    notes.set(rel, { refreshed_at: m.refreshed_at, changes: m.changes });
    n.unsaved++;
  });
  if (n.unsaved >= NOTES_SAVE_AT) {
    await store.put(NOTES_KEY, enc(Object.fromEntries(notes)), "application/json");
    n.unsaved = 0;
  }
  return notes;
}

/** The root and the changelog are rebuilt from every dataset manifest, so a cancelled rebuild is fixed by the next. */
export async function rebuildRoot(store: Store) {
  const controls = (await store.list("control/")).filter((k) => k.endsWith(".json"));
  const datasets: Record<string, RootManifest["datasets"][string]> = {};
  const log: ChangelogEntry[] = [];
  const cs = await pool(controls, async (key) => [key.replace(/^control\//, "").replace(/\.json$/, ""), dec<Control>(await readSmall(store, key))] as const);
  const ms = await notesOf(store, cs.flatMap(([d, c]) => (c ? c.history.map((v) => manifestRel(d, v)) : [])));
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
  const releases = dec<ChangelogEntry[]>(await readSmall(store, PUB + "releases.json")) ?? [];
  const root = decodeRoot({ schema_version: MANIFEST_SCHEMA_VERSION, generated_at: new Date().toISOString(), datasets });
  await store.put(PUB + "manifest.json", JSON.stringify(root, null, 1), "application/json");
  const all = [...log, ...releases].sort((a, b) => b.at.localeCompare(a.at));
  await store.put(PUB + "changelog.json", JSON.stringify(all, null, 1), "application/json");
  return root;
}
