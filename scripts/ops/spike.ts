// What is behind a jump in visits: today against the days before, by hour, source, landing page,
// country and browser, and who sends the app's own visit events (to tell scripts from people).
// Read-only; aggregates only: record pages are folded to their kind and no address or id is printed.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/spike.ts <zone name> <events dataset> [start, ISO]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const [host = "", ds = "", startArg] = process.argv.slice(2);
// Without a start, 05:00 UTC today or yesterday: midnight in New York, an hour off in summer.
const start = new Date(startArg ?? `${new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10)}T05:00:00Z`);
if (!account || !token || !host || !/^[a-z0-9_]+$/.test(ds) || Number.isNaN(start.getTime())) {
  console.log("usage: bun scripts/ops/spike.ts <zone name> <events dataset> [start, ISO]");
  process.exit(2);
}
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };
const until = new Date();
const t = (d: Date) => `toDateTime('${d.toISOString().slice(0, 19).replace("T", " ")}')`;
type Cell = string | number;
const table = (title: string, rows: Cell[][]) => {
  console.log(`\n## ${title}`);
  for (const r of rows) console.log(r.join(" | "));
  if (!rows.length) console.log("(none)");
};
async function sql(title: string, q: string, map?: (r: Record<string, Cell>) => Cell[]) {
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: auth, body: q });
  if (!r.ok) return console.log(`\n## ${title}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  const { data } = await r.json<{ data: Record<string, Cell>[] }>();
  if (title) table(title, data.map(map ?? ((x) => Object.values(x))));
  return data;
}
const since = `timestamp >= ${t(start)}`;
const from = `FROM ${ds} WHERE blob1 = 'from'`;
const N = "SUM(_sample_interval) AS n";
await sql(
  "Visits by day, New York (shifted 5 h)",
  `SELECT toStartOfDay(timestamp - INTERVAL '5' HOUR) AS d, ${N} ${from} AND timestamp > NOW() - INTERVAL '21' DAY GROUP BY d ORDER BY d`,
);
await sql(
  "Visits by hour, last 3 days (UTC), by source",
  `SELECT toStartOfHour(timestamp) AS h, blob4 AS src, ${N} ${from} AND timestamp > NOW() - INTERVAL '3' DAY GROUP BY h, src ORDER BY h`,
);
await sql(
  "Today: source, device, language",
  `SELECT blob4 AS src, blob3 AS dev, blob7 AS lang, ${N} ${from} AND ${since} GROUP BY src, dev, lang ORDER BY n DESC LIMIT 60`,
);

// Each visit today, in memory: what it opened first and how many pages it saw.
type Ev = { v: string; t: string; k: string; x: string; d: string; i: number };
const evs = (await sql(
  "",
  `SELECT blob5 AS v, timestamp AS t, blob1 AS k, blob4 AS x, blob3 AS d, double2 AS i FROM ${ds} WHERE blob1 IN ('view','from') AND blob5 != '' AND ${since} ORDER BY t, i LIMIT 10000`,
)) as unknown as Ev[] | undefined;
const visits = new Map<string, Ev[]>();
for (const e of evs ?? []) visits.set(e.v, [...(visits.get(e.v) ?? []), e]);
const fold = (p: string) =>
  p.replace(/^(\/(?:es|zh-hans|zh-hant))?\/(?!s\/)([a-z-]+)\/.+$/, "$1/$2/…").split("?")[0] ?? p;
const tally = (title: string, key: (v: Ev[]) => string, top = 50) => {
  const m = new Map<string, number>();
  for (const v of visits.values()) m.set(key(v), (m.get(key(v)) ?? 0) + 1);
  table(title, [...m].sort((a, b) => b[1] - a[1]).slice(0, top));
};
const src = (v: Ev[]) => v.find((e) => e.k === "from")?.x ?? "none";
const views = (v: Ev[]) => v.filter((e) => e.k === "view");
console.log(`\n${visits.size} visits with an id, ${evs?.length ?? 0} events`);
tally("Today: source, device, first page", (v) => `${src(v)} | ${v[0]?.d} | ${fold(views(v)[0]?.x ?? "none")}`);
tally("Today: source, pages seen", (v) => `${src(v)} | ${Math.min(views(v).length, 6)}`);
await sql("Today: every event kind", `SELECT blob1 AS k, ${N} FROM ${ds} WHERE ${since} GROUP BY k ORDER BY n DESC`);
await sql(
  "Today: story reads by seconds and depth",
  `SELECT blob4 AS x, ${N} FROM ${ds} WHERE blob1 = 'read' AND ${since} GROUP BY x ORDER BY n DESC LIMIT 60`,
);

type Row = { count: number; sum?: { visits: number }; dimensions: Record<string, Cell> };
async function gql(
  title: string,
  scope: "accounts" | "zones",
  tag: string,
  node: string,
  filter: string,
  dims: string[],
  a = start,
  limit = 60,
  order = "count_DESC",
) {
  const key = scope === "zones" ? "zoneTag" : "accountTag";
  const query = `query($a: Time!, $b: Time!) { viewer { ${scope}(filter: {${key}: "${tag}"}) { r: ${node}(limit: ${limit}, orderBy: [${order}], filter: {datetime_geq: $a, datetime_leq: $b, ${filter}}) { count ${scope === "accounts" ? "sum { visits }" : ""} dimensions { ${dims.join(" ")} } } } } }`;
  const r = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { a: a.toISOString(), b: until.toISOString() } }),
  });
  const j = await r.json<{ data?: { viewer?: Record<string, { r: Row[] }[]> }; errors?: { message: string }[] }>();
  const rows = j.data?.viewer?.[scope]?.[0]?.r;
  if (!rows) console.log(`\n## ${title}: ${JSON.stringify(j.errors).slice(0, 300)}`);
  return rows ?? [];
}
const RUM = "rumPageloadEventsAdaptiveGroups";
const rum = async (title: string, dims: string[], a = start, limit = 60, order = "count_DESC") => {
  const rows = await gql(title, "accounts", account, RUM, `requestHost: "${host}"`, dims, a, limit, order);
  const m = new Map<string, [number, number]>();
  for (const x of rows) {
    const k = dims.map((d) => (d === "requestPath" ? fold(String(x.dimensions[d])) : x.dimensions[d])).join(" | ");
    const [n, v] = m.get(k) ?? [0, 0];
    m.set(k, [n + x.count, v + (x.sum?.visits ?? 0)]);
  }
  table(
    `Web Analytics: ${title} (loads, visits)`,
    [...m].map(([k, v]) => [k, ...v]),
  );
};
await rum("by day", ["date"], new Date(until.getTime() - 21 * 864e5), 40, "date_ASC");
await rum("by hour, 2 days", ["datetimeHour"], new Date(until.getTime() - 2 * 864e5), 60, "datetimeHour_ASC");
await rum("page", ["requestPath"], start, 500);
await rum("referrer", ["refererHost"]);
await rum("country, device", ["countryName", "deviceType"]);
await rum("browser, system", ["userAgentBrowser", "userAgentOS", "deviceType"]);

