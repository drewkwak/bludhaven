// Pulls for the point datasets, following spike C's watermark pattern at aggregate grain:
//   1. Gate on the portal's rowsUpdatedAt (cheap). Unchanged since the last pull: nothing to do.
//   2. Otherwise ask which years have rows with :updated_at past the stored watermark, and pull
//      only those years again (plus the current one). Snapshot-replace sources restamp every row,
//      so they re-pull everything, which is the right answer for them.
//   3. Each year lands as one CSV, already grouped by Socrata (location x category x month), kept
//      exactly as it arrived with a .sha256, then meta.json records the new watermark.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../../config";
import { log } from "../../log";
import { POINT_SOURCES, type Agg, type DateCol, type Loc, type Part, type PointSource } from "./sources";

const PAGE = 1_000_000;

export const domainOf = (p: Part) =>
  p.portal === "nys" ? config.socrata.nysDomain : p.portal === "nyshealth" ? config.socrata.nysHealthDomain : p.portal === "cdc" ? config.socrata.cdcDomain : config.socrata.domain;
/** One folder per pull: a part that queries a table another dataset also pulls names its own folder. */
export const rawDir = (p: Part) => paths.raw("points", p.raw ?? p.id);

export interface PartMeta {
  rowsUpdatedAt: number;
  watermark: string | null;
  through: string | null;
  years: number[];
  snapshotYear?: number;
  /** Rows per year at the last pull: the fallback fingerprint when a source restamps every row. */
  yearCounts?: Record<string, number>;
  /** The source's query revision at the last pull (PointSource.revision); a new one re-pulls every year. */
  revision?: number;
  /** The columns the pull wrote (queryColumns). A source that gains a category or a measure re-pulls. */
  columns?: string[];
  /** Records per day of the month (index 0 is the 1st) in the last full year, for the heaping check (ADR 0022). */
  days?: { column: string; year: number; counts: number[] };
  /** Records by year, and how many have no usable location in the columns placed by (ADR 0026). */
  placement?: { columns: string[]; years: Record<string, [number, number]> };
  pulledAt: string;
}

/** The last full year's records by day of the month; undefined for text dates or on failure. */
async function dayCounts(s: PointSource, p: Part): Promise<PartMeta["days"]> {
  if (s.date?.kind !== "date" || s.whole) return undefined;
  const year = new Date().getFullYear() - 1;
  const where = [yearWhere(s.date, year), s.where, p.where].filter(Boolean).map((w) => `(${w})`).join(" and ");
  const r = (await get(resource(p, "json", { $select: `date_extract_d(${s.date.col}) as d, count(*) as n`, $where: where, $group: "d" }), "json").catch(() => null)) as { d?: string; n?: string }[] | null;
  if (!r) return undefined;
  const counts = Array.from({ length: 31 }, () => 0);
  for (const x of r) { const d = Number(x.d); if (d >= 1 && d <= 31) counts[d - 1] = Number(x.n) || 0; }
  return { column: s.date.col, year, counts };
}

async function get(url: URL, accept: "json" | "csv") {
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(900_000) }).catch((e) => e as Error);
    if (!(res instanceof Error) && res.ok) return accept === "json" ? await res.json() : new Uint8Array(await res.arrayBuffer());
    const why = res instanceof Error ? res.message : `HTTP ${res.status} ${(await res.text()).slice(0, 400)}`;
    if (attempt >= 4) throw new Error(`${url.pathname}: ${why}`);
    log(`  retry ${attempt + 1} (${why.slice(0, 120)})`);
    await Bun.sleep(3000 * 2 ** attempt);
  }
}

