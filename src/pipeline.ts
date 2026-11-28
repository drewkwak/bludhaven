import { Effect } from "effect";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "./config";
import { Duck, q } from "./duck";
import { PipelineError } from "./errors";
import type { Source, SourceMeta } from "./source";
import { monthsFrom, normTs } from "./source";
import type { Store } from "./store";

export interface PartRef { path: string; rows: number; bytes: number }
export interface Manifest {
  dataset: string;
  version: string;
  published_at: string;
  previous: string | null;
  /** max(:updated_at) of rows already applied; the next pull starts here minus overlap. */
  watermark: string | null;
  source: Partial<SourceMeta> & { maxUpdatedAt?: string | null };
  rows: number;
  parts: Record<string, PartRef>; // keyed by created_date month, YYYY-MM
  index: PartRef; // (unique_key, month) for every row: finds which partitions a change touches
  change: { kind: string; upserts: number; deletes: number; months_rewritten: number; note?: string };
  rolled_back_from?: string;
}

export interface Deps { cfg: Config; source: Source; store: Store; duck: Duck }

/** Phase timer; results go into the run report. */
export class Timer {
  readonly t0 = performance.now();
  readonly phases: Record<string, number> = {};
  time<A, E, R>(name: string, eff: Effect.Effect<A, E, R>) {
    return Effect.suspend(() => {
      const s = performance.now();
      return eff.pipe(Effect.ensuring(Effect.sync(() => { this.phases[name] = Math.round(performance.now() - s); })));
    });
  }
  total() { return Math.round(performance.now() - this.t0); }
}

const TS_COLS = new Set(["created_date", "closed_date", "due_date", "resolution_action_updated_date"]);
const NUM_COLS = new Set(["latitude", "longitude", "x_coordinate_state_plane", "y_coordinate_state_plane"]);

let vseq = 0;
/** Sortable, unique: 20261128T174335123Z-r<run>-<n>. GC relies on lexical order. */
const newVersion = () =>
  new Date().toISOString().replace(/[-:.]/g, "") + (process.env.GITHUB_RUN_ID ? `-r${process.env.GITHUB_RUN_ID}` : `-p${process.pid}`) + `-${String(vseq++).padStart(3, "0")}`;

const hashFile = (path: string) =>
  Effect.promise(async () => {
    const h = new Bun.CryptoHasher("sha256");
    h.update(await Bun.file(path).arrayBuffer());
    return h.digest("hex").slice(0, 20);
  });

const parquet = `(FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 122880)`;