// Who posts the visit events: agents and countries, and how many addresses they come from.
const zones = await (
  await fetch(`${API}/zones?name=${encodeURIComponent(host)}`, { headers: auth })
).json<{ result?: { id: string }[] }>();
const zone = zones.result?.[0]?.id ?? "";
const POST = `clientRequestPath: "/api/v1/events", requestSource: "eyeball", clientRequestHTTPMethodName: "POST"`;
const H = "httpRequestsAdaptiveGroups";
for (const [title, dims] of [
  ["hour", ["datetimeHour"]],
  ["country", ["clientCountryName"]],
  ["agent", ["userAgent"]],
  ["bot category, status", ["verifiedBotCategory", "edgeResponseStatus"]],
] as [string, string[]][]) {
  const rows = await gql(title, "zones", zone, H, POST, dims, start, 60);
  table(
    `Event posts by ${title}`,
    rows.map((x) => [x.count, ...dims.map((d) => String(x.dimensions[d]).slice(0, 170))]),
  );
}
const ips = await gql("addresses", "zones", zone, H, POST, ["clientIP", "clientCountryName", "userAgent"], start, 5000);
const by = new Map<string, number>();
for (const x of ips) by.set(String(x.dimensions.clientIP), (by.get(String(x.dimensions.clientIP)) ?? 0) + x.count);
const counts = [...by.values()].sort((a, b) => b - a);
table("Addresses posting events", [
  ["addresses", by.size],
  ["busiest, posts each", counts.slice(0, 15).join(",")],
]);

