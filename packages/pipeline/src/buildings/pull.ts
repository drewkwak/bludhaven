// bun pipeline buildings:pull. Lot x month counts for building pages, and PLUTO's lot facts.
// Gated like the point pulls: an unchanged source (rowsUpdatedAt) costs one request. Past years are
// kept; the current and previous year are pulled again, since late records land in them.
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { config, paths } from "../config";
import { log } from "../log";
import { fieldsOf } from "../publish/loose";
import { queryFor } from "../sources/points/pull";
import { ADDRESS_POINTS, asPointSource, LOT_PULLS, PLUTO_FACTS, RENTSTAB, type LotSource } from "./sources";

const PAGE = 1_000_000;
export const lotRaw = (...p: string[]) => paths.raw("buildings", ...p);

export async function get(url: URL): Promise<Uint8Array> {
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  for (let attempt = 0; ; attempt++) {
    // The body is read inside the retry, and under this request's own 15 minutes rather than Bun's
    // default 5 (HPD registrations timed out mid-download on Nov 30 and the refresh lost the owners).
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(900_000), timeout: false })
      .then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : r))
      .catch((e) => e as Error);
    if (res instanceof Uint8Array) return res;
    const why = res instanceof Error ? res.message : `HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 300)}`;
    if (attempt >= 4) throw new Error(`${url.pathname}: ${why}`);
    log(`  retry ${attempt + 1} (${why.slice(0, 120)})`);
    await Bun.sleep(3000 * 2 ** attempt);
  }
}

