// Where one page's visitors come from: zone HTML requests to that path by app family, OS, country
// and ten-minute bucket, plus Web Analytics by referrer host and country. Prints aggregates only (counts, never ids).
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/story-sources.ts <zone> <path> [hours]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const [zoneName = "", path = "", hoursArg] = process.argv.slice(2);
const hours = Math.max(1, Math.min(24, Number(hoursArg ?? 8)));
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };
const until = new Date();
const since = new Date(until.getTime() - hours * 3600e3);
const span = { since: since.toISOString(), until: until.toISOString() };
console.log(`Path ${path}, last ${hours} h to ${until.toISOString()}\n`);
async function gql(query: string, variables: Record<string, unknown>) {
  const r = await fetch(`${API}/graphql`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  return (await r.json().catch(() => ({ errors: [{ message: `HTTP ${r.status}` }] }))) as any;
}
const families: [string, RegExp][] = [
  ["WeChat", /MicroMessenger/i], ["WeCom", /wxwork/i], ["Xiaohongshu", /xhsdiscover|XiaoHongShu/i], ["Weibo", /Weibo/i],
  ["Douyin/TikTok", /musical_ly|BytedanceWebview|aweme|TikTok|ByteLocale/i], ["Instagram", /Instagram/i],
  ["Facebook", /FBAN|FBAV|FB_IAB|FBIOS/i], ["Threads", /Barcelona/i], ["WhatsApp", /WhatsApp/i], ["LINE", /\bLine\//i],
  ["Telegram", /Telegram/i], ["Snapchat", /Snapchat/i], ["X/Twitter", /Twitter/i], ["Reddit app", /Reddit/i],
  ["LinkedIn", /LinkedInApp/i], ["Discord", /Discord/i], ["Google app", /GSA\//i], ["Gmail/Outlook", /Gmail|Outlook/i],
  ["KakaoTalk", /KAKAOTALK/i], ["QQ", /\bQQ\//i], ["UC/Baidu", /UCBrowser|baiduboxapp/i],
  ["Android WebView", /; wv\)/i], ["iOS webview (no Safari tag)", /AppleWebKit(?!.*Safari)/i],
  ["Safari", /Version\/[\d.]+.*Safari/i], ["Chrome", /Chrome|CriOS/i], ["Firefox", /Firefox|FxiOS/i],
];
const fam = (ua: string) => families.find(([, re]) => re.test(ua))?.[0] ?? "other";
const tally = (rows: { k: string; n: number }[], title: string, sortByKey = false) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.k, (m.get(r.k) ?? 0) + r.n);
  console.log(title);
  const list = [...m].sort((a, b) => (sortByKey ? a[0].localeCompare(b[0]) : b[1] - a[1]));
  for (const [k, n] of list.slice(0, 80)) console.log(`  ${k.padEnd(30)} ${n}`);
  console.log("");
};
const z = (await (await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: auth })).json()) as any;
const zone = z.result?.[0]?.id;
const f = `datetime_geq: $since, datetime_leq: $until, clientRequestPath: $path, edgeResponseContentTypeName: "html", verifiedBotCategory: "", requestSource: "eyeball"`;
for (const p of [path, `/es${path}`]) {
  const q = `query($zone: String!, $since: Time!, $until: Time!, $path: String!) { viewer { zones(filter: {zoneTag: $zone}) {
    ua: httpRequestsAdaptiveGroups(limit: 2000, filter: {${f}}) { count dimensions { userAgent } }
    country: httpRequestsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: {${f}}) { count dimensions { clientCountryName } }
    time: httpRequestsAdaptiveGroups(limit: 2000, orderBy: [datetimeFiveMinutes_ASC], filter: {${f}}) { count dimensions { datetimeFiveMinutes } } } } }`;
  const r = await gql(q, { zone, ...span, path: p });
  const a = r.data?.viewer?.zones?.[0];
  if (!a) { console.log(`zone ${p}: ${JSON.stringify(r.errors).slice(0, 400)}\n`); continue; }
  console.log(`== Zone HTML requests for ${p} ==`);
  tally(a.ua.map((x: any) => ({ k: fam(x.dimensions.userAgent), n: x.count })), "By app/browser family:");
  tally(a.ua.map((x: any) => ({ k: /iPhone|iPad/.test(x.dimensions.userAgent) ? "iOS" : /Android/.test(x.dimensions.userAgent) ? "Android" : "desktop/other", n: x.count })), "By OS:");
  tally(a.ua.map((x: any) => ({ k: x.dimensions.userAgent.match(/Language\/([\w-]+)/i)?.[1] ?? "-", n: x.count })), "In-app language tag:");
  tally(a.country.map((x: any) => ({ k: x.dimensions.clientCountryName, n: x.count })), "By country:");
  tally(a.time.map((x: any) => ({ k: String(x.dimensions.datetimeFiveMinutes).slice(5, 15) + String(x.dimensions.datetimeFiveMinutes).slice(15, 16).replace(/\d/, "0"), n: x.count })), "By 10 minutes (UTC):", true);
}
for (const field of ["clientRequestQuery", "clientRequestReferer", "clientRefererHost"]) {
  const q = `query($zone: String!, $since: Time!, $until: Time!, $path: String!) { viewer { zones(filter: {zoneTag: $zone}) {
    g: httpRequestsAdaptiveGroups(limit: 40, orderBy: [count_DESC], filter: {${f}}) { count dimensions { ${field} } } } } }`;
  const r = await gql(q, { zone, ...span, path });
  const g = r.data?.viewer?.zones?.[0]?.g;
  if (!g) { console.log(`${field}: unavailable\n`); continue; }
  tally(g.map((x: any) => ({ k: String(x.dimensions[field]).replace(/(fbclid|gclid|igsh|si|ttclid|mc_eid)=[^&]+/gi, "$1=…").slice(0, 80) || "(empty)", n: x.count })), `By ${field}:`);
}
{
  const q = `query($acc: String!, $since: Time!, $until: Time!, $path: String!) { viewer { accounts(filter: {accountTag: $acc}) {
    ref: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: {datetime_geq: $since, datetime_leq: $until, requestPath: $path}) { count dimensions { refererHost } }
    c: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: {datetime_geq: $since, datetime_leq: $until, requestPath: $path}) { count dimensions { countryName userAgentOS userAgentBrowser } } } } }`;
  const r = await gql(q, { acc: account, ...span, path });
  const a = r.data?.viewer?.accounts?.[0];
  if (!a) console.log(`Web Analytics: ${JSON.stringify(r.errors).slice(0, 400)}`);
  else {
    tally(a.ref.map((x: any) => ({ k: x.dimensions.refererHost || "(none)", n: x.count })), "Web Analytics referrer host:");
    tally(a.c.map((x: any) => ({ k: `${x.dimensions.countryName} ${x.dimensions.userAgentOS} ${x.dimensions.userAgentBrowser}`, n: x.count })), "Web Analytics country/OS/browser:");
  }
}
