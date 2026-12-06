// Real visitors to production, counted three ways, hour by hour, to check one against another:
//   - Cloudflare Web Analytics (the beacon Cloudflare injects): page loads and visits per site;
//   - the app's own page-view events (Analytics Engine, ADR 0017), which skip internal visits;
//   - the zone's HTML responses to browsers that are not verified bots.
// Read-only. Prints counts, hosts and the first characters of a site tag (the tag is public: it
// is in every page's HTML), never an account or zone id.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/visits.ts <zone name> <app Worker> [hours]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const [zoneName = "", worker = "", hoursArg] = process.argv.slice(2);
const hours = Math.max(1, Math.min(72, Number(hoursArg ?? 24)));
if (!account || !token || !zoneName || !worker) {
  console.log(
    "usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/visits.ts <zone name> <app Worker> [hours]",
  );
  process.exit(2);
}
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };
const until = new Date();
const since = new Date(until.getTime() - hours * 3600e3);
const span = { since: since.toISOString(), until: until.toISOString() };
console.log(`Window: last ${hours} hours to ${until.toISOString()} (UTC)\n`);

type Row = { count: number; sum?: { visits: number }; dimensions: Record<string, string | number> };
type Gql = { data?: { viewer?: Record<string, Record<string, Row[]>[]> }; errors?: { message: string }[] };

async function gql(query: string, variables: Record<string, unknown>): Promise<Gql> {
  const r = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return (await r.json().catch(() => ({ errors: [{ message: `HTTP ${r.status}` }] }))) as Gql;
}
const fail = (what: string, e: unknown) => console.log(`${what}: unavailable (${JSON.stringify(e).slice(0, 400)})\n`);
const table = (title: string, rows: (string | number)[][]) => {
  console.log(title);
  if (!rows.length) console.log("  (none)");
  for (const r of rows) console.log("  " + r.map((c) => String(c).padEnd(18)).join(" "));
  console.log("");
};
const hour = (d: string | number | undefined) => String(d ?? "").slice(5, 16);

// 1. Web Analytics, every site in the account.
{
  const q = `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
    bySite: rumPageloadEventsAdaptiveGroups(limit: 100, filter: {datetime_geq: $since, datetime_leq: $until}) {
      count sum { visits } dimensions { siteTag requestHost } }
    byHour: rumPageloadEventsAdaptiveGroups(limit: 500, filter: {datetime_geq: $since, datetime_leq: $until}, orderBy: [datetimeHour_ASC]) {
      count sum { visits } dimensions { datetimeHour requestHost } }
    byBrowser: rumPageloadEventsAdaptiveGroups(limit: 50, filter: {datetime_geq: $since, datetime_leq: $until}, orderBy: [count_DESC]) {
      count dimensions { userAgentBrowser deviceType } } } } }`;
  const r = await gql(q, { acc: account, ...span });
  const a = r.data?.viewer?.accounts?.[0];
  if (!a) fail("Web Analytics", r.errors);
  else {
    const d = (x: Row, k: string) => x.dimensions[k] ?? "";
    table(
      "Web Analytics by site (host, tag, page loads, visits):",
      (a.bySite ?? []).map((x) => [
        d(x, "requestHost"),
        String(d(x, "siteTag")).slice(0, 6),
        x.count,
        x.sum?.visits ?? 0,
      ]),
    );
    table(
      "Web Analytics by hour (hour, host, page loads, visits):",
      (a.byHour ?? []).map((x) => [hour(d(x, "datetimeHour")), d(x, "requestHost"), x.count, x.sum?.visits ?? 0]),
    );
    table(
      "Web Analytics by browser:",
      (a.byBrowser ?? []).map((x) => [d(x, "userAgentBrowser"), d(x, "deviceType"), x.count]),
    );
  }
}

// 2. The app's own page views (internal visits are never written). blob1 kind, blob6 session.
{
  const ds = `${worker}_events`.replace(/[^a-z0-9_]/gi, "_");
  const sql = `SELECT toStartOfHour(timestamp) AS hour, SUM(_sample_interval) AS views, COUNT(DISTINCT blob6) AS sessions
    FROM ${ds} WHERE blob1 = 'view' AND timestamp > NOW() - INTERVAL '${hours}' HOUR GROUP BY hour ORDER BY hour`;
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: auth,
    body: sql,
  });
  if (!r.ok) fail("App page views", `${r.status} ${(await r.text()).slice(0, 300)}`);
  else {
    const rows = ((await r.json()) as { data: { hour: string; views: number; sessions: number }[] }).data;
    table(
      "App page-view events by hour (hour, views, daily sessions):",
      rows.map((x) => [hour(x.hour), x.views, x.sessions]),
    );
  }
}

