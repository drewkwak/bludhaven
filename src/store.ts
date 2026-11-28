import { Effect } from "effect";
import { S3Client } from "bun";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, copyFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { StoreError } from "./errors";
import type { Config } from "./config";

/**
 * Object store with R2 semantics: whole-object puts, a single-object put is atomic,
 * no rename. The current-version pointer (manifest.json) is the only mutable key;
 * everything else is written once under a content-addressed or versioned key.
 */
export interface Store {
  readonly kind: "local" | "r2";
  getText(key: string): Effect.Effect<string | null, StoreError>;
  putText(key: string, body: string): Effect.Effect<void, StoreError>;
  putFile(key: string, path: string): Effect.Effect<void, StoreError>;
  exists(key: string): Effect.Effect<boolean, StoreError>;
  list(prefix: string): Effect.Effect<string[], StoreError>;
  remove(key: string): Effect.Effect<void, StoreError>;
  /** A local path holding the object (downloads into the work cache for R2). */
  materialize(key: string): Effect.Effect<string, StoreError>;
}

const attempt = <A>(f: () => A | Promise<A>, what: string) =>
  Effect.tryPromise({ try: async () => f(), catch: (e) => new StoreError({ message: `${what}: ${String(e)}` }) });

export const makeLocalStore = (root: string): Store => {
  const p = (k: string) => join(root, k);
  let tmpSeq = 0;
  const atomic = (k: string, write: (tmp: string) => void | Promise<unknown>) =>
    attempt(async () => {
      const dest = p(k);
      mkdirSync(dirname(dest), { recursive: true });
      const tmp = `${dest}.tmp-${process.pid}-${tmpSeq++}`;
      await write(tmp);
      renameSync(tmp, dest); // atomic on POSIX: readers see old or new, never partial
    }, `put ${k}`);
  const walk = (dir: string): string[] =>
    !existsSync(dir) ? [] : readdirSync(dir).flatMap((n) => {
      const f = join(dir, n);
      return statSync(f).isDirectory() ? walk(f) : [f];
    });
  return {
    kind: "local",
    getText: (k) => attempt(async () => (existsSync(p(k)) ? await Bun.file(p(k)).text() : null), `get ${k}`),
    putText: (k, body) => atomic(k, (tmp) => Bun.write(tmp, body)),
    putFile: (k, path) => atomic(k, (tmp) => copyFileSync(path, tmp)),
    exists: (k) => attempt(() => existsSync(p(k)), `exists ${k}`),
    list: (prefix) => attempt(() => walk(p(prefix)).filter((f) => !f.includes(".tmp-")).map((f) => relative(root, f)), `list ${prefix}`),
    remove: (k) => attempt(() => rmSync(p(k), { force: true }), `rm ${k}`),
    materialize: (k) => attempt(() => { if (!existsSync(p(k))) throw new Error("missing"); return p(k); }, `materialize ${k}`),
  };
};

export const makeR2Store = (r2: NonNullable<Config["r2"]>, cacheDir: string): Store => {
  const s3 = new S3Client({ accessKeyId: r2.accessKeyId, secretAccessKey: r2.secretAccessKey, endpoint: r2.endpoint, bucket: r2.bucket, region: "auto" });
  return {
    kind: "r2",
    getText: (k) => attempt(async () => ((await s3.file(k).exists()) ? await s3.file(k).text() : null), `get ${k}`),
    putText: (k, body) => attempt(() => s3.write(k, body, { type: "application/json" }).then(() => undefined), `put ${k}`),
    putFile: (k, path) => attempt(() => s3.write(k, Bun.file(path)).then(() => undefined), `put ${k}`),
    exists: (k) => attempt(() => s3.file(k).exists(), `exists ${k}`),
    list: (prefix) =>
      attempt(async () => {
        const out: string[] = [];
        let token: string | undefined;
        do {
          const r = await s3.list({ prefix, continuationToken: token, maxKeys: 1000 });
          for (const o of r.contents ?? []) out.push(o.key);
          token = r.isTruncated ? r.nextContinuationToken : undefined;
        } while (token);
        return out;
      }, `list ${prefix}`),
    remove: (k) => attempt(() => s3.delete(k), `rm ${k}`),
    materialize: (k) =>
      attempt(async () => {
        const local = join(cacheDir, k);
        if (!existsSync(local)) {
          mkdirSync(dirname(local), { recursive: true });
          await Bun.write(local + ".part", s3.file(k));
          renameSync(local + ".part", local);
        }
        return local;
      }, `materialize ${k}`),
  };
};

export const makeStore = (cfg: Config): Store =>
  cfg.r2 ? makeR2Store(cfg.r2, join(cfg.workDir, "r2-cache")) : makeLocalStore(cfg.storeDir);
