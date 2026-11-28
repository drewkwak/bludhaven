import { Effect, Schedule, Duration } from "effect";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { SourceError } from "./errors";
import type { Config } from "./config";

/** What the pipeline needs from an upstream. Socrata in prod, an in-memory fake in tests. */
export interface Source {
  /** Dataset-level freshness from the portal's own metadata. */
  readonly metadata: Effect.Effect<SourceMeta, SourceError>;
  /** max(:updated_at) over rows we keep (created_date >= start). ISO, UTC, no zone suffix. */
  readonly maxUpdatedAt: Effect.Effect<string | null, SourceError>;
  /** Rows created in [month, month+1). Writes CSV pages, returns file paths. */
  pullMonth(month: string, dir: string): Effect.Effect<string[], SourceError>;
  /** Rows with :updated_at > since (and created_date >= start). */
  pullUpdatedSince(since: string, dir: string): Effect.Effect<string[], SourceError>;
  /** Row counts per created_date month, for the deleted-row check. */
  readonly countsByMonth: Effect.Effect<Record<string, number>, SourceError>;
  /** unique_key values for one month, as a one-column CSV. */
  keysForMonth(month: string, dir: string): Effect.Effect<string, SourceError>;
  /** Counters for the report (requests, throttles, bytes). */
  readonly stats: { requests: number; throttled: number; retries: number; bytes: number };
}

export interface SourceMeta {
  rowsUpdatedAt: string | null; // views API rowsUpdatedAt (epoch s) as ISO
  viewLastModified: string | null;
  dataUpdatedAt: string | null; // catalog API data_updated_at
  name: string | null;
}

