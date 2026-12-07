// Runs each query of the private visitors report (/ops/visits) against the live events dataset and
// prints whether it worked: the row count, or the SQL API's error. Counts only, never rows.
//
//   CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… bun scripts/ops/visits-sql.ts <dataset>
import { queries } from "../../apps/web/src/features/visits/sql";

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.ANALYTICS_READ_TOKEN;
const ds = process.argv[2] ?? "";
if (!account || !token || !/^[a-z0-9_]+$/.test(ds)) {
  console.log("usage: CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… bun scripts/ops/visits-sql.ts <dataset>");
  process.exit(2);
}
let bad = 0;
for (const [name, sql] of Object.entries(queries(ds, Date.now() - 86_400_000))) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: sql,
  });
  const text = await r.text();
  if (r.ok) {
    const rows = (JSON.parse(text) as { rows?: number }).rows;
    console.log(`${name}: ok, ${rows ?? "?"} rows`);
  } else {
    bad++;
    console.log(`${name}: HTTP ${r.status} ${text.slice(0, 400)}`);
  }
}
process.exit(bad ? 1 : 0);
