# Spike C: incremental 311 pipeline (throwaway)

Branch `spike/c-pipeline` only. Never merged to main.

Status: in progress. Results are filled in as each timed run finishes.

## Backfill (run 46172129334)

- 23,300,158 rows (created 2020-01-01 on), 83 monthly Parquet partitions, published to R2 `bludhaven-staging/spike-c/`.
- 61 min pulling (17.8 GB of CSV, 95 requests, 0 throttled, 3 retries, app token on), 1 min 43 s publishing to R2. 63 min job.

## No-change run, first try (run 46179732600): 81 s, too slow

The gate ran max(:updated_at) on Socrata, which took 80 s (one retry). Changed the gate to the portal's `rowsUpdatedAt` from the views API; the max query now runs only when that field moves.

## No-change run (run 46180138416): pass

Job 17 s from start to finish, pipeline command 5 s, gate `rowsUpdatedAt`. Whole run including queueing: 23 s.

## Daily incremental, 24 h replay (run 46180466007): pass

Watermark rewound 24 h, so the run pulls the real last-day delta: 642,818 rows (564 MB CSV), 81 of 83 monthly partitions rewritten. Job 8 min 16 s; command 490 s = pull 329 s, load 27 s, apply 124 s, publish 6 s.

Caveat: the replayed rows matched what we already held, so the rewritten partitions hashed to existing objects and the upload was skipped. A real nightly run uploads every rewritten partition; the backfill's full upload took 103 s, so expect about 10 min.

## Planted deleted row (run 46181304092): pass

1. `plant-deleted` added `SPIKEC1795894084725` to the 2023-06 partition and published (23,300,159 rows), as if upstream had deleted a row we already held. 8 s.
2. `check-deleted` compared per-month counts with upstream: only 2023-06 differed (267,169 local vs 267,168 upstream). It key-diffed that month plus the two newest, found exactly the planted key, rewrote one partition and published. 148 s (counts 47 s, key diff 96 s).
3. `verify` read the published Parquet the way a consumer would: 23,300,158 rows, 23,300,158 distinct keys, matching the manifest and index. 1.84 GB of Parquet in R2.

Every other month's count matched upstream exactly, which also checks the backfill.