export const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${month}-01T00:00:00`, to: `${next}-01T00:00:00` };
};

export const monthsFrom = (start: string, now = new Date()) => {
  const out: string[] = [];
  let [y, m] = start.slice(0, 7).split("-").map(Number) as [number, number];
  const ey = now.getUTCFullYear(), em = now.getUTCMonth() + 1;
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
};

/** Socrata returns :updated_at like 2026-11-28T08:12:33.000Z; SoQL compares floating text. */
export const normTs = (s: string | null | undefined) => (s ? s.replace(/Z$/, "").slice(0, 23) : null);

export const makeSocrata = (cfg: Config): Source => {
  const stats = { requests: 0, throttled: 0, retries: 0, bytes: 0 };
  const startTs = `${cfg.start}T00:00:00`;
  const keepWhere = `created_date >= '${startTs}'`;
  const headers: Record<string, string> = cfg.appToken ? { "X-App-Token": cfg.appToken } : {};
  let seq = 0;

  const request = (url: string) =>
    Effect.tryPromise({
      try: async () => {
        stats.requests++;
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(15 * 60_000) });
        if (res.status === 429) stats.throttled++;
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new SourceError({
            message: `HTTP ${res.status} ${url} ${body.slice(0, 300)}`,
            status: res.status,
            retryable: res.status === 429 || res.status >= 500,
          });
        }
        return res;
      },
      catch: (e) => (e instanceof SourceError ? e : new SourceError({ message: String(e), retryable: true })),
    }).pipe(
      Effect.tapError(() => Effect.sync(() => void stats.retries++)),
      Effect.retry({
        schedule: Schedule.exponential(Duration.seconds(2), 2),
        times: 6,
        while: (e) => e.retryable,
      }),
    );

  const url = (path: string, params: Record<string, string>) =>
    `${cfg.domain}${path}?${new URLSearchParams(params).toString()}`;

  const json = <T>(path: string, params: Record<string, string>) =>
    request(url(path, params)).pipe(
      Effect.flatMap((r) => Effect.tryPromise({ try: () => r.json() as Promise<T>, catch: (e) => new SourceError({ message: String(e), retryable: true }) })),
    );

  const csvToFile = (params: Record<string, string>, file: string) =>
    request(url(`/resource/${cfg.dataset}.csv`, params)).pipe(
      Effect.flatMap((r) => Effect.tryPromise({ try: () => Bun.write(file, r), catch: (e) => new SourceError({ message: String(e), retryable: true }) })),
      Effect.tap((n) => Effect.sync(() => void (stats.bytes += n))),
      Effect.retry({ times: 3, while: (e) => e.retryable }),
    );

  /**
   * Count records in a CSV page without parsing it. Socrata quotes every non-empty field and
   * leaves empty ones bare; our last column is always :updated_at (never empty), so every
   * record ends with `"\n`. A quoted newline right after a quote can only overcount, which
   * costs one extra (empty) page request, never a missed page.
   */
  const countRecords = async (file: string) => {
    const text = await Bun.file(file).text();
    let n = 0, i = text.indexOf("\n");
    while (i !== -1) { if (text.charCodeAt(i - 1) === 34) n++; i = text.indexOf("\n", i + 1); }
    return Math.max(0, n - 1); // header
  };

  const paged = (where: string, order: string, dir: string, tag: string) =>
    Effect.gen(function* () {
      mkdirSync(dir, { recursive: true });
      const files: string[] = [];
      for (let page = 0; ; page++) {
        const file = join(dir, `${tag}-${seq++}-p${page}.csv`);
        yield* csvToFile({ $select: "*,:id,:updated_at", $where: where, $order: order, $limit: String(cfg.pageSize), $offset: String(page * cfg.pageSize) }, file);
        const n = yield* Effect.promise(() => countRecords(file));
        files.push(file);
        if (n < cfg.pageSize) break;
      }
      return files;
    });

  return {
    stats,
    metadata: Effect.gen(function* () {
      const v = yield* json<{ name?: string; rowsUpdatedAt?: number; viewLastModified?: number }>(`/api/views/${cfg.dataset}.json`, {});
      const cat = yield* Effect.tryPromise({
        try: async () => {
          const r = await fetch(`https://api.us.socrata.com/api/catalog/v1?ids=${cfg.dataset}`, { signal: AbortSignal.timeout(5000) });
          const j = (await r.json()) as { results: { resource: { data_updated_at?: string } }[] };
          return j.results[0]?.resource.data_updated_at ?? null;
        },
        catch: () => new SourceError({ message: "catalog", retryable: false }),
      }).pipe(Effect.orElseSucceed(() => null));
      const iso = (s?: number) => (s ? new Date(s * 1000).toISOString() : null);
      return { name: v.name ?? null, rowsUpdatedAt: iso(v.rowsUpdatedAt), viewLastModified: iso(v.viewLastModified), dataUpdatedAt: cat };
    }),
    // No created_date filter: erm2-nwe9 starts at 2020-01-01, and the filter makes Socrata scan.
    maxUpdatedAt: json<{ m?: string }[]>(`/resource/${cfg.dataset}.json`, { $select: "max(:updated_at) as m" }).pipe(
      Effect.map((r) => normTs(r[0]?.m)),
    ),
    pullMonth: (month, dir) => {
      const { from, to } = monthRange(month);
      return paged(`created_date >= '${from}' AND created_date < '${to}'`, ":id", dir, `m${month}`);
    },
    pullUpdatedSince: (since, dir) => paged(`:updated_at > '${since}' AND ${keepWhere}`, ":updated_at,:id", dir, "delta"),
    countsByMonth: json<{ m: string; n: string }[]>(`/resource/${cfg.dataset}.json`, {
      $select: "date_trunc_ym(created_date) as m, count(*) as n",
      $where: keepWhere,
      $group: "m",
      $order: "m",
      $limit: "10000",
    }).pipe(Effect.map((rows) => Object.fromEntries(rows.map((r) => [r.m.slice(0, 7), Number(r.n)])))),
    keysForMonth: (month, dir) => {
      const { from, to } = monthRange(month);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `keys-${month}-${seq++}.csv`);
      return csvToFile({ $select: "unique_key", $where: `created_date >= '${from}' AND created_date < '${to}'`, $limit: "5000000" }, file).pipe(Effect.as(file));
    },
  };
};
