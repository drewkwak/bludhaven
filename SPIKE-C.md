# Spike C: incremental 311 pipeline (throwaway)

Branch `spike/c-pipeline` only. Never merged to main. Ran Nov 28 2026 in GitHub Actions against live NYC Open Data, publishing to R2 `bludhaven-staging/spike-c/`.

## Result: all five pass criteria met

| Criterion | Target | Result | Run |
|---|---|---|---|
| No-change run | under 1 min | **17 s job**, 5 s command | [46180138416](https://github.com/drewkwak/bludhaven/actions/runs/46180138416) |
| Daily incremental | under 15 min | **8 min 16 s job** for a real 24 h delta of 642,818 rows (about 10 min expected with full uploads, see below) | [46180466007](https://github.com/drewkwak/bludhaven/actions/runs/46180466007) |
| Planted deleted row caught | caught by weekly check | **caught**: exactly the planted key, nothing else; 148 s | [46181304092](https://github.com/drewkwak/bludhaven/actions/runs/46181304092) |
| Publish and rollback | shown working | **rollback 6 s, roll-forward 7 s**, both verified by reading the Parquet back | [46181936448](https://github.com/drewkwak/bludhaven/actions/runs/46181936448) |
| Last-updated field confirmed | confirmed | **`rowsUpdatedAt`** (views API) = catalog `data_updated_at` = 2026-11-28 02:39:11 UTC; max `:updated_at` lands about 40 s later | probe + every run |

Backfill (one time): 23,300,158 rows (every row created since 2020-01-01), 83 monthly partitions, 1.84 GB of Parquet. 61 min pulling 17.8 GB of CSV (95 requests, 0 throttled, 3 retried), 103 s uploading to R2. [Run 46172129334](https://github.com/drewkwak/bludhaven/actions/runs/46172129334).

## What was built

`bun src/cli.ts <cmd>`: Bun 1.4, Effect 4 (typed errors, retries with exponential backoff, bounded concurrency), DuckDB 1.4 via `@duckdb/node-api`. Seven fixture tests (`bun test`) run in the container and on every Actions run, against an in-memory fake of Socrata.

- **Watermark pull.** `sync` checks the portal's `rowsUpdatedAt` first (one small GET). If it has not moved, it stops. Otherwise it pulls `:updated_at > watermark − 10 min` as CSV (`$select=*,:id,:updated_at`, ordered and paged), dedupes by `unique_key`, and keeps the latest `:updated_at`. The first run with no manifest does the backfill, month by month, 6 at a time. The backfill watermark is taken before the pull, so anything updated during it is pulled again next time.
- **Layout in R2** (`spike-c/` prefix):
  - `parts/<YYYY-MM>/<sha256>.parquet`: one partition per `created_date` month, zstd, content addressed and never overwritten.
  - `index/<sha256>.parquet`: `(unique_key, month)` for every row, so an update finds its partition (and a row whose `created_date` moved leaves its old month).
  - `manifests/<version>.json`: an immutable record of each version: partitions, row counts, watermark, source freshness, and what changed.
  - `manifest.json`: **the only mutable key.** Readers follow it. Publishing writes every new object first, then this one small JSON, which is the atomic swap.
  - `deleted/<version>.json`: keys removed by the weekly check.
- **Rollback.** `rollback [--to v | --undo]` rewrites `manifest.json` to an earlier manifest after checking that every object it names still exists. No data moves. The watermark rolls back too, so the next sync pulls again whatever the rollback dropped. GC keeps the newest 7 versions.
- **Weekly deleted-row check.** Socrata has no tombstones, so `:updated_at` pulls never see deletes. `check-deleted` compares per-month counts with upstream (`date_trunc_ym` group-by, about 50 s). It then pulls `unique_key` lists for mismatched months, plus the newest two (where new rows can hide a delete), anti-joins them, rewrites only the affected partitions and publishes. `--full` key-diffs every month.
- **Workflow** `.github/workflows/spike-c.yml`: runs daily at 09:17 UTC (about 6.5 h after the portal refresh), weekly on Sunday (`sync` + `check-deleted`), on push with `[spike-c:<cmd>]` in the commit message, and by dispatch. Concurrency group `spike-c`, so runs never overlap.

## Findings that change the plan

1. **The dataset id in the brief is wrong.** `erm6-fw3b` returns 404. "311 Service Requests from 2020 to Present" is **`erm2-nwe9`**. The 2010–2019 set is `76ig-c548` (last updated Dec 2025).
2. **The nightly refresh is a bulk restamp, not a trickle.** At about 02:33 UTC the portal sets one `:updated_at` on about 633k rows, spread over every month back to 2020. So a daily delta is about 640k rows and rewrites about 81 of 83 partitions. Monthly partitions still keep it under 15 min, but each daily version is close to a full copy (about 1.8 GB). That is fine on R2 (about $0.03 per month stored per version, free egress) but rules out Actions cache as the store.
3. **Gate on `rowsUpdatedAt`, not `max(:updated_at)`.** The max query took 80 s on one run and 0.3 s on another, depending on Socrata's cache. The metadata GET is always under 1 s. That change took the no-change run from 81 s to 17 s.
4. **The Socrata app token removes throttling risk.** The unauthenticated probe pulled 195 MB in 86 s from one connection. The backfill with the token pulled 6 months at once with 0 HTTP 429s. Keep `SOCRATA_APP_TOKEN`; it is required for the backfill and useful daily.
5. **No separate R2 keys are needed.** R2's S3 API accepts a Cloudflare API token directly: key id = token id (from `/user/tokens/verify`), secret = sha256(token). The workflow derives them from `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. It falls back to a local store saved in Actions cache, with the same layout and atomic swap, if R2 is unreachable.
6. **The backfill verified itself.** After the backfill, all 83 monthly counts matched upstream exactly. The only mismatch the weekly check ever found was the planted row.
7. **`spike/c-pipeline` became the repo's default branch** because it was pushed first to an empty repo. So the daily and weekly cron jobs will actually fire. That gives a real nightly run tomorrow at 09:17 UTC, with the full upload included. `main` should be created and made the default before wave 1 (Andrew's call), which also stops the spike crons.

## Caveat on the daily timing

The 24 h replay pulled the real delta, but those rows matched what we already held, so most rewritten partitions hashed to existing objects and their upload was skipped (publish 6 s). A real nightly run uploads about 81 changed partitions. The backfill's full upload of all 83 took 103 s, so expect about **10 min** in total. The first scheduled run (Nov 29, 09:17 UTC) will confirm it.

## Timings in detail

| Run | Phase timings |
|---|---|
| Backfill | months 3,675 s · index 5 s · publish 103 s · total 63 min |
| No-change | read manifest 0.4 s · metadata 0.7 s · total 5 s (job 17 s) |
| Daily (24 h) | pull 329 s (564 MB) · load 27 s · apply 124 s · publish 6 s · total 490 s |
| Weekly check | counts 47 s · key diff 96 s (3 months) · apply 4 s · publish 0.5 s |
| Rollback | 6 s (pointer swap + existence checks of 84 objects); verify read of 1.84 GB 44 s cold, 2 s warm |

## Recommendation: keep, with three changes

Keep the shape: a scheduled Actions job, Bun + Effect + DuckDB, content-addressed Parquet in R2, and a single pointer manifest with atomic swap. Every pass criterion was met on the first real run, rollback is a single small write, and the weekly check is exact.

Change for the production version (wave 2 publish/manifests task):
1. **Gate on `rowsUpdatedAt`** (already in the spike code), and record the dataset id as `erm2-nwe9` in the contracts.
2. **Make the nightly delta cheaper** if R2 storage or run time starts to matter. Options: (a) put an append-only "daily delta" Parquet next to the monthly base, and let readers merge by `unique_key` until a weekly compaction folds it in; or (b) partition by `created_date` year. (a) makes the daily publish about 80 MB instead of about 1.8 GB. Not needed to meet the targets today.
3. **Pull CSV from SODA 2.1, not SODA3**, until SODA3's paging is proven. Keep the per-request 15 min timeout and retries. Add a timing alert if a daily run passes 12 min.

## Not tested

- A real overnight run with full uploads (scheduled for Nov 29, 09:17 UTC).
- Deletes that happen upstream on the same day as new rows in an old month. The count check could miss those; `--full` (all 83 months, about 20M keys) covers them and would be the monthly fallback.
- Socrata schema changes (a new column). `union_by_name` tolerates added columns, but a renamed column would need a manifest schema version.
