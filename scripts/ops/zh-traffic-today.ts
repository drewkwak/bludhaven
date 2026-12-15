// Today's Chinese-page loads by hour, path and browser family (zone + Web Analytics). Counts only.
const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN;
const zoneName = process.argv[2] ?? "";
const API = "https://api.cloudflare.com/client/v4", auth = { authorization: `Bearer ${token}` };
const gql = async (query: string, variables: any) => (await (await fetch(`${API}/graphql`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ query, variables }) })).json()) as any;
const zone = ((await (await fetch(`${API}/zones?name=${zoneName}`, { headers: auth })).json()) as any).result?.[0]?.id;
const until = new Date().toISOString(), since = new Date(Date.now() - 30 * 3600e3).toISOString();
const fam = (ua: string) => /xhsdiscover|XiaoHongShu/i.test(ua) ? "Xiaohongshu" : /MicroMessenger/i.test(ua) ? "WeChat" : /Instagram/.test(ua) ? "Instagram" : /FBAN|FBAV/.test(ua) ? "Facebook" : /PierInternal/.test(ua) ? "PierInternal" : /HeadlessChrome|Playwright/i.test(ua) ? "headless" : /CriOS|Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "other";
for (const like of ["/zh-hans%", "/zh-hant%"]) {
  const f = `datetime_geq: $since, datetime_leq: $until, edgeResponseContentTypeName: "html", verifiedBotCategory: "", requestSource: "eyeball", clientRequestPath_like: $like`;
  const r = await gql(`query($zone: String!, $since: Time!, $until: Time!, $like: String!) { viewer { zones(filter: {zoneTag: $zone}) {
    g: httpRequestsAdaptiveGroups(limit: 500, filter: {${f}}) { count dimensions { datetimeHour clientRequestPath userAgent } } } } }`, { zone, since, until, like });
  console.log(`== zone ${like} (last 30 h) ==`);
  for (const x of r.data?.viewer?.zones?.[0]?.g ?? []) {
    const ua = x.dimensions.userAgent;
    console.log(`${x.dimensions.datetimeHour.slice(5, 13)}Z ${x.dimensions.clientRequestPath.slice(0, 40).padEnd(40)} ${fam(ua).padEnd(12)} ${/iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : "desktop"} ${x.count}`);
  }
  if (r.errors) console.log(JSON.stringify(r.errors).slice(0, 300));
}
const r = await gql(`query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
  g: rumPageloadEventsAdaptiveGroups(limit: 200, filter: {datetime_geq: $since, datetime_leq: $until, requestPath_like: "/zh-%"}) { count dimensions { datetimeHour requestPath refererHost userAgentOS userAgentBrowser countryName } } } } }`, { acc: account, since, until });
console.log("== Web Analytics /zh-* (last 30 h) ==");
for (const x of r.data?.viewer?.accounts?.[0]?.g ?? []) { const d = x.dimensions; console.log(`${d.datetimeHour.slice(5, 13)}Z ${d.requestPath.slice(0, 40).padEnd(40)} ref:${d.refererHost || "-"} ${d.userAgentOS} ${d.userAgentBrowser} ${d.countryName} ${x.count}`); }
if (r.errors) console.log(JSON.stringify(r.errors).slice(0, 300));