// 3. The zone: HTML answered to browsers that are not verified bots, and the beacon's reports.
{
  const z = (await (await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: auth })).json()) as {
    result?: { id: string }[];
  };
  const zone = z.result?.[0]?.id;
  if (!zone) fail("Zone", "not found");
  else {
    const html = `datetime_geq: $since, datetime_leq: $until, edgeResponseContentTypeName: "html", verifiedBotCategory: "", requestSource: "eyeball"`;
    const q = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
      byHour: httpRequestsAdaptiveGroups(limit: 500, orderBy: [datetimeHour_ASC], filter: {${html}}) {
        count dimensions { datetimeHour clientRequestHTTPHost } }
      byBrowser: httpRequestsAdaptiveGroups(limit: 30, orderBy: [count_DESC], filter: {${html}}) {
        count dimensions { userAgentBrowser clientRequestHTTPHost } }
      rum: httpRequestsAdaptiveGroups(limit: 100, orderBy: [datetimeHour_ASC], filter: {datetime_geq: $since, datetime_leq: $until,
        clientRequestPath_like: "/cdn-cgi/rum%"}) {
        count dimensions { datetimeHour edgeResponseStatus } } } } }`;
    const r = await gql(q, { zone, ...span });
    const a = r.data?.viewer?.zones?.[0];
    if (!a) fail("Zone HTML", r.errors);
    else {
      const d = (x: Row, k: string) => x.dimensions[k] ?? "";
      table(
        "Zone HTML to non-bot browsers by hour:",
        (a.byHour ?? []).map((x) => [hour(d(x, "datetimeHour")), d(x, "clientRequestHTTPHost"), x.count]),
      );
      table(
        "Zone HTML to non-bot browsers by browser:",
        (a.byBrowser ?? []).map((x) => [d(x, "userAgentBrowser"), d(x, "clientRequestHTTPHost"), x.count]),
      );
      table(
        "Beacon reports (/cdn-cgi/rum) by hour and status:",
        (a.rum ?? []).map((x) => [hour(d(x, "datetimeHour")), d(x, "edgeResponseStatus"), x.count]),
      );
    }
  }
}

// 4. The last few hours in 15-minute steps, for matching a known visit against all three counts.
{
  const recent = {
    since: new Date(until.getTime() - Math.min(hours, 4) * 3600e3).toISOString(),
    until: until.toISOString(),
  };
  const fifteen = (d: string | number | undefined) => String(d ?? "").slice(11, 16);
  const r = await gql(
    `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
      rum: rumPageloadEventsAdaptiveGroups(limit: 500, filter: {datetime_geq: $since, datetime_leq: $until, requestHost: "${zoneName}"}, orderBy: [datetimeFifteenMinutes_ASC]) {
        count sum { visits } dimensions { datetimeFifteenMinutes deviceType userAgentBrowser } } } } }`,
    { acc: account, ...recent },
  );
  const rows = r.data?.viewer?.accounts?.[0]?.rum;
  if (!rows) fail("Recent Web Analytics", r.errors);
  else
    table(
      "Recent Web Analytics (UTC, device, browser, loads, visits):",
      rows.map((x) => [
        fifteen(x.dimensions.datetimeFifteenMinutes),
        x.dimensions.deviceType ?? "",
        x.dimensions.userAgentBrowser ?? "",
        x.count,
        x.sum?.visits ?? 0,
      ]),
    );

  const ds = `${worker}_events`.replace(/[^a-z0-9_]/gi, "_");
  const sql = `SELECT toStartOfFifteenMinutes(timestamp) AS t, blob3 AS device, SUM(_sample_interval) AS views, COUNT(DISTINCT blob6) AS sessions
    FROM ${ds} WHERE blob1 = 'view' AND timestamp > NOW() - INTERVAL '${Math.min(hours, 4)}' HOUR GROUP BY t, device ORDER BY t`;
  const e = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: auth,
    body: sql,
  });
  if (!e.ok) fail("Recent app views", e.status);
  else
    table(
      "Recent app page views (UTC, device, views, sessions):",
      ((await e.json()) as { data: { t: string; device: string; views: number; sessions: number }[] }).data.map((x) => [
        fifteen(x.t.replace(" ", "T")),
        x.device,
        x.views,
        x.sessions,
      ]),
    );

  const z = (await (await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: auth })).json()) as {
    result?: { id: string }[];
  };
  const zr = await gql(
    `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
      html: httpRequestsAdaptiveGroups(limit: 500, orderBy: [datetimeFifteenMinutes_ASC], filter: {datetime_geq: $since, datetime_leq: $until,
        edgeResponseContentTypeName: "html", verifiedBotCategory: "", requestSource: "eyeball", userAgentBrowser_neq: "Unknown"}) {
        count dimensions { datetimeFifteenMinutes userAgentBrowser clientDeviceType } } } } }`,
    { zone: z.result?.[0]?.id, ...recent },
  );
  const html = zr.data?.viewer?.zones?.[0]?.html;
  if (!html) fail("Recent zone HTML", zr.errors);
  else
    table(
      "Recent zone HTML, known browsers (UTC, browser, device, pages):",
      html.map((x) => [
        fifteen(x.dimensions.datetimeFifteenMinutes),
        x.dimensions.userAgentBrowser ?? "",
        x.dimensions.clientDeviceType ?? "",
        x.count,
      ]),
    );
}

// 5. User agents of the last hour's HTML requests from non-bot clients (agents are not personal).
{
  const z = (await (await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: auth })).json()) as {
    result?: { id: string }[];
  };
  const r = await gql(
    `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
      ua: httpRequestsAdaptiveGroups(limit: 40, orderBy: [count_DESC], filter: {datetime_geq: $since, datetime_leq: $until,
        edgeResponseContentTypeName: "html", verifiedBotCategory: ""}) {
        count dimensions { userAgent requestSource } } } } }`,
    {
      zone: z.result?.[0]?.id,
      since: new Date(until.getTime() - 3 * 3600e3).toISOString(),
      until: until.toISOString(),
    },
  );
  const ua = r.data?.viewer?.zones?.[0]?.ua;
  if (!ua) fail("User agents", r.errors);
  else
    table(
      "Last 3 hours' HTML by user agent (count, source, agent):",
      ua.map((x) => [x.count, x.dimensions.requestSource ?? "", String(x.dimensions.userAgent ?? "").slice(0, 150)]),
    );
}
export {};