// The agent behind most posts: when it first showed up, what it asks for, and whose networks it is on.
// Networks are matched on this machine against a public table, so no address is sent anywhere.
const posts = new Map<string, number>();
for (const x of ips)
  posts.set(String(x.dimensions.userAgent), (posts.get(String(x.dimensions.userAgent)) ?? 0) + x.count);
const top = [...posts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
const UA = `requestSource: "eyeball", userAgent: ${JSON.stringify(top)}`;
const day = 864e5;
const [days, hoursOf, status, paths, v4] = await Promise.all([
  Promise.all(
    [...Array(7)].map(async (_, i) => {
      const a = new Date(start.getTime() - (6 - i) * day);
      const r = await gql(
        "day",
        "zones",
        zone,
        H,
        `${POST}, datetime_lt: "${new Date(a.getTime() + day).toISOString()}", userAgent: ${JSON.stringify(top)}`,
        ["date"],
        a,
        10,
      );
      return [a.toISOString().slice(0, 10), r.reduce((n, x) => n + x.count, 0)];
    }),
  ),
  gql(
    "hours",
    "zones",
    zone,
    H,
    `${UA}, edgeResponseContentTypeName: "html"`,
    ["datetimeHour"],
    start,
    50,
    "datetimeHour_ASC",
  ),
  gql("status", "zones", zone, H, UA, ["edgeResponseContentTypeName", "edgeResponseStatus"], start, 40),
  gql(
    "paths",
    "zones",
    zone,
    H,
    `${UA}, edgeResponseContentTypeName: "html"`,
    ["clientRequestPath", "edgeResponseStatus"],
    start,
    5000,
  ),
  fetch("https://iptoasn.com/data/ip2asn-v4.tsv.gz").then((r) => r.arrayBuffer()),
]);
console.log(`\nBusiest agent: ${top}`);
table("Its event posts by day, each from 05:00 UTC", days);
table(
  "Its pages by hour (UTC)",
  hoursOf.map((x) => [x.dimensions.datetimeHour ?? "", x.count]),
);
table(
  "Its requests by type and status",
  status.map((x) => [...Object.values(x.dimensions), x.count]),
);
const kinds = new Map<string, number>();
for (const x of paths) {
  const k = `${fold(String(x.dimensions.clientRequestPath))} | ${x.dimensions.edgeResponseStatus}`;
  kinds.set(k, (kinds.get(k) ?? 0) + x.count);
}
table("Its pages by kind and status", [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 20));
console.log(`different pages: ${new Set(paths.map((x) => x.dimensions.clientRequestPath)).size}`);
const num = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
const nets = new TextDecoder()
  .decode(Bun.gunzipSync(new Uint8Array(v4)))
  .split("\n")
  .map((l) => l.split("\t"));
const names = new Map<string, number>();
for (const ip of new Set(ips.filter((x) => x.dimensions.userAgent === top).map((x) => String(x.dimensions.clientIP)))) {
  const n = ip.includes(":") ? Number.NaN : num(ip);
  const net = nets.find(([a, b]) => num(a ?? "") <= n && n <= num(b ?? ""));
  const name = net ? `AS${net[2]} ${net[4]}` : "IPv6 or unknown";
  names.set(name, (names.get(name) ?? 0) + 1);
}
table("Its addresses by network", [...names].sort((a, b) => b[1] - a[1]).slice(0, 25));
export {};