const resource = (p: Part, ext: "json" | "csv", params: Record<string, string>) => {
  const u = new URL(`${domainOf(p)}/resource/${p.id}.${ext}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u;
};

const yearWhere = (d: DateCol, y: number) => {
  if (d.kind === "date") return `${d.col} >= '${y}-01-01T00:00:00' and ${d.col} < '${y + 1}-01-01T00:00:00'`;
  if (d.kind === "ymd") return `${d.col} >= '${y}' and ${d.col} < '${y + 1}'`;
  return `${d.col} like '%/${y}%'`;
};

const locCols = (l: Loc): [string, string][] => {
  switch (l.kind) {
    case "latlon": return [[l.lat, "lat"], [l.lon, "lon"]];
    case "bbl": return [[l.boro, "boro"], [l.block, "block"], [l.lot, "lot"], ...(l.billing ? [[l.billing, "bbl"] as [string, string]] : [])];
    case "bin": return [[l.bin, "bin"]];
    case "zip": return [[l.zip, "zip"]];
    case "point": return [[l.col, "pt"]];
    case "bblcol": return [[l.bbl, "bbl"]];
  }
};

/** Records by year and how many have none of a usable location; undefined for text dates or on failure. */
async function placementCounts(s: PointSource, p: Part): Promise<PartMeta["placement"]> {
  if (s.date?.kind !== "date" || s.whole) return undefined;
  const columns = locCols(p.loc ?? s.loc).map(([c]) => c);
  const missing = columns.map((c) => `${c} IS NULL`).join(" OR ");
  const where = [s.where, p.where].filter(Boolean).map((w) => `(${w})`).join(" and ");
  const r = (await get(resource(p, "json", {
    $select: `date_extract_y(${s.date.col}) as y, count(*) as n, sum(case(${missing}, 1, true, 0)) as u`,
    $group: "y", ...(where ? { $where: where } : {}),
  }), "json").catch(() => null)) as { y?: string; n?: string; u?: string }[] | null;
  if (!r) return undefined;
  const years: Record<string, [number, number]> = {};
  for (const x of r) if (x.y) years[String(Number(x.y))] = [Number(x.n) || 0, Number(x.u) || 0];
  return { columns, years };
}

/** The SoQL for one year (or the whole snapshot). Raw rows when a measure is a median. */
const monthWhere = (d: DateCol, y: number, m: number) => {
  const a = `${y}-${String(m).padStart(2, "0")}-01T00:00:00`;
  const b = m === 12 ? `${y + 1}-01-01T00:00:00` : `${y}-${String(m + 1).padStart(2, "0")}-01T00:00:00`;
  return `${d.col} >= '${a}' and ${d.col} < '${b}'`;
};

/** The columns a pull of this part writes: lat, lon, c, m, n_records... */
export function queryColumns(s: PointSource, p: Part): string[] {
  return [...queryFor(s, p, null).$select.matchAll(/\bas (\w+)\b/g)].map((m) => m[1]!).sort();
}

/**
 * Whether raw files pulled before a source's query changed are missing a column it now needs (a
 * category added to a generated source left 11 sets failing with 'Table "r" does not have a column
 * named "c"', Nov 30). Meta from before `columns` was kept is checked against a raw file's header.
 */
export function columnsChanged(want: readonly string[], had: readonly string[] | undefined, header?: string): boolean {
  if (had) return want.join(",") !== [...had].sort().join(",");
  if (header == null) return false;
  const cols = new Set(header.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
  return want.some((c) => !cols.has(c));
}

async function firstHeader(dir: string): Promise<string | undefined> {
  const { readdir } = await import("node:fs/promises");
  const f = (await readdir(dir).catch(() => [] as string[])).find((x) => x.endsWith(".csv"));
  if (!f) return undefined;
  const head = await Bun.file(`${dir}/${f}`).slice(0, 4096).text();
  return head.split("\n")[0];
}

export function queryFor(s: PointSource, p: Part, year: number | null, month?: number) {
  const loc = locCols(p.loc ?? s.loc);
  const raw = Object.values(s.measures).some((a) => a.startsWith("median:"));
  const keys: [string, string][] = [...loc];
  if (s.cat) keys.push([s.cat, "c"]);
  if (s.date) {
    const m = s.date.kind !== "date" ? s.date.col : s.grain === "year" ? `date_trunc_y(${s.date.col})` : `date_trunc_ym(${s.date.col})`;
    keys.push([m, "m"]);
  }
  const aggs = Object.entries(s.measures).map(([k, a]: [string, Agg]) => {
    if (a === "count") return raw ? null : `count(*) as n_${k}`;
    const col = a.slice(a.indexOf(":") + 1);
    if (a.startsWith("distinct:")) return raw ? null : `count(distinct ${col}) as n_${k}`;
    if (a.startsWith("count:")) return raw ? null : `count(${col}) as n_${k}`;
    return raw ? `${col} as v_${k}` : `sum(${col}) as n_${k}`;
  }).filter(Boolean);
  const span = s.whole && s.date?.kind === "date" ? `${s.date.col} >= '${Math.max(s.from, p.from ?? 0)}-01-01T00:00:00'` : null;
  const where = [year != null && s.date ? (month ? monthWhere(s.date, year, month) : yearWhere(s.date, year)) : span, s.where, p.where].filter(Boolean).map((w) => `(${w})`).join(" and ");
  const sel = [...keys.map(([e, a]) => `${e} as ${a}`), ...aggs].join(", ");
  return {
    $select: sel,
    ...(where ? { $where: where } : {}),
    // Points cannot be ordered; those pulls rely on fitting in one page (checked in pullYear).
    ...(raw ? { $order: ":id" } : { $group: keys.map(([, a]) => a).join(","), ...((p.loc ?? s.loc).kind === "point" ? {} : { $order: keys.map(([, a]) => a).join(",") }) }),
  };
}

async function pullYear(s: PointSource, p: Part, year: number | null, file: string) {
  const chunks: Uint8Array[] = [];
  let rows = 0;
  // Very large sources (hourly ridership) time out grouping a whole year, so they go month by month.
  const months = s.chunk === "month" && year != null && s.date?.kind === "date" ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [undefined];
  for (const month of months) {
    const q = queryFor(s, p, year, month);
    for (let offset = 0; ; offset += PAGE) {
      const body = (await get(resource(p, "csv", { ...q, $limit: String(PAGE), $offset: String(offset) }), "csv")) as Uint8Array;
      // Each page repeats the header; keep the first one.
      const text = new TextDecoder().decode(body);
      const nl = text.indexOf("\n");
      const lines = text.trimEnd() ? text.trimEnd().split("\n").length - 1 : 0;
      if (lines === 0 && chunks.length) break;
      chunks.push(chunks.length === 0 ? body : new TextEncoder().encode(text.slice(nl + 1).replace(/\n?$/, "\n")));
      rows += lines;
      if (lines < PAGE) break;
    }
  }
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.byteLength, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  // A current-period file drops last year once the new one starts (Part.rolling): keep the rows
  // already pulled rather than a past year that shrank to a fraction of them.
  if (p.rolling && year != null && year < new Date().getFullYear() && (await Bun.file(file).exists())) {
    const had = (await Bun.file(file).text()).trimEnd().split("\n").length - 1;
    if (keepPulled(had, rows)) {
      log(`${s.dataset}/${p.id} ${year}: the current-period file now has ${rows} rows, ${had} kept`);
      return had;
    }
  }
  await Bun.write(file, out);
  await Bun.write(`${file}.sha256`, createHash("sha256").update(out).digest("hex") + "\n");
  return rows;
}

/** A past year of a rolling part keeps its earlier pull when the new one has under half its rows. */
export const keepPulled = (had: number, now: number) => had > 0 && now < had / 2;

async function yearCounts(s: PointSource, p: Part) {
  const where = [s.where, p.where].filter(Boolean).map((w) => `(${w})`).join(" and ");
  const r = (await get(resource(p, "json", {
    $select: `date_trunc_y(${s.date!.col}) as y, count(*) as n`, $group: "y", ...(where ? { $where: where } : {}),
  }), "json")) as { y?: string; n?: string }[];
  return Object.fromEntries(r.filter((x) => x.y).map((x) => [x.y!.slice(0, 4), Number(x.n)]));
}

export async function pullPart(s: PointSource, p: Part, opts: { force?: boolean; resume?: boolean } = {}) {
  const dir = rawDir(p);
  await mkdir(dir, { recursive: true });
  const view = (await get(new URL(`${domainOf(p)}/api/views/${p.id}.json`), "json")) as { rowsUpdatedAt: number };
  const metaFile = `${dir}/meta.json`;
  const prev = (await Bun.file(metaFile).exists()) ? ((await Bun.file(metaFile).json()) as PartMeta) : undefined;
  // A changed query (a new filter for impossible records) re-pulls everything once.
  if ((s.revision ?? 0) !== (prev?.revision ?? 0)) opts = { ...opts, force: true };
  const columns = queryColumns(s, p);
  if (prev && columnsChanged(columns, prev.columns, prev.columns ? undefined : await firstHeader(dir))) {
    log(`${s.dataset}/${p.id}: the query's columns changed (${columns.join(", ")}), re-pulling every year`);
    opts = { ...opts, force: true };
  }
  if (prev && prev.rowsUpdatedAt === view.rowsUpdatedAt && !opts.force) {
    log(`${s.dataset}/${p.id}: unchanged since ${new Date(view.rowsUpdatedAt * 1000).toISOString().slice(0, 10)}, skipped`);
    // Meta from before the heaping check: add the day counts once (one small query).
    let next = prev;
    if (!prev.days || prev.days.year !== new Date().getFullYear() - 1) {
      const days = await dayCounts(s, p);
      if (days) next = { ...next, days };
    }
    // Meta from before the placement check (ADR 0026): add the counts by year once.
    if (!prev.placement) {
      const placement = await placementCounts(s, p);
      if (placement) next = { ...next, placement };
    }
    if (!next.columns) next = { ...next, columns };
    if (next !== prev) await Bun.write(metaFile, JSON.stringify(next, null, 1));
    return next;
  }
  const wm = (await get(resource(p, "json", { $select: "max(:updated_at) as w" }), "json")) as { w?: string }[];
  const watermark = wm[0]?.w ?? null;
  const thisYear = new Date().getFullYear();
  let years: (number | null)[];
  if (!s.date || s.whole) years = [null];
  else {
    const all: number[] = [];
    for (let y = Math.max(s.from, p.from ?? s.from); y <= Math.min(thisYear, p.to ?? thisYear); y++) all.push(y);
    if (!prev?.watermark || s.date.kind !== "date" || opts.force) years = all;
    else {
      const touched = (await get(resource(p, "json", {
        $select: `date_trunc_y(${s.date.col}) as y, count(*) as n`, $where: `:updated_at > '${prev.watermark}'`, $group: "y",
      }), "json")) as { y?: string }[];
      const t = new Set(touched.map((r) => Number(r.y?.slice(0, 4))));
      years = all.filter((y) => t.has(y) || y === thisYear || !prev.years.includes(y));
      // Sources that restamp every row nightly (snapshot replace) mark every year touched. Then
      // compare rows per year with the last pull instead, and re-pull only years whose count moved.
      if (years.length > 3 && years.length >= all.length * 0.8 && prev.yearCounts) {
        const now = await yearCounts(s, p);
        years = all.filter((y) => y === thisYear || !prev.years.includes(y) || now[y] !== prev.yearCounts![y]);
        log(`${s.dataset}/${p.id}: every row restamped; ${years.length} of ${all.length} years changed in count`);
      }
    }
  }
  // A first pull (no meta yet) always resumes: a run that ran out of time keeps the past years it
  // already wrote, so a large history (311 since 2010) finishes over a few runs instead of never.
  const resume = opts.resume || (!prev && !opts.force);
  for (const y of years) {
    const t0 = performance.now();
    const label = y ?? (s.date ? "all" : "snapshot");
    if (resume && y != null && y !== thisYear && (await Bun.file(`${dir}/${label}.csv.sha256`).exists())) continue;
    // Out of time: stop between years without writing meta; the next run resumes here.
    if (pastDeadline()) throw new Deferred();
    const n = await pullYear(s, p, y, `${dir}/${label}.csv`);
    log(`${s.dataset}/${p.id} ${label}: ${n.toLocaleString()} rows in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  }
  let through: string | null = null;
  if (s.date?.kind === "date") {
    const r = (await get(resource(p, "json", { $select: `max(${s.date.col}) as d`, $where: `${s.date.col} < '${thisYear + 1}-01-01T00:00:00'` }), "json")) as { d?: string }[];
    through = r[0]?.d?.slice(0, 10) ?? null;
  }
  const counts = s.date?.kind === "date" && !s.whole ? await yearCounts(s, p).catch(() => undefined) : undefined;
  const days = await dayCounts(s, p);
  const placement = await placementCounts(s, p);
  const meta: PartMeta = {
    rowsUpdatedAt: view.rowsUpdatedAt, watermark, through, ...(counts ? { yearCounts: counts } : {}),
    years: [...new Set([...(prev?.years ?? []), ...years.filter((y): y is number => y != null)])].sort((a, b) => a - b),
    ...(s.date ? {} : { snapshotYear: new Date(view.rowsUpdatedAt * 1000).getFullYear() }),
    ...(s.revision ? { revision: s.revision } : {}),
    columns,
    ...(days ? { days } : {}),
    ...(placement ? { placement } : {}),
    pulledAt: new Date().toISOString(),
  };
  await Bun.write(metaFile, JSON.stringify(meta, null, 1));
  return meta;
}

/** PULL_BUDGET_MIN: stop starting new work after this many minutes, so a scheduled run ends inside its job's time limit and saves its state. */
const deadline = process.env.PULL_BUDGET_MIN ? Date.now() + Number(process.env.PULL_BUDGET_MIN) * 60_000 : Infinity;
const pastDeadline = () => Date.now() > deadline;
class Deferred extends Error {}

export async function pullPoints(only: string[] = [], opts: { force?: boolean; resume?: boolean } = {}) {
  // Four sources at a time: most runs are a metadata check per source, and the slow ones are
  // server-side grouping, so the portal does the waiting, not us.
  const queue = POINT_SOURCES.filter((s) => !only.length || only.includes(s.dataset));
  const deferred: string[] = [];
  const work = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      for (const p of s.parts) {
        if (p.external) continue;
        if (pastDeadline()) { deferred.push(`${s.dataset}/${p.id}`); continue; }
        try {
          await pullPart(s, p, opts);
        } catch (e) {
          if (e instanceof Deferred) { deferred.push(`${s.dataset}/${p.id}`); continue; }
          log(`${s.dataset}/${p.id}: pull failed, skipped (${String(e).slice(0, 300)})`);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.PULL_CONCURRENCY ?? 4) }, work));
  if (deferred.length) log(`points:pull: out of time (PULL_BUDGET_MIN=${process.env.PULL_BUDGET_MIN}); ${deferred.length} parts left for the next run: ${deferred.slice(0, 20).join(", ")}${deferred.length > 20 ? ", …" : ""}`);
}
