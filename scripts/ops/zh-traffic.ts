// Chinese-reader signals on production, by UTC day: zone HTML loads of /zh-hans and /zh-hant, loads
// from China/Taiwan/Hong Kong/Macau/Singapore, loads from Chinese in-app browsers (Xiaohongshu,
// WeChat, Weibo, Douyin), Web Analytics referrers and the app's own "from" events. Counts only.
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… ANALYTICS_READ_TOKEN=… bun scripts/ops/zh-traffic.ts <zone> <dataset> [days]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const aeToken = process.env.ANALYTICS_READ_TOKEN;
const [zoneName = "", ds = "", daysArg] = process.argv.slice(2);
const days = Math.max(1, Math.min(14, Number(daysArg ?? 8)));
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };
async function gql(query: string, variables: Record<string, unknown>) {
  const r = await fetch(`${API}/graphql`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  return (await r.json().catch(() => ({ errors: [{ message: `HTTP ${r.status}` }] }))) as any;
}
const CN_APP: [string, RegExp][] = [["Xiaohongshu", /xhsdiscover|XiaoHongShu|xhs\//i], ["WeChat", /MicroMessenger/i], ["Weibo", /Weibo/i], ["Douyin", /aweme|Douyin/i], ["QQ/UC/Baidu", /\bQQ\/|MQQBrowser|UCBrowser|baiduboxapp/i]];
const CN_COUNTRY = new Set(["CN", "TW", "HK", "MO", "SG"]);
const z = (await (await fetch(`${API}/zones?name=${encodeURIComponent(zoneName)}`, { headers: auth })).json()) as any;
const zone = z.result?.[0]?.id;
const now = Date.now();
const dayStart = (i: number) => { const d = new Date(now); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() - i * 86400e3); };
console.log(`Up to ${new Date(now).toISOString()}, ${days} UTC days\n`);
console.log("day         allHTML  zh-hans  zh-hant  zhPathsByCountry           cnCountries(CN/TW/HK/MO/SG)  cnApps  appLangZh");
const appTotals = new Map<string, number>();
for (let i = days - 1; i >= 0; i--) {
  const since = dayStart(i).toISOString();
  const until = new Date(Math.min(now, dayStart(i).getTime() + 86400e3 - 1000)).toISOString();
  const f = `datetime_geq: $since, datetime_leq: $until, edgeResponseContentTypeName: "html", verifiedBotCategory: "", requestSource: "eyeball"`;
  const q = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
    all: httpRequestsAdaptiveGroups(limit: 1, filter: {${f}}) { count }
    hans: httpRequestsAdaptiveGroups(limit: 100, filter: {${f}, clientRequestPath_like: "/zh-hans%"}) { count dimensions { clientCountryName } }
    hant: httpRequestsAdaptiveGroups(limit: 100, filter: {${f}, clientRequestPath_like: "/zh-hant%"}) { count dimensions { clientCountryName } }
    country: httpRequestsAdaptiveGroups(limit: 300, orderBy: [count_DESC], filter: {${f}}) { count dimensions { clientCountryName } }
    ua: httpRequestsAdaptiveGroups(limit: 5000, filter: {${f}}) { count dimensions { userAgent } } } } }`;
  const r = await gql(q, { zone, since, until });
  const a = r.data?.viewer?.zones?.[0];
  if (!a) { console.log(`${since.slice(0, 10)}  zone: ${JSON.stringify(r.errors).slice(0, 300)}`); continue; }
  const sum = (xs: any[]) => xs.reduce((s, x) => s + x.count, 0);
  const zc = new Map<string, number>();
  for (const x of [...a.hans, ...a.hant]) zc.set(x.dimensions.clientCountryName, (zc.get(x.dimensions.clientCountryName) ?? 0) + x.count);
  const cn = a.country.filter((x: any) => CN_COUNTRY.has(x.dimensions.clientCountryName)).map((x: any) => `${x.dimensions.clientCountryName}:${x.count}`).join(" ") || "0";
  let apps = 0, langZh = 0;
  for (const x of a.ua) {
    const ua = x.dimensions.userAgent as string;
    const hit = CN_APP.find(([, re]) => re.test(ua));
    if (hit) { apps += x.count; appTotals.set(hit[0], (appTotals.get(hit[0]) ?? 0) + x.count); }
    if (/(Language|lang|NetType.*Language)\/zh/i.test(ua) || /\bzh[-_](CN|TW|HK|Hans|Hant)\b/.test(ua)) langZh += x.count;
  }
  console.log(`${since.slice(0, 10)}  ${String(sum(a.all)).padStart(7)}  ${String(sum(a.hans)).padStart(7)}  ${String(sum(a.hant)).padStart(7)}  ${[...zc].map(([k, n]) => `${k}:${n}`).join(" ").padEnd(26) || "-".padEnd(26)} ${cn.padEnd(28)} ${String(apps).padStart(6)}  ${String(langZh).padStart(9)}`);
}
console.log(`\nChinese in-app browsers over the window: ${[...appTotals].map(([k, n]) => `${k} ${n}`).join(", ") || "none"}\n`);
// Web Analytics (real browsers that ran the beacon): /zh pages, referrers, countries, per day.
console.log("Web Analytics per day: zh page loads | referrer hosts matching xiaohongshu/xhslink/rednote/weixin/weibo | CN/TW/HK loads");
for (let i = days - 1; i >= 0; i--) {
  const since = dayStart(i).toISOString();
  const until = new Date(Math.min(now, dayStart(i).getTime() + 86400e3 - 1000)).toISOString();
  const q = `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
    all: rumPageloadEventsAdaptiveGroups(limit: 1, filter: {datetime_geq: $since, datetime_leq: $until}) { count }
    zh: rumPageloadEventsAdaptiveGroups(limit: 1, filter: {datetime_geq: $since, datetime_leq: $until, requestPath_like: "/zh-%"}) { count }
    ref: rumPageloadEventsAdaptiveGroups(limit: 200, orderBy: [count_DESC], filter: {datetime_geq: $since, datetime_leq: $until}) { count dimensions { refererHost } }
    c: rumPageloadEventsAdaptiveGroups(limit: 200, orderBy: [count_DESC], filter: {datetime_geq: $since, datetime_leq: $until}) { count dimensions { countryName } } } } }`;
  const r = await gql(q, { acc: account, since, until });
  const a = r.data?.viewer?.accounts?.[0];
  if (!a) { console.log(`${since.slice(0, 10)}  WA: ${JSON.stringify(r.errors).slice(0, 300)}`); continue; }
  const refs = a.ref.filter((x: any) => /xiaohongshu|xhslink|rednote|weixin|qq\.com|weibo|douyin|baidu/i.test(x.dimensions.refererHost)).map((x: any) => `${x.dimensions.refererHost}:${x.count}`).join(" ") || "0";
  const cs = a.c.filter((x: any) => /China|Taiwan|Hong Kong|Macao|Macau|Singapore/i.test(x.dimensions.countryName)).map((x: any) => `${x.dimensions.countryName}:${x.count}`).join(" ") || "0";
  console.log(`${since.slice(0, 10)}  all ${a.all[0]?.count ?? 0}  zh ${a.zh[0]?.count ?? 0}  refs ${refs}  countries ${cs}`);
}
// The app's own visit events: "from" sources that look Chinese, and route "other" share (zh pages fold there).
if (aeToken && /^[a-z0-9_]+$/.test(ds)) {
  const sql = `SELECT toStartOfDay(timestamp) AS t, blob4 AS x, SUM(_sample_interval) AS n FROM ${ds}
    WHERE blob1 = 'from' AND timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY t, x ORDER BY t`;
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${aeToken}` }, body: `${sql} FORMAT JSON` });
  if (!r.ok) console.log(`\nAE: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  else {
    const { data } = (await r.json()) as { data: { t: string; x: string; n: number }[] };
    const byDay = new Map<string, { all: number; direct: number; cn: string[] }>();
    for (const row of data) {
      const d = String(row.t).slice(0, 10);
      const e = byDay.get(d) ?? { all: 0, direct: 0, cn: [] };
      e.all += Number(row.n);
      if (row.x === "direct") e.direct += Number(row.n);
      if (/xiaohongshu|xhslink|rednote|weixin|qq\.com|weibo|douyin|baidu/i.test(row.x)) e.cn.push(`${row.x}:${row.n}`);
      byDay.set(d, e);
    }
    console.log("\nApp visits (C12 from) per day: all | direct | Chinese-app referrers");
    for (const [d, e] of byDay) console.log(`${d}  ${String(e.all).padStart(5)}  ${String(e.direct).padStart(5)}  ${e.cn.join(" ") || "0"}`);
  }
}
