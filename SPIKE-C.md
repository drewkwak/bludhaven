# Spike C: incremental 311 pipeline (throwaway)

Branch `spike/c-pipeline` only. Never merged to main.

Status: in progress. Results are filled in as each timed run finishes.

## Backfill (run 46172129334)

- 23,300,158 rows (created 2020-01-01 on), 83 monthly Parquet partitions, published to R2 `bludhaven-staging/spike-c/`.
- 61 min pulling (17.8 GB of CSV, 95 requests, 0 throttled, 3 retries, app token on), 1 min 43 s publishing to R2. 63 min job.
