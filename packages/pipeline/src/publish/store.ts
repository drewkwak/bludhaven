// Where published files go. LocalStore is the local stand-in for the R2 bucket (same keys),
// R2Store talks to R2 through its S3 API with Bun's built-in client.
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { S3Client } from "bun";

export interface Store {
  put(key: string, body: Uint8Array | string, contentType?: string): Promise<void>;
  get(key: string): Promise<Uint8Array | undefined>;
  exists(key: string): Promise<boolean>;
  list(prefix: string): Promise<string[]>;
  /** The keys under a prefix and when each was last written (ms). */
  modified(prefix: string): Promise<Map<string, number>>;
  /** Remove one key; a missing key is not an error. */
  delete(key: string): Promise<void>;
}

export class LocalStore implements Store {
  constructor(readonly root: string) {}
  async put(key: string, body: Uint8Array | string) {
    const p = join(this.root, key);
    await mkdir(dirname(p), { recursive: true });
    // Write then rename, so a reader never sees half a file.
    const tmp = `${p}.tmp-${process.pid}`;
    await Bun.write(tmp, body);
    await rename(tmp, p);
  }
  async get(key: string) {
    const f = Bun.file(join(this.root, key));
    return (await f.exists()) ? new Uint8Array(await f.arrayBuffer()) : undefined;
  }
  exists(key: string) {
    return Bun.file(join(this.root, key)).exists();
  }
  async list(prefix: string) {
    const dir = join(this.root, prefix);
    try {
      const names = await readdir(dir, { recursive: true });
      return names.map((n) => join(prefix, n));
    } catch {
      return [];
    }
  }
  async modified(prefix: string) {
    const at = async (k: string) => [k, (await stat(join(this.root, k))).mtimeMs] as const;
    return new Map(await Promise.all((await this.list(prefix)).map(at)));
  }
  async delete(key: string) {
    await rm(join(this.root, key), { force: true });
  }
}

/**
 * R2's "reduce your concurrent request rate" (two publishes writing the root at once), 5xx, or a dropped
 * or refused connection. A refused connection on a read failed two refresh steps on Nov 30 (run 46477292479);
 * on Dec 1 (run 46634936647) Bun's S3 client reported a closed connection as ConnectionClosed and another
 * drop as UnknownError, both with the same generic message. On Dec 22 (run 51043712598) one upload that
 * ended in Timeout failed the open violations, and with them the day's refresh.
 */
export function transient(e: unknown): boolean {
  const o = e as { code?: string; name?: string; message?: string };
  const text = `${o?.code ?? ""} ${o?.name ?? ""} ${o?.message ?? String(e)}`;
  return /ServiceUnavailable|SlowDown|InternalError|ECONNRESET|ECONNREFUSED|ConnectionRefused|ConnectionClosed|UnknownError|socket connection was closed|no answer in|Timeout|ETIMEDOUT|timed out|\b50[0-4]\b|concurrent request rate/i.test(text);
}

/**
 * Runs fn, trying again on a transient error with growing waits. broadband's publish failed on
 * Nov 30 (run 46500777502) when a refresh was writing the same root manifest.
 */
export async function retryTransient<T>(fn: () => Promise<T>, what: string, waits = [1000, 3000, 9000, 20000], sleep = Bun.sleep): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= waits.length || !transient(e)) throw e;
      console.error(`${what}: ${e instanceof Error ? e.message : String(e)}; trying again`);
      await sleep(waits[i]!);
    }
  }
}

/**
 * fn, or an error that counts as transient when it hasn't answered in time. On Dec 21 (run 50896433863)
 * one manifest read never answered, and the job waited on it until its limit. This timer is our own, so
 * it also ends a wait that the client's own timeout doesn't.
 */
export async function within<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([fn(), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Limits on one try: for a file's bytes (the largest are a few hundred MB), and for a request without any. */
const BYTES_MS = 600_000;
const ASK_MS = 120_000;
const tried = <T>(ms: number, fn: () => Promise<T>, what: string) => retryTransient(() => within(ms, fn), what);

export class R2Store implements Store {
  private s3: S3Client;
  constructor(o: { endpoint: string; accessKeyId: string; secretAccessKey: string; bucket: string }) {
    this.s3 = new S3Client(o);
  }
  async put(key: string, body: Uint8Array | string, contentType?: string) {
    await tried(BYTES_MS, () => this.s3.write(key, body, contentType ? { type: contentType } : {}), key);
  }
  async get(key: string) {
    // One request, not an exists() first: R2 bills both, and a root rebuild reads thousands of files.
    return tried(BYTES_MS, async () => {
      try {
        return new Uint8Array(await this.s3.file(key).arrayBuffer());
      } catch (e) {
        if (e instanceof Error && "code" in e && e.code === "NoSuchKey") return undefined;
        throw e;
      }
    }, key);
  }
  exists(key: string) {
    return tried(ASK_MS, () => this.s3.file(key).exists(), key);
  }
  // S3 lists return at most 1,000 keys a page: follow the continuation token to the end, or a set
  // with more files than that would look partly missing to anything comparing listings.
  async modified(prefix: string) {
    const keys = new Map<string, number>();
    let continuationToken: string | undefined;
    do {
      const r = await tried(ASK_MS, () => this.s3.list({ prefix, ...(continuationToken ? { continuationToken } : {}) }), prefix);
      // A key with no date counts as just written, so it is read rather than missed.
      for (const c of r.contents ?? []) keys.set(c.key, c.lastModified ? Date.parse(c.lastModified) : Date.now());
      continuationToken = r.isTruncated ? r.nextContinuationToken : undefined;
    } while (continuationToken);
    return keys;
  }
  async list(prefix: string) {
    return [...(await this.modified(prefix)).keys()];
  }
  async delete(key: string) {
    await tried(ASK_MS, () => this.s3.file(key).delete(), key);
  }
}
