// One-off look at a short window of production traffic: who requested which path, minute by minute.
// Prints user agents, paths, statuses and short salted hashes of client addresses (to tell clients
// apart without printing them). Read-only.
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/window.ts <zone> <dataset> <since> <until> <path like>
import { createHash, randomBytes } from "node:crypto";
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
const token = process.env.CLOUDFLARE_API_TOKEN ?? "";
const read = process.env.ANALYTICS_READ_TOKEN || token;
const [zoneName = "", ds = "", since = "", until = "", like = "%suggest%"] = process.argv.slice(2);
const API = "https://api.cloudflare.com/client/v4";
const salt = randomBytes(8);
const h = (s: unknown) => (s ? createHash("sha256").update(salt).update(String(s)).digest("hex").slice(0, 6) : "");
async function gql(query: string, variables: Record<string, unknown>) {
  const r = await fetch(`${API}/graphql`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  return (await r.json()) as { data?: any; errors?: { message: string }[] };
}
const show = (title: string, rows: unknown[][] | undefined, errors?: unknown) => {
  console.log(`\n== ${title}`);
  if (!rows) return console.log("  unavailable", JSON.stringify(errors).slice(0, 500));
  if (!rows.length) console.log("  (none)");
  for (const r of rows) console.log("  " + r.map((c) => String(c ?? "")).join(" | "));
};
const z = (await (await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: { authorization: `Bearer ${token}` } })).json()) as any;
const zone = z.result?.[0]?.id;
const v = { zone, since, until };
const f = `datetime_geq: $since, datetime_leq: $until`;
const zq = async (title: string, filter: string, dims: string, map: (d: any, n: number) => unknown[], limit = 1000) => {
  const r = await gql(`query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
    x: httpRequestsAdaptiveGroups(limit: ${limit}, orderBy: [datetimeMinute_ASC], filter: {${f}${filter}}) { count dimensions { datetimeMinute ${dims} } } } } }`, v);
  const rows = r.data?.viewer?.zones?.[0]?.x as { count: number; dimensions: any }[] | undefined;
  show(title, rows?.map((x) => [String(x.dimensions.datetimeMinute).slice(11, 16), x.count, ...map(x.dimensions, x.count)]), r.errors);
};
await zq(`Zone requests matching ${like}`, `, clientRequestPath_like: "${like}"`,
  "clientRequestHTTPHost clientRequestPath clientRequestHTTPMethodName edgeResponseStatus requestSource verifiedBotCategory userAgent",
  (d) => [d.clientRequestHTTPHost, d.clientRequestHTTPMethodName, d.clientRequestPath, d.edgeResponseStatus, d.requestSource, d.verifiedBotCategory, String(d.userAgent).slice(0, 160)]);
await zq("Same, client/country/referer/query", `, clientRequestPath_like: "${like}"`,
  "clientIP clientCountryName clientRefererHost clientRequestQuery clientRequestPath",
  (d) => [h(d.clientIP), d.clientCountryName, d.clientRefererHost, d.clientRequestPath, String(d.clientRequestQuery ?? "").slice(0, 80)]);
await zq("All requests in window by client hash + UA (non-verified-bot)", `, verifiedBotCategory: ""`,
  "clientIP userAgent clientRequestPath edgeResponseStatus clientRequestHTTPHost",
  (d) => [h(d.clientIP), d.clientRequestHTTPHost, d.clientRequestPath.slice(0, 60), d.edgeResponseStatus, String(d.userAgent).slice(0, 110)], 2000);
// Web Analytics
{
  const r = await gql(`query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
    x: rumPageloadEventsAdaptiveGroups(limit: 500, orderBy: [datetimeMinute_ASC], filter: {${f}}) { count sum { visits } dimensions { datetimeMinute requestHost requestPath refererHost userAgentBrowser userAgentOS deviceType countryName } } } } }`, { acc: account, since, until });
  const rows = r.data?.viewer?.accounts?.[0]?.x as any[] | undefined;
  show("Web Analytics page loads", rows?.map((x) => [String(x.dimensions.datetimeMinute).slice(11, 16), x.count, x.sum?.visits, x.dimensions.requestHost, x.dimensions.requestPath, x.dimensions.refererHost, x.dimensions.userAgentBrowser, x.dimensions.userAgentOS, x.dimensions.deviceType, x.dimensions.countryName]), r.errors);
}
// App events
{
  const t = (s: string) => s.slice(0, 19).replace("T", " ");
  const sql = `SELECT timestamp AS t, blob1 AS k, blob2 AS r, blob3 AS d, blob4 AS x, blob5 AS v, blob6 AS s, double2 AS i FROM ${ds}
    WHERE timestamp >= toDateTime('${t(since)}') AND timestamp <= toDateTime('${t(until)}') ORDER BY t LIMIT 2000`;
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${read}` }, body: sql });
  if (!r.ok) show("App events", undefined, `${r.status} ${(await r.text()).slice(0, 300)}`);
  else show("App events (time, kind, route, device, detail, visit, session, order)", ((await r.json()) as any).data.map((x: any) => [x.t, x.k, x.r, x.d, String(x.x).slice(0, 60), h(x.v), h(x.s), x.i]));
}
