// Where published files go. LocalStore is the local stand-in for the R2 bucket (same keys),
// R2Store talks to R2 through its S3 API with Bun's built-in client.
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { S3Client } from "bun";

export interface Store {
  put(key: string, body: Uint8Array | string, contentType?: string): Promise<void>;
  get(key: string): Promise<Uint8Array | undefined>;
  exists(key: string): Promise<boolean>;
  list(prefix: string): Promise<string[]>;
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
  async delete(key: string) {
    await rm(join(this.root, key), { force: true });
  }
}

export class R2Store implements Store {
  private s3: S3Client;
  constructor(o: { endpoint: string; accessKeyId: string; secretAccessKey: string; bucket: string }) {
    this.s3 = new S3Client(o);
  }
  async put(key: string, body: Uint8Array | string, contentType?: string) {
    await this.s3.write(key, body, contentType ? { type: contentType } : {});
  }
  async get(key: string) {
    const f = this.s3.file(key);
    return (await f.exists()) ? new Uint8Array(await f.arrayBuffer()) : undefined;
  }
  exists(key: string) {
    return this.s3.file(key).exists();
  }
  async list(prefix: string) {
    const r = await this.s3.list({ prefix });
    return (r.contents ?? []).map((c) => c.key);
  }
  async delete(key: string) {
    await this.s3.file(key).delete();
  }
}
