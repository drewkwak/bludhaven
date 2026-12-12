// Runs each query of the private visitors report (/ops/visits) against the live events dataset and
// prints whether it worked: the row count, or the SQL API's error. Counts only, never rows.
//
//   CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… bun scripts/ops/visits-sql.ts <dataset>
import { queries } from "../../apps/web/src/features/visits/sql";
import { cfEnv, createCfClient } from "../lib/cf";

const env = cfEnv("ANALYTICS_READ_TOKEN");
const ds = process.argv[2] ?? "";
if (!env || !/^[a-z0-9_]+$/.test(ds)) {
  console.log("usage: CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… bun scripts/ops/visits-sql.ts <dataset>");
  process.exit(2);
}
const cf = createCfClient(env.account, env.token);
let bad = 0;
for (const [name, sql] of Object.entries(queries(ds, Date.now() - 86_400_000))) {
  const r = await cf.sql(sql);
  if (r.ok) {
    console.log(`${name}: ok, ${r.rows ?? "?"} rows`);
  } else {
    bad++;
    console.log(`${name}: HTTP ${r.status} ${r.error ?? ""}`);
  }
}
process.exit(bad ? 1 : 0);
