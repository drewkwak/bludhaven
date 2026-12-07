// Page loads of the story pages (/s/*) as the zone saw them: HTML answered to browsers that are
// not verified bots, by path, device and hour. A cross-check for Web Analytics, which a page's own
// policy can block. Visits marked internal by cookie cannot be told apart here; ones sent with the
// PierInternal User-Agent are left out. Read-only; prints counts, never ids.
//
//   CLOUDFLARE_API_TOKEN=… bun scripts/ops/story-hits.ts <zone name> [hours]
const token = process.env.CLOUDFLARE_API_TOKEN;
const [zoneName = "", hoursArg] = process.argv.slice(2);
const hours = Math.max(1, Math.min(168, Number(hoursArg ?? 48)));
if (!token || !zoneName) {
  console.log("usage: CLOUDFLARE_API_TOKEN=… bun scripts/ops/story-hits.ts <zone name> [hours]");
  process.exit(2);
}
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };
type Row = { count: number; dimensions: Record<string, string | number> };
const z = await (
  await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: auth })
).json<{
  result?: { id: string }[];
}>();
const zone = z.result?.[0]?.id;
if (!zone) {
  console.log("zone not found");
  process.exit(1);
}
const totals = new Map<string, number>();
const rows: string[] = [];
const uas = new Map<string, number>();
const end = Date.now();
// The free plan answers at most a day per query, so the window goes a day at a time.
for (let t = end - hours * 3600e3; t < end; t += 86_400e3) {
  const since = new Date(t).toISOString();
  const until = new Date(Math.min(t + 86_400e3, end)).toISOString();
  const f = `datetime_geq: $since, datetime_lt: $until, edgeResponseContentTypeName: "html", verifiedBotCategory: "", requestSource: "eyeball", clientRequestPath_like: "/s/%", userAgent_notlike: "%PierInternal%"`;
  const q = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
    byPath: httpRequestsAdaptiveGroups(limit: 2000, orderBy: [datetimeHour_ASC], filter: {${f}}) {
      count dimensions { datetimeHour clientRequestPath clientDeviceType edgeResponseStatus } }
    byUa: httpRequestsAdaptiveGroups(limit: 40, orderBy: [count_DESC], filter: {${f}}) {
      count dimensions { userAgentBrowser userAgentOS } } } } }`;
  const r = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ query: q, variables: { zone, since, until } }),
  });
  const j = await r.json<{ data?: { viewer?: { zones?: Record<string, Row[]>[] } }; errors?: unknown }>();
  const a = j.data?.viewer?.zones?.[0];
  if (!a) {
    console.log(`${since}: unavailable ${JSON.stringify(j.errors).slice(0, 300)}`);
    continue;
  }
  for (const x of a.byPath ?? []) {
    const d = x.dimensions;
    const path = String(d.clientRequestPath).replace(/\/$/, "");
    if (Number(d.edgeResponseStatus) !== 200) continue;
    totals.set(path, (totals.get(path) ?? 0) + x.count);
    rows.push(`${String(d.datetimeHour).slice(0, 13)}Z  ${path}  ${String(d.clientDeviceType)}  ${x.count}`);
  }
  for (const x of a.byUa ?? []) {
    const k = `${String(x.dimensions.userAgentBrowser)} / ${String(x.dimensions.userAgentOS)}`;
    uas.set(k, (uas.get(k) ?? 0) + x.count);
  }
}
console.log(`Story page loads (HTML 200, non-bot browsers), last ${hours} h to ${new Date(end).toISOString()}:`);
for (const [p, n] of [...totals].sort((a, b) => b[1] - a[1])) console.log(`  ${p}  ${n}`);
console.log("\nBy browser / OS:");
for (const [k, n] of [...uas].sort((a, b) => b[1] - a[1])) console.log(`  ${k}  ${n}`);
console.log("\nBy hour, path and device:");
for (const r of rows) console.log(`  ${r}`);
