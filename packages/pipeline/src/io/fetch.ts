// Shared data-pulling primitives: Socrata headers, retried cached downloads with .sha256 sidecars,
// keyset-paged Socrata queries, ArcGIS feature-layer paging, and shell command execution.
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { config, paths } from "../config";
import { log } from "../log";
import { hash8 } from "../publish/publish";
import { ok, patiently, viewMeta } from "../sources/socrata/meta";
import { str } from "./fields";

export { ok, patiently, viewMeta };

/** Output field -> candidate source columns, first present wins. */
export type Want = Record<string, string[]>;

/** The columns to select: output field -> the first candidate the table has. Fields with none are left out. */
export function pick(want: Want, have: string[]): Record<string, string> {
  const set = new Set(have);
  return Object.fromEntries(
    Object.entries(want).flatMap(([k, cs]) => {
      const c = cs.find((x) => set.has(x));
      return c ? [[k, c]] : [];
    }),
  );
}

/** Socrata request headers with the configured app token, if any. */
export const socrataHeaders = (): Record<string, string> =>
  config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};

/** Write a file and its matching .sha256 sidecar. */
export async function writeWithHash(file: string, body: Uint8Array | string) {
  await Bun.write(file, body);
  await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  return body;
}

/** Fetch a URL once into `dir/name` (with `.sha256` sidecar), retrying on failure. */
export async function cachedFetch(
  dir: string,
  name: string,
  url: URL | string,
  opts: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    attempts?: number;
    wait?: number;
    noRedirect?: boolean;
    validateJson?: boolean;
    what?: string;
    init?: RequestInit;
  } = {},
): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${name}`;
  if (await Bun.file(file).exists()) return file;
  const body = await patiently(
    opts.what ?? name,
    opts.timeoutMs ?? 600_000,
    async (signal) => {
      const res = await fetch(url, {
        ...opts.init,
        headers: opts.headers ?? opts.init?.headers,
        signal,
        timeout: false,
      });
      if (!res.ok || (opts.noRedirect && res.redirected))
        throw new Error(`HTTP ${res.status}${res.redirected ? " (redirected)" : ""}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (opts.validateJson ?? name.endsWith(".json")) JSON.parse(new TextDecoder().decode(bytes));
      return bytes;
    },
    { attempts: opts.attempts ?? 4, wait: opts.wait ?? 3000 },
  );
  await writeWithHash(file, body);
  return file;
}

/** A retried JSON fetch with Socrata headers. */
export function getJson<T>(
  u: URL | string,
  opts: { timeoutMs?: number; attempts?: number; headers?: Record<string, string>; what?: string } = {},
): Promise<T> {
  const headers = opts.headers ?? socrataHeaders();
  return patiently(
    opts.what ?? String(u).slice(0, 160),
    opts.timeoutMs ?? 300_000,
    async (signal) => (await ok(await fetch(u, { headers, signal })).json()) as T,
    { attempts: opts.attempts ?? 5 },
  );
}

/** Download a Socrata view export (csv/json/geojson), cached by its rowsUpdatedAt day with `.sha256`. */
export async function pullSocrataFile(
  id: string,
  ext: "csv" | "geojson" | "json",
  params: Record<string, string> = {},
  opts: { domain?: string; dir?: string; prefix?: string; timeoutMs?: number; attempts?: number } = {},
): Promise<{ file: string; stamp: string }> {
  const domain = opts.domain ?? config.socrata.domain;
  const meta = await viewMeta(id, domain);
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = opts.dir ?? paths.raw("socrata", id);
  const u = new URL(`${domain}/resource/${id}.${ext}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const name = `${opts.prefix ?? ""}${stamp}.${ext}`;
  const file = await cachedFetch(dir, name, u, {
    headers: socrataHeaders(),
    timeoutMs: opts.timeoutMs ?? 600_000,
    attempts: opts.attempts ?? 3,
    what: `${id} download`,
    validateJson: ext === "json",
  });
  return { file, stamp };
}

const PAGE = 50_000;

/**
 * One page of a pull: the chosen columns aliased f_<key> (some field names, like desc, type and
 * status, are SoQL words), plus :id to page by, rows after `after` in :id order.
 */
export function pageUrl(
  domain: string,
  id: string,
  cols: Record<string, string>,
  query: string | { where: string; after?: string },
): URL {
  const { where, after } = typeof query === "string" ? { where: query, after: undefined } : query;
  const u = new URL(`${domain}/resource/${id}.json`);
  u.searchParams.set("$select", [":id", ...Object.entries(cols).map(([k, c]) => `${c} AS f_${k}`)].join(", "));
  u.searchParams.set("$where", after === undefined ? where : `(${where}) AND :id > '${after.replace(/'/g, "''")}'`);
  u.searchParams.set("$order", ":id");
  u.searchParams.set("$limit", String(PAGE));
  return u;
}

