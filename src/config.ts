// All knobs come from env so the same code runs locally, in tests and in Actions.
const env = (k: string, d: string) => process.env[k] ?? d;

export const config = {
  domain: env("SOCRATA_DOMAIN", "https://data.cityofnewyork.us"),
  dataset: env("SOCRATA_DATASET", "erm2-nwe9"),
  appToken: process.env.SOCRATA_APP_TOKEN || undefined,
  start: env("SPIKE_START", "2020-01-01"), // first created_date month kept
  pageSize: Number(env("SOCRATA_PAGE_SIZE", "1000000")),
  backfillConcurrency: Number(env("BACKFILL_CONCURRENCY", "4")),
  overlapMinutes: Number(env("WATERMARK_OVERLAP_MIN", "10")),
  keepVersions: Number(env("KEEP_VERSIONS", "7")),
  storeDir: env("STORE_DIR", ".store"), // local stand-in for the R2 bucket
  prefix: env("STORE_PREFIX", "spike-c/"),
  workDir: env("WORK_DIR", ".work"),
  r2: process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_ENDPOINT
    ? {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
        endpoint: process.env.R2_ENDPOINT,
        bucket: env("R2_BUCKET", "bludhaven-staging"),
      }
    : undefined,
};
export type Config = typeof config;
