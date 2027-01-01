// One page's slow loads in Web Analytics: every load of the path (folded to a page kind when it is
// a record page) with its time, device, browser, OS, country, LCP and the LCP element's selector,
// plus first-byte and render timings. Prints no ids: selectors are CSS paths, countries are names.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/rum-detail.ts <host> <path> [hours] [zone log hours]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const [host = "", path = "/", hoursArg] = process.argv.slice(2);
const hours = Math.max(1, Math.min(24 * 30, Number(hoursArg ?? 72)));
if (!account || !token || !host) {
  console.log(
    "usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/rum-detail.ts <host> <path> [hours]",
  );
  process.exit(2);
}
type Gql<T> = { data?: T; errors?: { message: string }[] };
async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<Gql<T>> {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return r.json<Gql<T>>().catch((): Gql<T> => ({ errors: [{ message: `HTTP ${r.status}` }] }));
}
const fields = async (type: string) => {
  const r = await gql<{ __type: { fields?: { name: string }[] } | null }>(
    `{ __type(name: "${type}") { fields { name } } }`,
  );
  return (r.data?.__type?.fields ?? []).map((f) => f.name);
};
const dims = await fields("AccountRumWebVitalsEventsAdaptiveGroupsDimensions");
console.log(`dimensions: ${dims.join(",")}\n`);
// Keep what explains a slow load and names nobody; at most 30 fields a query.
const wanted = [
  "datetimeHour",
  "deviceType",
  "userAgentBrowser",
  "browserVersion",
  "userAgentOS",
  "countryName",
  "connectionType",
  "largestContentfulPaintElement",
  "largestContentfulPaintObjectType",
  "largestContentfulPaintPath",
  "lcpElement",
  "lcpUrl",
  "cumulativeLayoutShiftElement",
  "refererHost",
  "bot",
];
const pick = wanted.filter((f) => dims.includes(f));
const until = new Date();
const since = new Date(until.getTime() - hours * 3600e3);
const q = `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
  v: rumWebVitalsEventsAdaptiveGroups(limit: 200, orderBy: [datetimeHour_ASC], filter: {datetime_geq: $since, datetime_leq: $until, requestHost: "${host}", requestPath: "${path}"}) {
    count sum { lcpGood lcpNeedsImprovement lcpPoor }
    quantiles { largestContentfulPaintP50 timeToFirstByteP50 firstContentfulPaintP50 lcpResourceLoadDelayP50 lcpResourceLoadTimeP50 lcpElementRenderDelayP50 }
    dimensions { ${pick.join(" ")} } } } } }`;
type Row = {
  count: number;
  sum?: Record<string, number>;
  quantiles?: Record<string, number | null>;
  dimensions: Record<string, string | number>;
};
const r = await gql<{ viewer?: { accounts?: { v?: Row[] }[] } }>(q, {
  acc: account,
  since: since.toISOString(),
  until: until.toISOString(),
});
const rows = r.data?.viewer?.accounts?.[0]?.v ?? [];
if (!rows.length) {
  console.log(`no rows (${JSON.stringify(r.errors ?? []).slice(0, 500)})`);
  process.exit(0);
}
const ms = (v: number | null | undefined) => (v == null || v < 0 ? "–" : `${Math.round(v / 1000)}`);
console.log(
  `${host}${path}, last ${hours} h (UTC). Timings are p50 ms within each group: lcp / ttfb / fcp / resource delay / resource load / render delay.`,
);
console.log(`| n | good/ni/poor | lcp | ttfb | fcp | resDelay | resLoad | render | ${pick.join(" | ")} |`);
for (const x of rows) {
  const s = x.sum ?? {};
  const q2 = x.quantiles ?? {};
  console.log(
    `| ${x.count} | ${s.lcpGood ?? 0}/${s.lcpNeedsImprovement ?? 0}/${s.lcpPoor ?? 0} | ${ms(q2.largestContentfulPaintP50)} | ${ms(q2.timeToFirstByteP50)} | ${ms(q2.firstContentfulPaintP50)} | ${ms(q2.lcpResourceLoadDelayP50)} | ${ms(q2.lcpResourceLoadTimeP50)} | ${ms(q2.lcpElementRenderDelayP50)} | ${pick.map((f) => String(x.dimensions[f] ?? "").slice(0, 80)).join(" | ")} |`,
  );
}
export {};

// The zone's own log of the same path: who asked for it, by user agent (agents are not personal).
{
  const zone = await (
    await fetch(`https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(host)}`, {
      headers: { authorization: `Bearer ${token}` },
    })
  ).json<{ result?: { id: string }[] }>();
  // Only the last few hours: the log is by hour and agent, so a long window is cut off at 200 rows.
  const zs = new Date(until.getTime() - Number(process.argv[5] ?? 3) * 3600e3);
  const z = await gql<{
    viewer?: { zones?: { h?: { count: number; dimensions: Record<string, string | number> }[] }[] };
  }>(
    `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
      h: httpRequestsAdaptiveGroups(limit: 200, orderBy: [datetimeHour_ASC], filter: {datetime_geq: $since, datetime_leq: $until,
        clientRequestPath: "${path}", requestSource: "eyeball", userAgent_like: "%Linux x86_64%"}) {
        count dimensions { datetimeHour edgeResponseStatus clientCountryName clientDeviceType verifiedBotCategory userAgent } } } } }`,
    { zone: zone.result?.[0]?.id, since: zs.toISOString(), until: until.toISOString() },
  );
  const h = z.data?.viewer?.zones?.[0]?.h;
  if (!h) console.log(`zone log: unavailable (${JSON.stringify(z.errors ?? []).slice(0, 300)})`);
  else {
    console.log(`\nZone requests for ${path} (hour, status, country, device, bot category, count, agent):`);
    for (const x of h)
      console.log(
        `  ${String(x.dimensions.datetimeHour).slice(5, 13)} ${x.dimensions.edgeResponseStatus} ${x.dimensions.clientCountryName} ${x.dimensions.clientDeviceType} ${String(x.dimensions.verifiedBotCategory ?? "") === "" ? "-" : String(x.dimensions.verifiedBotCategory)} ${x.count} ${String(x.dimensions.userAgent).slice(0, 160)}`,
      );
  }
}
