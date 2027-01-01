// Server-side reads of published files: the R2 binding in production, or PUB_ORIGIN (the dev
// server, which serves the local bucket) in development.
import * as workers from "cloudflare:workers";
import { decodeRoot, type RootManifest } from "@bludhaven/schema";
import { edgeHit, keptHit, timedRead } from "./timing.server";

/**
 * A published path whose content never changes: hashed file names and the versioned folders.
 * Browsers keep these for a year (server.ts servePub); the server keeps them in this data center's cache.
 */
export function immutablePub(path: string) {
  return /\.[0-9a-f]{8}\.[a-z]+$/.test(path) || /^(manifests|profiles|buildings|owners)\//.test(path);
}
/**
 * Also kept by the server: files under a folder named by its content or its build (hpdopen/bf41058a/…,
 * sets/schools/areas.1a2b3c4d/…, landlords/v-2026-12-31-mybm1zp4/…). A new build is a new folder.
 */
const keepable = (path: string) => immutablePub(path) || /\/(?:[a-z]+\.)?[0-9a-f]{8,}\//.test(path) || /\/v-\d{4}-\d{2}-\d{2}-[0-9a-z]+\//.test(path);

/** This deployment's own origin, for cache keys (the data center cache is per zone). Set per request. */
let origin = "";
export function setPubOrigin(o: string) {
  origin = o;
}
/** This data center's cache, once a request has set the origin (none in tests or scripts). */
const dataCenterCache = () => (origin && typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined);
// Outside the public paths, so a cached file is never answered for a real URL.
const cacheKey = (path: string) => `${origin}/__pub-cache/${path}`;
// A month: these files never change under their name, and the cache drops what nobody asks for.
// A shorter life only sends the same bytes' next reader back to R2, which bills every read.
const KEEP = "public, max-age=2592000";
// A day for a derived value, whose key changes with every publish.
const KEEP_DERIVED = "public, max-age=86400";
// A day for an absence. A manifest names a folder only once its files are up, so an absence is real;
// the day is a limit in case one ever isn't.
const KEEP_MISSING = "public, max-age=86400";

/**
 * An immutable file from this data center's cache, else R2 (then cached). A cold isolate reads
 * dozens of files for one building page, and at most six reads wait on a first byte at once, so
 * each R2 round trip it skips shortens the queue.
 */
async function edgeOrR2(bucket: R2Bucket, path: string): Promise<(ArrayBuffer & { size: number }) | null> {
  const cache = dataCenterCache();
  if (cache && keepable(path)) {
    const hit = await cache.match(cacheKey(path)).catch(() => undefined);
    if (hit) {
      const b = await hit.arrayBuffer();
      edgeHit();
      return hit.headers.has(MISSING) ? null : Object.assign(b, { size: b.byteLength });
    }
  }
  const o = await bucket.get(`pub/${path}`);
  if (!o) {
    // A file a versioned folder doesn't have stays missing (a sparse set's empty tiles, which a
    // building page asks for around every lot), so the absence is kept like a file is.
    if (cache && keepable(path)) keep(cache.put(cacheKey(path), new Response(null, { headers: { "cache-control": KEEP_MISSING, [MISSING]: "1" } })).catch(() => {}));
    return null;
  }
  const b = Object.assign(await o.arrayBuffer(), { size: o.size });
  if (cache && keepable(path)) keep(cache.put(cacheKey(path), new Response(b.slice(0), { headers: { "cache-control": KEEP } })).catch(() => {}));
  return b;
}

