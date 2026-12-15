// Traffic totals for sizing revenue options: visits per day, sources, page kinds and event kinds over
// the last 30 days. Read-only; prints aggregate counts only, never ids, paths of buildings or visitors.
//
//   CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/money-traffic.ts <zone> <dataset>
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const aeToken = process.env.ANALYTICS_READ_TOKEN;
const cfToken = process.env.CLOUDFLARE_API_TOKEN;
const [zoneName = "", ds = ""] = process.argv.slice(2);
if (!account || !aeToken || !/^[a-z0-9_]+$/.test(ds)) process.exit(2);
const API = "https://api.cloudflare.com/client/v4";

async function sql(title: string, q: string, fmt: (r: Record<string, string | number>) => (string | number)[]) {
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${aeToken}` },
    body: q,
  });
  console.log(title);
  if (!r.ok) return console.log(`  HTTP ${r.status} ${(await r.text()).slice(0, 300)}\n`);
  const { data } = await r.json<{ data: Record<string, string | number>[] }>();
  for (const row of data) console.log("  " + fmt(row).map((c) => String(c).padEnd(22)).join(" "));
  console.log("");
}
// Building and business detail paths are folded to their shape so no single place is named.
const shape = (x: string | number) =>
  String(x)
    .replace(/^\/(es|zh-hans|zh-hant)(?=\/|$)/, "")
    .replace(/^\/(b|biz|o|t|n|z)\/.+/, "/$1/:id") || "/";

await sql(
  "Visits per day (UTC day, device, visits):",
  `SELECT toStartOfDay(timestamp) AS t, blob3 AS d, SUM(_sample_interval) AS n FROM ${ds}
   WHERE blob1 = 'from' AND timestamp > NOW() - INTERVAL '30' DAY GROUP BY t, d ORDER BY t, d`,
  (r) => [String(r.t).slice(0, 10), r.d, r.n],
);
await sql(
  "Page views per day (UTC day, views):",
  `SELECT toStartOfDay(timestamp) AS t, SUM(_sample_interval) AS n FROM ${ds}
   WHERE blob1 = 'view' AND timestamp > NOW() - INTERVAL '30' DAY GROUP BY t ORDER BY t`,
  (r) => [String(r.t).slice(0, 10), r.n],
);
await sql(
  "Visit sources, 30 days (source, visits):",
  `SELECT blob4 AS x, SUM(_sample_interval) AS n FROM ${ds}
   WHERE blob1 = 'from' AND timestamp > NOW() - INTERVAL '30' DAY GROUP BY x ORDER BY n DESC LIMIT 25`,
  (r) => [r.x, r.n],
);
{
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${aeToken}` },
    body: `SELECT blob4 AS x, SUM(_sample_interval) AS n FROM ${ds}
      WHERE blob1 = 'view' AND timestamp > NOW() - INTERVAL '30' DAY GROUP BY x`,
  });
  console.log("Page views by page kind, 30 days (kind, views):");
  if (r.ok) {
    const by = new Map<string, number>();
    for (const row of (await r.json<{ data: { x: string; n: number }[] }>()).data)
      by.set(shape(row.x), (by.get(shape(row.x)) ?? 0) + Number(row.n));
    for (const [k, n] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ${k.padEnd(40)} ${n}`);
  } else console.log(`  HTTP ${r.status}`);
  console.log("");
}
await sql(
  "Event kinds, 30 days (kind, events):",
  `SELECT blob1 AS k, SUM(_sample_interval) AS n FROM ${ds}
   WHERE timestamp > NOW() - INTERVAL '30' DAY GROUP BY k ORDER BY n DESC`,
  (r) => [r.k, r.n],
);

// Web Analytics (Cloudflare's own beacon), per day, a week per query.
if (cfToken) {
  console.log("Web Analytics per day (UTC day, host, page loads, visits):");
  const now = Date.now();
  for (let w = 4; w >= 0; w--) {
    const until = new Date(now - w * 7 * 864e5);
    const since = new Date(until.getTime() - 7 * 864e5);
    const r = await fetch(`${API}/graphql`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        query: `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
          d: rumPageloadEventsAdaptiveGroups(limit: 200, filter: {datetime_geq: $since, datetime_leq: $until, requestHost_like: "%${zoneName}"}, orderBy: [date_ASC]) {
            count sum { visits } dimensions { date requestHost } } } } }`,
        variables: { acc: account, since: since.toISOString(), until: until.toISOString() },
      }),
    });
    const j = await r.json<{ data?: { viewer?: { accounts?: { d?: { count: number; sum: { visits: number }; dimensions: { date: string; requestHost: string } }[] }[] } }; errors?: unknown }>();
    const rows = j.data?.viewer?.accounts?.[0]?.d;
    if (!rows) console.log(`  week ending ${until.toISOString().slice(0, 10)}: ${JSON.stringify(j.errors).slice(0, 300)}`);
    else for (const x of rows) console.log(`  ${x.dimensions.date}  ${x.dimensions.requestHost.padEnd(16)} ${x.count}  ${x.sum.visits}`);
  }
}