/** Every matching row of the chosen columns (keyset-paged by :id), cached by day under raw/projects/<id>/. */
export async function pullSocrataRows(
  id: string,
  want: Want,
  where: (cols: Record<string, string>) => string,
  domain = config.socrata.domain,
) {
  const meta = await getJson<{ rowsUpdatedAt: number; columns: { fieldName: string }[] }>(
    `${domain}/api/views/${id}.json`,
  );
  const cols = pick(want, meta.columns.map((c) => c.fieldName));
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("projects", id);
  await mkdir(dir, { recursive: true });
  const sig = hash8(new TextEncoder().encode(JSON.stringify([cols, where(cols)])));
  const file = `${dir}/${stamp}-${sig}.json`;
  if (await Bun.file(file).exists())
    return { rows: JSON.parse(await Bun.file(file).text()) as Record<string, unknown>[], stamp, cols };
  const rows: Record<string, unknown>[] = [];
  for (let after: string | undefined; ; ) {
    const page = await getJson<Record<string, unknown>[]>(pageUrl(domain, id, cols, { where: where(cols), after }));
    for (const r of page)
      rows.push(Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (k.startsWith("f_") ? [[k.slice(2), v]] : []))));
    log(`projects: ${id} ${rows.length.toLocaleString()} rows so far`);
    if (page.length < PAGE) break;
    after = str(page.at(-1)?.[":id"]);
    if (!after) throw new Error(`${id}: a full page came back without :id, so the next page can't start after it`);
  }
  await Bun.write(file, JSON.stringify(rows));
  log(`projects: ${id} ${rows.length.toLocaleString()} rows (${Object.keys(cols).join(", ")})`);
  return { rows, stamp, cols };
}

type ArcgisOpts = {
  outFields?: string;
  returnGeometry?: boolean;
  outSR?: string;
  orderByFields?: string;
  pageSize?: number;
  label?: string;
  timeoutMs?: number;
  extra?: Record<string, string>;
};

function arcgisQueryUrl(layerUrl: string, where: string, offset: number, opts: ArcgisOpts): URL {
  const pageSize = opts.pageSize ?? 1000;
  const u = new URL(layerUrl + "/query");
  u.searchParams.set("where", where);
  u.searchParams.set("outFields", opts.outFields ?? "*");
  if (opts.returnGeometry !== undefined) u.searchParams.set("returnGeometry", String(opts.returnGeometry));
  if (opts.outSR) u.searchParams.set("outSR", opts.outSR);
  if (opts.orderByFields) u.searchParams.set("orderByFields", opts.orderByFields);
  for (const [k, v] of Object.entries(opts.extra ?? {})) u.searchParams.set(k, v);
  u.searchParams.set("resultOffset", String(offset));
  u.searchParams.set("resultRecordCount", String(pageSize));
  u.searchParams.set("f", opts.extra?.f ?? "json");
  return u;
}

/** Page through an ArcGIS Feature/MapServer `/query` endpoint until exhausted. */
export async function pullArcgisLayer<
  F = { attributes: Record<string, unknown>; geometry?: { x: number; y: number } },
>(layerUrl: string, where: string, opts: ArcgisOpts = {}): Promise<F[]> {
  const pageSize = opts.pageSize ?? 1000;
  const out: F[] = [];
  type Body = { features?: F[]; exceededTransferLimit?: boolean; properties?: { exceededTransferLimit?: boolean } };
  for (let offset = 0; ; offset += pageSize) {
    const u = arcgisQueryUrl(layerUrl, where, offset, opts);
    const body = await patiently<Body>(
      `${opts.label ?? layerUrl} from ${offset}`,
      opts.timeoutMs ?? 120_000,
      async (signal) => JSON.parse(await ok(await fetch(u, { signal })).text()) as Body,
    );
    out.push(...(body.features ?? []));
    const more = Boolean(body.exceededTransferLimit) || Boolean(body.properties?.exceededTransferLimit);
    if (!more && (body.features?.length ?? 0) < pageSize) break;
  }
  return out;
}

/** Run a shell command, throwing with stderr on non-zero exit. */
export async function sh(cmd: string[], opts: { quiet?: boolean } = {}): Promise<string> {
  const p = Bun.spawn(cmd, { stdout: opts.quiet ? "ignore" : "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    opts.quiet ? Promise.resolve("") : new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code !== 0) throw new Error(`${cmd[0]} failed (${code}): ${err.slice(-1500)}`);
  return out;
}