const resource = (id: string, params: Record<string, string>) => {
  const u = new URL(`${config.socrata.domain}/resource/${id}.csv`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u;
};

/** Pages of one query into one CSV with one header, kept with its .sha256. */
export async function pullCsv(id: string, queries: Record<string, string>[], file: string) {
  const chunks: Uint8Array[] = [];
  let rows = 0;
  for (const q of queries)
    for (let offset = 0; ; offset += PAGE) {
      const body = await get(resource(id, { ...q, $limit: String(PAGE), $offset: String(offset) }));
      const text = new TextDecoder().decode(body);
      const lines = text.trimEnd() ? text.trimEnd().split("\n").length - 1 : 0;
      if (lines === 0 && chunks.length) break;
      chunks.push(chunks.length === 0 ? body : new TextEncoder().encode(text.slice(text.indexOf("\n") + 1).replace(/\n?$/, "\n")));
      rows += lines;
      if (lines < PAGE) break;
    }
  const out = Buffer.concat(chunks);
  await Bun.write(file, out);
  await Bun.write(`${file}.sha256`, createHash("sha256").update(out).digest("hex") + "\n");
  return rows;
}

export async function rowsUpdatedAt(id: string) {
  const r = await get(new URL(`${config.socrata.domain}/api/views/${id}.json`));
  return (JSON.parse(new TextDecoder().decode(r)) as { rowsUpdatedAt: number }).rowsUpdatedAt;
}

interface Meta { rowsUpdatedAt: number; years: number[]; pulledAt: string; /** The query's shape; a change pulls every year again. */ q?: string }

/** A short hash of what a source selects and filters, so a changed query never reuses old files. */
export const querySig = (s: LotSource) => {
  const ps = asPointSource(s);
  return createHash("sha256").update(JSON.stringify(queryFor(ps, ps.parts[0]!, 2000))).digest("hex").slice(0, 12);
};

async function pullSource(s: LotSource, force: boolean) {
  const dir = lotRaw(s.dir ?? s.id);
  await mkdir(dir, { recursive: true });
  const stamp = await rowsUpdatedAt(s.id);
  const metaFile = `${dir}/meta.json`;
  const q = querySig(s);
  const read = (await Bun.file(metaFile).exists()) ? ((await Bun.file(metaFile).json()) as Meta) : undefined;
  // Files from another query are not reused. Files from before signatures existed are trusted once.
  const prev = read && (read.q === undefined || read.q === q) ? read : undefined;
  if (prev?.rowsUpdatedAt === stamp && !force) return log(`buildings/${s.dir ?? s.id}: unchanged, skipped`);
  const now = new Date().getFullYear();
  const ps = asPointSource(s);
  const part = ps.parts[0]!;
  const years: number[] = [];
  for (let y = s.from; y <= Math.min(now, s.to ?? now); y++) {
    const file = `${dir}/${y}.csv`;
    if (!force && !s.snapshot && y < now - 1 && prev?.years.includes(y) && (await Bun.file(file).exists())) { years.push(y); continue; }
    const t0 = performance.now();
    const months = s.chunk === "month" ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [undefined];
    const n = await pullCsv(s.id, months.map((m) => queryFor(ps, part, y, m) as Record<string, string>), file);
    log(`buildings/${s.dir ?? s.id} ${y}: ${n.toLocaleString()} lot-months in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    years.push(y);
  }
  await Bun.write(metaFile, JSON.stringify({ rowsUpdatedAt: stamp, years, pulledAt: new Date().toISOString(), q } satisfies Meta, null, 1));
}

async function pullPluto(force: boolean) {
  const dir = lotRaw("pluto");
  await mkdir(dir, { recursive: true });
  const stamp = new Date((await rowsUpdatedAt(PLUTO_FACTS.id)) * 1000).toISOString().slice(0, 10);
  const file = `${dir}/${stamp}.csv`;
  if (!force && (await Bun.file(file).exists())) return log(`buildings/pluto: ${stamp} already pulled`);
  const n = await pullCsv(PLUTO_FACTS.id, [{ $select: PLUTO_FACTS.select, $order: "bbl" }], file);
  log(`buildings/pluto ${stamp}: ${n.toLocaleString()} lots`);
}

async function pullAddresses(force: boolean) {
  const dir = lotRaw(ADDRESS_POINTS.dir);
  await mkdir(dir, { recursive: true });
  const stamp = await rowsUpdatedAt(ADDRESS_POINTS.id);
  const metaFile = `${dir}/meta.json`;
  const prev = (await Bun.file(metaFile).exists()) ? fieldsOf(await Bun.file(metaFile).json()) : {};
  if (prev.rowsUpdatedAt === stamp && !force) return log("buildings/addresses: unchanged, skipped");
  const n = await pullCsv(ADDRESS_POINTS.id, [{ $select: ADDRESS_POINTS.select, $where: "house_number IS NOT NULL AND bin IS NOT NULL", $order: ":id" }], `${dir}/points.csv`);
  await Bun.write(metaFile, JSON.stringify({ rowsUpdatedAt: stamp, pulledAt: new Date().toISOString() }, null, 1));
  log(`buildings/addresses: ${n.toLocaleString()} address points`);
}

/** The rent-stabilization files, kept whole; a HEAD request's ETag gates the download. */
async function pullRentstab(force: boolean) {
  const dir = lotRaw("rentstab");
  await mkdir(dir, { recursive: true });
  for (const r of RENTSTAB) {
    const file = `${dir}/${r.name}.csv`;
    const metaFile = `${dir}/${r.name}.json`;
    const head = await fetch(r.url, { method: "HEAD", signal: AbortSignal.timeout(60_000) });
    if (!head.ok) throw new Error(`${r.name}: HTTP ${head.status}`);
    const etag = head.headers.get("etag") ?? head.headers.get("last-modified") ?? "";
    const prev = (await Bun.file(metaFile).exists()) ? ((await Bun.file(metaFile).json()) as { etag: string }) : undefined;
    if (!force && prev?.etag === etag && (await Bun.file(file).exists())) { log(`buildings/rentstab ${r.name}: unchanged, skipped`); continue; }
    const res = await fetch(r.url, { signal: AbortSignal.timeout(600_000) });
    if (!res.ok) throw new Error(`${r.name}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
    await Bun.write(metaFile, JSON.stringify({ etag, url: r.url, pulledAt: new Date().toISOString() }, null, 1));
    log(`buildings/rentstab ${r.name}: ${(body.byteLength / 1e6).toFixed(1)} MB`);
  }
}

export async function pullLots(only: string[] = [], opts: { force?: boolean } = {}) {
  const force = !!opts.force;
  if (!only.length || only.includes("pluto")) await pullPluto(force).catch((e) => log(`buildings/pluto: pull failed, skipped (${String(e).slice(0, 300)})`));
  if (!only.length || only.includes("rentstab")) await pullRentstab(force).catch((e) => log(`buildings/rentstab: pull failed, skipped (${String(e).slice(0, 300)})`));
  if (!only.length || only.includes("addresses")) await pullAddresses(force).catch((e) => log(`buildings/addresses: pull failed, skipped (${String(e).slice(0, 300)})`));
  for (const s of LOT_PULLS) {
    if (only.length && !only.includes(s.lane) && !only.includes(s.id) && !(s.key && only.includes(s.key)) && !(s.dir && only.includes(s.dir))) continue;
    try {
      await pullSource(s, force);
    } catch (e) {
      log(`buildings/${s.dir ?? s.id}: pull failed, skipped (${String(e).slice(0, 300)})`);
    }
  }
}