export const makePipeline = ({ cfg, source, store, duck }: Deps) => {
  const P = (k: string) => cfg.prefix + k;
  const work = (...p: string[]) => join(cfg.workDir, ...p);
  mkdirSync(work("tmp"), { recursive: true });

  const readCurrent = store.getText(P("manifest.json")).pipe(Effect.map((t) => (t ? (JSON.parse(t) as Manifest) : null)));
  const readVersion = (v: string) => store.getText(P(`manifests/${v}.json`)).pipe(Effect.map((t) => (t ? (JSON.parse(t) as Manifest) : null)));

  /** Raw Socrata CSV pages -> typed table `name` (one row per unique_key, latest :updated_at wins). */
  const loadCsv = (d: Duck, files: string[], name: string) =>
    Effect.gen(function* () {
      const nonEmpty = files.filter((f) => statSync(f).size > 0);
      const list = `[${nonEmpty.map(q).join(",")}]`;
      yield* d.run(`CREATE OR REPLACE TEMP TABLE ${name}_raw AS SELECT * FROM read_csv(${list}, header=true, all_varchar=true, union_by_name=true, max_line_size=20000000, strict_mode=false)`);
      const cols = (yield* d.all<{ column_name: string }>(`DESCRIBE ${name}_raw`)).map((c) => c.column_name);
      const sel = cols.flatMap((c) => {
        const id = `"${c.replaceAll('"', '""')}"`;
        if (c.startsWith(":@")) return []; // portal-computed region ids; dropped
        if (c === ":id") return [`${id} AS _sid`];
        if (c === ":updated_at") return [`CAST(replace(${id}, 'Z', '') AS TIMESTAMP) AS _updated_at`];
        if (TS_COLS.has(c)) return [`TRY_CAST(${id} AS TIMESTAMP) AS ${id}`];
        if (NUM_COLS.has(c)) return [`TRY_CAST(${id} AS DOUBLE) AS ${id}`];
        return [id];
      });
      yield* d.run(`CREATE OR REPLACE TEMP TABLE ${name} AS
        SELECT ${sel.join(", ")}, strftime(TRY_CAST(created_date AS TIMESTAMP), '%Y-%m') AS month
        FROM ${name}_raw WHERE unique_key IS NOT NULL
        QUALIFY row_number() OVER (PARTITION BY unique_key ORDER BY "_updated_at" DESC) = 1`);
      yield* d.run(`DROP TABLE ${name}_raw`);
      return (yield* d.one<{ n: number }>(`SELECT count(*)::INT n FROM ${name}`)).n;
    });

  const writePart = (d: Duck, selectSql: string, month: string) =>
    Effect.gen(function* () {
      const tmp = work("tmp", `part-${month}-${Math.random().toString(36).slice(2)}.parquet`);
      yield* d.run(`COPY (${selectSql}) TO ${q(tmp)} ${parquet}`);
      const rows = (yield* d.one<{ n: number }>(`SELECT count(*)::INT n FROM read_parquet(${q(tmp)})`)).n;
      const h = yield* hashFile(tmp);
      return { tmp, rows, bytes: statSync(tmp).size, key: P(`parts/${month}/${h}.parquet`) };
    });

  /** Writes new objects, then swaps the pointer. Readers only ever follow manifest.json. */
  const publish = (m: Manifest, files: { key: string; tmp: string }[]) =>
    Effect.gen(function* () {
      for (const f of files) {
        if (!(yield* store.exists(f.key))) yield* store.putFile(f.key, f.tmp);
        rmSync(f.tmp, { force: true });
      }
      yield* store.putText(P(`manifests/${m.version}.json`), JSON.stringify(m, null, 1));
      yield* store.putText(P("manifest.json"), JSON.stringify(m, null, 1)); // the atomic swap
      return m;
    });

  /** Keep the newest N versions (plus whatever is current); delete unreferenced objects. */
  const gc = Effect.gen(function* () {
    const cur = yield* readCurrent;
    const keys = (yield* store.list(P("manifests/"))).sort();
    const keep = new Set(keys.slice(-cfg.keepVersions));
    if (cur) keep.add(P(`manifests/${cur.version}.json`));
    const live = new Set<string>();
    for (const k of keys) {
      if (!keep.has(k)) { yield* store.remove(k); continue; }
      const m = JSON.parse((yield* store.getText(k)) ?? "null") as Manifest | null;
      if (!m) continue;
      Object.values(m.parts).forEach((p) => live.add(p.path));
      live.add(m.index.path);
    }
    let removed = 0;
    for (const k of [...(yield* store.list(P("parts/"))), ...(yield* store.list(P("index/")))]) {
      if (!live.has(k)) { yield* store.remove(k); removed++; }
    }
    return { versions_kept: keep.size, objects_removed: removed };
  });

  /**
   * Apply upserts (table `up`, may be absent) and deletes (table `del(unique_key)`, may be absent)
   * to the current version. Only partitions holding a changed key are rewritten.
   */
  const applyChange = (cur: Manifest, up: string | null, del: string | null) =>
    Effect.gen(function* () {
      const d = duck;
      const idx = yield* store.materialize(cur.index.path);
      const keySrc = [up && `SELECT unique_key FROM ${up}`, del && `SELECT unique_key FROM ${del}`].filter(Boolean).join(" UNION ");
      yield* d.run(`CREATE OR REPLACE TEMP TABLE chg AS ${keySrc}`);
      yield* d.run(`CREATE OR REPLACE TEMP TABLE affected AS
        SELECT DISTINCT i.month FROM read_parquet(${q(idx)}) i SEMI JOIN chg c ON i.unique_key = c.unique_key
        ${up ? `UNION SELECT DISTINCT month FROM ${up} WHERE month IS NOT NULL` : ""}`);
      const months = (yield* d.all<{ month: string }>(`SELECT month FROM affected ORDER BY 1`)).map((r) => r.month);
      const parts = { ...cur.parts };
      const files: { key: string; tmp: string }[] = [];
      for (const m of months) {
        const old = cur.parts[m] ? yield* store.materialize(cur.parts[m].path) : null;
        const pieces = [
          old && `SELECT * FROM read_parquet(${q(old)}) WHERE unique_key NOT IN (SELECT unique_key FROM chg)`,
          up && `SELECT * EXCLUDE (month) FROM ${up} WHERE month = ${q(m)}`,
        ].filter(Boolean);
        const w = yield* writePart(d, `SELECT * FROM (${pieces.join(" UNION ALL BY NAME ")}) ORDER BY created_date, unique_key`, m);
        if (w.rows === 0) { delete parts[m]; rmSync(w.tmp, { force: true }); continue; }
        parts[m] = { path: w.key, rows: w.rows, bytes: w.bytes };
        files.push(w);
      }
      const idxTmp = work("tmp", `index-${Date.now()}.parquet`);
      yield* d.run(`COPY (
        SELECT unique_key, month FROM read_parquet(${q(idx)}) WHERE unique_key NOT IN (SELECT unique_key FROM chg)
        ${up ? `UNION ALL SELECT unique_key, month FROM ${up} WHERE month IS NOT NULL` : ""}
        ORDER BY month, unique_key) TO ${q(idxTmp)} ${parquet}`);
      const idxRows = (yield* d.one<{ n: number }>(`SELECT count(*)::INT n FROM read_parquet(${q(idxTmp)})`)).n;
      const ih = yield* hashFile(idxTmp);
      const index = { path: P(`index/${ih}.parquet`), rows: idxRows, bytes: statSync(idxTmp).size };
      files.push({ key: index.path, tmp: idxTmp });
      const rows = Object.values(parts).reduce((a, p) => a + p.rows, 0);
      return { parts, index, files, months, rows };
    });

  const finish = (t: Timer, report: Record<string, unknown>) => ({
    ...report,
    total_ms: t.total(),
    phases_ms: t.phases,
    http: { ...source.stats },
  });

  /** Initial load: one partition per created_date month, pulled concurrently. */
  const backfill = (t: Timer, meta: SourceMeta, maxUpd: string | null) =>
    Effect.gen(function* () {
      const months = monthsFrom(cfg.start);
      const results = yield* t.time("backfill_months", Effect.forEach(months, (m) =>
        Effect.gen(function* () {
          const s = performance.now();
          const files = yield* source.pullMonth(m, work("csv"));
          const dl = performance.now() - s;
          const d = yield* duck.fork();
          const tbl = `bf_${m.replace("-", "_")}`;
          const n = yield* loadCsv(d, files, tbl);
          files.forEach((f) => rmSync(f, { force: true }));
          const w = n > 0 ? yield* writePart(d, `SELECT * EXCLUDE (month) FROM ${tbl} ORDER BY created_date, unique_key`, m) : null;
          yield* d.run(`DROP TABLE ${tbl}`);
          yield* d.close();
          yield* Effect.log(`month ${m}: ${n} rows, download ${Math.round(dl / 1000)}s, total ${Math.round((performance.now() - s) / 1000)}s`);
          return { m, w };
        }), { concurrency: cfg.backfillConcurrency }));
      const parts: Record<string, PartRef> = {};
      const files: { key: string; tmp: string }[] = [];
      for (const { m, w } of results) if (w) { parts[m] = { path: w.key, rows: w.rows, bytes: w.bytes }; files.push(w); }
      const idxTmp = work("tmp", `index-${Date.now()}.parquet`);
      const list = `[${files.map((f) => q(f.tmp)).join(",")}]`;
      yield* t.time("index", duck.run(`COPY (SELECT unique_key, regexp_extract(filename, 'part-(\\d{4}-\\d{2})-', 1) AS month FROM read_parquet(${list}, filename=true) ORDER BY month, unique_key) TO ${q(idxTmp)} ${parquet}`));
      const idxRows = (yield* duck.one<{ n: number }>(`SELECT count(*)::INT n FROM read_parquet(${q(idxTmp)})`)).n;
      const index = { path: P(`index/${yield* hashFile(idxTmp)}.parquet`), rows: idxRows, bytes: statSync(idxTmp).size };
      files.push({ key: index.path, tmp: idxTmp });
      const rows = Object.values(parts).reduce((a, p) => a + p.rows, 0);
      const m: Manifest = {
        dataset: cfg.dataset, version: newVersion(), published_at: new Date().toISOString(), previous: null,
        // Watermark is taken BEFORE the pull: anything updated during the backfill is re-pulled next run.
        watermark: maxUpd, source: { ...meta, maxUpdatedAt: maxUpd }, rows, parts, index,
        change: { kind: "backfill", upserts: rows, deletes: 0, months_rewritten: Object.keys(parts).length },
      };
      yield* t.time("publish", publish(m, files));
      return m;
    });

  const minus = (ts: string, minutes: number) => normTs(new Date(new Date(ts + "Z").getTime() - minutes * 60_000).toISOString())!;

  /** The scheduled job. `replayHours` rewinds the watermark to time a realistic daily delta. */
  const sync = (opts: { replayHours?: number } = {}) =>
    Effect.gen(function* () {
      const t = new Timer();
      const cur = yield* t.time("read_manifest", readCurrent);
      // Fast gate: the portal's own rowsUpdatedAt (one small metadata GET). Only when it moved
      // do we pay for max(:updated_at), which is a scan on Socrata's side (10-80 s observed).
      const meta = yield* t.time("metadata", source.metadata);
      if (cur && !opts.replayHours && meta.rowsUpdatedAt && cur.source.rowsUpdatedAt && meta.rowsUpdatedAt <= cur.source.rowsUpdatedAt) {
        return finish(t, { result: "no-change", gate: "rowsUpdatedAt", version: cur.version, freshness: { rowsUpdatedAt: meta.rowsUpdatedAt, published_rowsUpdatedAt: cur.source.rowsUpdatedAt, watermark: cur.watermark } });
      }
      const maxUpd = yield* t.time("max_updated_at", source.maxUpdatedAt);
      const fresh = { rowsUpdatedAt: meta.rowsUpdatedAt, dataUpdatedAt: meta.dataUpdatedAt, maxUpdatedAt: maxUpd, watermark: cur?.watermark ?? null };
      if (!cur) {
        const m = yield* backfill(t, meta, maxUpd);
        return finish(t, { result: "backfill", version: m.version, rows: m.rows, parts: Object.keys(m.parts).length, freshness: fresh, gc: yield* t.time("gc", gc) });
      }
      const since = opts.replayHours ? minus(maxUpd ?? cur.watermark!, opts.replayHours * 60) : minus(cur.watermark!, cfg.overlapMinutes);
      if (!opts.replayHours && maxUpd && cur.watermark && maxUpd <= cur.watermark) {
        // metadata moved but no row we keep did: record the new rowsUpdatedAt so the fast gate holds next time
        const m: Manifest = { ...cur, version: newVersion(), published_at: new Date().toISOString(), previous: cur.version, source: { ...meta, maxUpdatedAt: maxUpd }, rolled_back_from: undefined, change: { kind: "metadata-only", upserts: 0, deletes: 0, months_rewritten: 0 } };
        yield* publish(m, []);
        return finish(t, { result: "no-change", gate: "max_updated_at", version: m.version, freshness: fresh });
      }
      const files = yield* t.time("pull_delta", source.pullUpdatedSince(since, work("csv")));
      const n = yield* t.time("load_delta", loadCsv(duck, files, "delta"));
      files.forEach((f) => rmSync(f, { force: true }));
      const wm = (yield* duck.one<{ w: string | null }>(`SELECT strftime(max(_updated_at), '%Y-%m-%dT%H:%M:%S.%g') w FROM delta`)).w;
      const r = yield* t.time("apply", applyChange(cur, "delta", null));
      const m: Manifest = {
        dataset: cfg.dataset, version: newVersion(), published_at: new Date().toISOString(), previous: cur.version,
        watermark: [wm, cur.watermark].filter(Boolean).sort().at(-1) ?? null,
        source: { ...meta, maxUpdatedAt: maxUpd }, rows: r.rows, parts: r.parts, index: r.index,
        change: { kind: opts.replayHours ? `incremental-replay-${opts.replayHours}h` : "incremental", upserts: n, deletes: 0, months_rewritten: r.months.length },
      };
      yield* t.time("publish", publish(m, r.files));
      const g = yield* t.time("gc", gc);
      return finish(t, { result: "published", version: m.version, previous: cur.version, since, delta_rows: n, months_rewritten: r.months.length, rows: m.rows, freshness: fresh, gc: g });
    });

  /** Cheap gate for the workflow: does upstream have anything past our watermark? */
  const precheck = Effect.gen(function* () {
    const t = new Timer();
    const cur = yield* readCurrent;
    const maxUpd = yield* source.maxUpdatedAt;
    const changed = !cur || !cur.watermark || !maxUpd || maxUpd > cur.watermark;
    return finish(t, { result: changed ? "changed" : "no-change", changed, watermark: cur?.watermark ?? null, maxUpdatedAt: maxUpd, version: cur?.version ?? null });
  });

  /**
   * Weekly: find rows we hold that upstream no longer has. Compare per-month counts, then
   * diff keys for mismatched months plus the latest two (where new rows can mask deletes).
   */
  const checkDeleted = (opts: { full?: boolean } = {}) =>
    Effect.gen(function* () {
      const t = new Timer();
      const cur = yield* readCurrent;
      if (!cur) return yield* Effect.fail(new PipelineError({ message: "no current version" }));
      const up = yield* t.time("upstream_counts", source.countsByMonth);
      const months = Object.keys(cur.parts).sort();
      const mismatched = months.filter((m) => (up[m] ?? 0) !== cur.parts[m]!.rows);
      const suspect = opts.full ? months : [...new Set([...mismatched, ...months.slice(-2)])].sort();
      let missing = 0;
      const gone = yield* t.time("key_diff", Effect.forEach(suspect, (m) =>
        Effect.gen(function* () {
          const f = yield* source.keysForMonth(m, work("csv"));
          const local = yield* store.materialize(cur.parts[m]!.path);
          const d = yield* duck.fork();
          const tb = `upk_${m.replace("-", "_")}`;
          yield* d.run(`CREATE OR REPLACE TEMP TABLE ${tb} AS SELECT DISTINCT unique_key FROM read_csv(${q(f)}, header=true, all_varchar=true)`);
          const g = yield* d.all<{ unique_key: string }>(`SELECT unique_key FROM read_parquet(${q(local)}) ANTI JOIN ${tb} USING (unique_key)`);
          missing += (yield* d.one<{ n: number }>(`SELECT count(*)::INT n FROM ${tb} ANTI JOIN read_parquet(${q(local)}) USING (unique_key)`)).n;
          yield* d.run(`DROP TABLE ${tb}`);
          yield* d.close();
          rmSync(f, { force: true });
          return g.map((x) => ({ unique_key: x.unique_key, month: m }));
        }), { concurrency: 4 }).pipe(Effect.map((x) => x.flat())));
      const base = {
        months: months.length, count_mismatches: mismatched.map((m) => ({ month: m, local: cur.parts[m]!.rows, upstream: up[m] ?? 0 })),
        months_key_diffed: suspect.length, deleted_upstream: gone.length, deleted_sample: gone.slice(0, 20),
        // rows upstream we lack: normally rows created/updated after our watermark (next sync gets them)
        upstream_only_rows: missing,
      };
      if (gone.length === 0) return finish(t, { result: "clean", version: cur.version, ...base });
      yield* duck.run(`CREATE OR REPLACE TEMP TABLE del AS SELECT * FROM (VALUES ${gone.map((g) => `(${q(g.unique_key)})`).join(",")}) v(unique_key)`);
      const r = yield* t.time("apply", applyChange(cur, null, "del"));
      const m: Manifest = {
        ...cur, version: newVersion(), published_at: new Date().toISOString(), previous: cur.version,
        rows: r.rows, parts: r.parts, index: r.index, rolled_back_from: undefined,
        change: { kind: "deleted-check", upserts: 0, deletes: gone.length, months_rewritten: r.months.length },
      };
      yield* store.putText(P(`deleted/${m.version}.json`), JSON.stringify(gone));
      yield* t.time("publish", publish(m, r.files));
      return finish(t, { result: "removed", version: m.version, previous: cur.version, ...base });
    });

  /** Test hook: add a row upstream never had, as if upstream deleted it after we synced it. */
  const plantDeleted = (month?: string) =>
    Effect.gen(function* () {
      const t = new Timer();
      const cur = yield* readCurrent;
      if (!cur) return yield* Effect.fail(new PipelineError({ message: "no current version" }));
      const m = month ?? Object.keys(cur.parts).sort()[Math.floor(Object.keys(cur.parts).length / 2)]!;
      const src = yield* store.materialize(cur.parts[m]!.path);
      const key = `SPIKEC${Date.now()}`;
      yield* duck.run(`CREATE OR REPLACE TEMP TABLE plant AS SELECT * REPLACE (${q(key)} AS unique_key), ${q(m)} AS month FROM read_parquet(${q(src)}) LIMIT 1`);
      const r = yield* applyChange(cur, "plant", null);
      const nm: Manifest = {
        ...cur, version: newVersion(), published_at: new Date().toISOString(), previous: cur.version,
        rows: r.rows, parts: r.parts, index: r.index, rolled_back_from: undefined,
        change: { kind: "plant-deleted", upserts: 1, deletes: 0, months_rewritten: r.months.length, note: key },
      };
      yield* publish(nm, r.files);
      return finish(t, { result: "planted", planted_key: key, month: m, version: nm.version, rows: nm.rows });
    });

  /** Point manifest.json back at an earlier version. One small atomic put; no data moves. */
  const rollback = (to?: string, undo = false) =>
    Effect.gen(function* () {
      const t = new Timer();
      const cur = yield* readCurrent;
      if (!cur) return yield* Effect.fail(new PipelineError({ message: "no current version" }));
      const target = undo ? cur.rolled_back_from : (to ?? cur.previous);
      if (!target) return yield* Effect.fail(new PipelineError({ message: "no previous version" }));
      const m = yield* readVersion(target);
      if (!m) return yield* Effect.fail(new PipelineError({ message: `version ${target} not kept` }));
      for (const k of [...Object.values(m.parts).map((p) => p.path), m.index.path]) {
        if (!(yield* store.exists(k))) return yield* Effect.fail(new PipelineError({ message: `missing object ${k}` }));
      }
      yield* store.putText(P("manifest.json"), JSON.stringify({ ...m, rolled_back_from: cur.version }, null, 1));
      return finish(t, { result: "rolled-back", from: cur.version, to: m.version, rows_before: cur.rows, rows_after: m.rows, watermark_after: m.watermark });
    });

  /** Read the current version the way a consumer would and check it against its manifest. */
  const verify = Effect.gen(function* () {
    const t = new Timer();
    const cur = yield* readCurrent;
    if (!cur) return yield* Effect.fail(new PipelineError({ message: "no current version" }));
    const paths: string[] = [];
    for (const p of Object.values(cur.parts)) paths.push(yield* store.materialize(p.path));
    const r = yield* duck.one<{ n: number; k: number; mx: string }>(`SELECT count(*)::BIGINT::INT n, count(DISTINCT unique_key)::INT k, strftime(max(_updated_at), '%Y-%m-%dT%H:%M:%S.%g') mx FROM read_parquet([${paths.map(q).join(",")}], union_by_name=true)`);
    const ok = r.n === cur.rows && r.k === cur.rows && r.n === cur.index.rows;
    return finish(t, { result: ok ? "ok" : "MISMATCH", version: cur.version, manifest_rows: cur.rows, parquet_rows: r.n, distinct_keys: r.k, index_rows: cur.index.rows, max_updated_at: r.mx, watermark: cur.watermark, bytes: Object.values(cur.parts).reduce((a, p) => a + p.bytes, 0) });
  });

  const history = Effect.gen(function* () {
    const keys = (yield* store.list(P("manifests/"))).sort();
    const cur = yield* readCurrent;
    const out = [];
    for (const k of keys) {
      const m = JSON.parse((yield* store.getText(k))!) as Manifest;
      out.push({ version: m.version, kind: m.change.kind, rows: m.rows, watermark: m.watermark, current: m.version === cur?.version });
    }
    return out;
  });

  return { readCurrent, readVersion, sync, precheck, checkDeleted, plantDeleted, rollback, verify, history, gc };
};