/** Marks a kept absence: the path's file does not exist in its immutable folder. */
const MISSING = "x-pub-missing";
/** Lets a cache write finish after the response. */
function keep(put: Promise<unknown>) {
  // Read off the module: outside a request (a test, a script) there is no waitUntil to hand it to.
  try {
    (workers as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil?.(put);
  } catch {
    // No request context: the put finishes on its own or not at all.
  }
}

/** Development: the dev server, which serves the local bucket. */
const devPubFetch = (e: { PUB_ORIGIN?: string }, path: string) => fetch(`${e.PUB_ORIGIN || "http://localhost:5180"}/pub/${path}`);

/** The root manifest: the one published file a publish rewrites in place. */
const ROOT = "manifest.json";
/**
 * How long a read of it serves: in this isolate's memory, and in this data center's cache. A
 * publish shows within two of these. Every page reads the root (about 95 KB, ~100 ms from R2),
 * and without the data center copy each fresh isolate paid that round trip before its first byte.
 */
const ROOT_MS = 60_000;
const ROOT_KEEP = `public, max-age=${ROOT_MS / 1000}`;
interface RootRead {
  at: number;
  text: Promise<string | null>;
  decoded?: Promise<RootManifest>;
}
let rootRead: RootRead | undefined;

async function readRoot(e: { PUB?: R2Bucket; PUB_ORIGIN?: string }): Promise<{ text: string; size: number } | null> {
  if (!e.PUB) {
    const r = await devPubFetch(e, ROOT);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${ROOT}: HTTP ${r.status}`);
    const text = await r.text();
    return { text, size: text.length };
  }
  const cache = dataCenterCache();
  if (cache) {
    const hit = await cache.match(cacheKey(ROOT)).catch(() => undefined);
    if (hit) {
      edgeHit();
      const text = await hit.text();
      return { text, size: text.length };
    }
  }
  const o = await e.PUB.get(`pub/${ROOT}`);
  if (!o) return null;
  const text = new TextDecoder().decode(await o.arrayBuffer());
  if (cache) keep(cache.put(cacheKey(ROOT), new Response(text, { headers: { "cache-control": ROOT_KEEP } })).catch(() => {}));
  return { text, size: text.length };
}

/** The current read of the root: this isolate's when under ROOT_MS old (asks meanwhile share it), else a new one. */
function currentRoot(): RootRead {
  const age = rootRead ? Date.now() - rootRead.at : -1;
  // A clock that went back (a test's, or an isolate's after a correction) counts as stale.
  if (rootRead && age >= 0 && age < ROOT_MS) {
    keptHit();
    return rootRead;
  }
  const e = workers.env as { PUB?: R2Bucket; PUB_ORIGIN?: string };
  const read: RootRead = { at: Date.now(), text: timedRead(() => readRoot(e), ROOT).then((r) => r?.text ?? null) };
  read.text.catch(() => {
    if (rootRead === read) rootRead = undefined;
  });
  rootRead = read;
  return read;
}

/** The root manifest, decoded once per read. NotPublished before the first publish. */
export function rootManifest(): Promise<RootManifest> {
  const read = currentRoot();
  if (!read.decoded) {
    read.decoded = read.text.then((t) => {
      if (!t?.trim()) throw new NotPublished(ROOT);
      return decodeRoot(JSON.parse(t));
    });
    read.decoded.catch(() => {
      if (rootRead === read) rootRead = undefined;
    });
  }
  return read.decoded;
}

export async function serverPubFetch(path: string): Promise<Response> {
  const e = workers.env as { PUB?: R2Bucket; PUB_ORIGIN?: string };
  if (path === ROOT) {
    const text = await currentRoot().text;
    return text == null ? new Response(null, { status: 404 }) : new Response(text);
  }
  if (e.PUB) {
    // Read whole, so the timing covers the transfer and not only the first byte. Callers read
    // every file whole anyway.
    const body = await timedRead(() => edgeOrR2(e.PUB!, path), path);
    return body ? new Response(body) : new Response(null, { status: 404 });
  }
  return timedRead(async () => {
    const r = await devPubFetch(e, path);
    const b = await r.arrayBuffer();
    return Object.assign(new Response(b, r), { size: b.byteLength });
  }, path);
}

/** Thrown when a published file is not there yet (an empty bucket before the first publish). */
export class NotPublished extends Error {
  constructor(readonly path: string) {
    super(`${path} is not published yet`);
  }
}

/** A published JSON file, or NotPublished when it is missing or empty. */
export async function serverPubJson(path: string): Promise<unknown> {
  const r = await serverPubFetch(path);
  if (r.status === 404) throw new NotPublished(path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const text = await r.text();
  if (!text.trim()) throw new NotPublished(path);
  return JSON.parse(text);
}

/** A drawing as bytes: a Response can't be shared between requests, its bytes can. */
interface Drawn {
  status: number;
  headers: [string, string][];
  body: ArrayBuffer;
}
/** Derived values being made in this isolate, by key: a second ask waits on the first. */
const deriving = new Map<string, Promise<unknown>>();
/**
 * A JSON value derived from published files, kept a day in this data center's cache. `key` must
 * name everything the value was made from (a root manifest's generated_at, a code version), so a
 * kept value is never stale. A fresh isolate then reads one cached file instead of the hundreds the
 * value was made from.
 */
export async function edgeDerived<T>(key: string, make: () => Promise<T>): Promise<T> {
  const cache = dataCenterCache();
  const url = `${origin}/__derived-cache/${key}`;
  if (cache) {
    const hit = await cache.match(url).catch(() => undefined);
    if (hit) {
      edgeHit();
      return (await hit.json()) as T;
    }
  }
  let p = deriving.get(key) as Promise<T> | undefined;
  if (!p) {
    p = make();
    deriving.set(key, p);
    const done = p.then(
      async (v) => {
        deriving.delete(key);
        if (cache) await cache.put(url, new Response(JSON.stringify(v), { headers: { "cache-control": KEEP_DERIVED, "content-type": "application/json" } })).catch(() => {});
      },
      () => void deriving.delete(key),
    );
    keep(done);
  }
  return p;
}

/** Drawings being made in this isolate, by key: a second ask for one waits on the first. */
const making = new Map<string, Promise<Drawn>>();
const MAKING_MAX = 64;
const asResponse = (d: Drawn) => new Response(d.body.slice(0), { status: d.status, headers: d.headers });
/**
 * A drawing whose inputs never change (every path in its URL is hashed): from this data center's
 * cache when there, else made once per isolate (asks that come while it is made share it), then
 * cached. `key` is the drawing's path and query; only a 200 is kept.
 */
export async function edgeDrawing(key: string, make: () => Promise<Response>): Promise<Response> {
  const cache = dataCenterCache();
  const url = `${origin}/__draw-cache/${key}`;
  if (cache) {
    const hit = await cache.match(url).catch(() => undefined);
    if (hit) {
      edgeHit();
      return hit;
    }
  }
  let p = making.get(key);
  if (!p) {
    p = make().then(async (r) => ({ status: r.status, headers: [...r.headers], body: await r.arrayBuffer() }));
    making.set(key, p);
    if (making.size > MAKING_MAX) making.delete(making.keys().next().value!);
    const done = p.then(
      async (d) => {
        making.delete(key);
        if (cache && d.status === 200) await cache.put(url, asResponse(d)).catch(() => {});
      },
      () => void making.delete(key),
    );
    try {
      (workers as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil?.(done);
    } catch {
      // No request context: the put finishes on its own or not at all.
    }
  }
  return asResponse(await p);
}
