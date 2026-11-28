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
