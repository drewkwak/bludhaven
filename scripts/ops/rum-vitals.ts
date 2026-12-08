// Core Web Vitals as Cloudflare Web Analytics sees them (the beacon Cloudflare injects), for one
// host: the share of good / needs-improvement / poor loads and the 75th percentile per metric, by
// page kind and device. This is the same data as the dashboard's Core Web Vitals tab. Paths are
// folded into page kinds (/b/:id) before printing, so no building or place is ever named.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/rum-vitals.ts <host> [days]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const [host = "", daysArg] = process.argv.slice(2);
const days = Math.max(1, Math.min(30, Number(daysArg ?? 7)));
if (!account || !token || !host) {
  console.log("usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/rum-vitals.ts <host> [days]");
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
// The node's field names, read from the schema so a renamed field shows up as a message, not a crash.
const fields = async (type: string) => {
  const r = await gql<{ __type: { fields?: { name: string }[] } | null }>(
    `{ __type(name: "${type}") { fields { name } } }`,
  );
  return (r.data?.__type?.fields ?? []).map((f) => f.name);
};
const base = "AccountRumWebVitalsEventsAdaptiveGroups";
const [sums, quants] = await Promise.all([fields(`${base}Sum`), fields(`${base}Quantiles`)]);
const want = (list: string[], re: RegExp) => list.filter((f) => re.test(f));
const sumF = want(sums, /^(lcp|cls|inp)(Good|NeedsImprovement|Poor)$/);
// The API takes at most 30 fields a query.
const qF = want(quants, /^(largestContentfulPaint|interactionToNextPaint|cumulativeLayoutShift|timeToFirstByte)P75$/);
if (!sumF.length && !qF.length)
  console.log(`schema fields not found (sum: ${sums.length}, quantiles: ${quants.length})`);
type Row = {
  count: number;
  sum?: Record<string, number>;
  quantiles?: Record<string, number | null>;
  dimensions: { requestPath: string; deviceType: string };
};
const until = new Date();
const since = new Date(until.getTime() - days * 86400e3);
const r = await gql<{ viewer?: { accounts?: { v?: Row[] }[] } }>(
  `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
    v: rumWebVitalsEventsAdaptiveGroups(limit: 5000, filter: {datetime_geq: $since, datetime_leq: $until, requestHost: "${host}"}) {
      count ${sumF.length ? `sum { ${sumF.join(" ")} }` : ""} ${qF.length ? `quantiles { ${qF.join(" ")} }` : ""} dimensions { requestPath deviceType } } } } }`,
  { acc: account, since: since.toISOString(), until: until.toISOString() },
);
const rows = r.data?.viewer?.accounts?.[0]?.v ?? [];
if (!rows.length) {
  console.log(`no Web Analytics vitals rows (${JSON.stringify(r.errors ?? []).slice(0, 400)})`);
  process.exit(0);
}
const kind = (p: string) => {
  const s = p.replace(/^\/es(?=\/|$)/, "") || "/";
  const m = s.match(/^\/(b|n|t|z|o|biz|s|c|p)\/[^/]+/);
  if (m) return `/${m[1]}/:id`;
  return s.split("/").length > 2 ? `/${s.split("/")[1]}/…` : s;
};
// Merge into page kind × device. Quantiles can't be merged exactly, so p75 is the count-weighted
// mean of the per-path p75s (marked ~); the good/poor shares are exact.
type Acc = { n: number; s: Record<string, number>; q: Record<string, [number, number]> };
const by = new Map<string, Acc>();
const add = (k: string, x: Row) => {
  const a = by.get(k) ?? { n: 0, s: {}, q: {} };
  a.n += x.count;
  for (const [f, v] of Object.entries(x.sum ?? {})) a.s[f] = (a.s[f] ?? 0) + Number(v);
  for (const [f, v] of Object.entries(x.quantiles ?? {})) {
    // -1 means no sample for that path.
    if (v == null || !Number.isFinite(Number(v)) || Number(v) < 0) continue;
    const [w, t] = a.q[f] ?? [0, 0];
    a.q[f] = [w + x.count, t + x.count * Number(v)];
  }
  by.set(k, a);
};
for (const x of rows) {
  add(`${kind(x.dimensions.requestPath)} | ${x.dimensions.deviceType}`, x);
  add(`(all) | ${x.dimensions.deviceType}`, x);
}
const share = (a: Acc, m: string) => {
  const g = a.s[`${m}Good`] ?? 0,
    ni = a.s[`${m}NeedsImprovement`] ?? 0,
    p = a.s[`${m}Poor`] ?? 0;
  const t = g + ni + p;
  return t ? `${Math.round((100 * g) / t)}/${Math.round((100 * ni) / t)}/${Math.round((100 * p) / t)} of ${t}` : "–";
};
const p75 = (a: Acc, re: RegExp) => {
  const f = Object.keys(a.q).find((k) => re.test(k));
  if (!f) return "–";
  const [w = 0, t = 0] = a.q[f] ?? [];
  const v = t / w;
  // Times come in microseconds.
  return /cumulative|cls/i.test(f) ? `~${v.toFixed(2)}` : `~${Math.round(v / 1000)} ms`;
};
console.log(`Web Analytics Core Web Vitals, ${host}, last ${days} days. Shares are good/needs work/poor %.`);
console.log("| Page | Device | Loads | LCP share | LCP p75 | INP share | INP p75 | CLS share | CLS p75 | TTFB p75 |");
console.log("|---|---|---|---|---|---|---|---|---|---|");
for (const [k, a] of [...by].sort((x, y) => y[1].n - x[1].n)) {
  if (a.n < 3) continue;
  const [page, dev] = k.split(" | ");
  console.log(
    `| \`${page}\` | ${dev} | ${a.n} | ${share(a, "lcp")} | ${p75(a, /^(largestContentfulPaint|lcp)/i)} | ${share(a, "inp")} | ${p75(a, /^(interactionToNextPaint|inp)/i)} | ${share(a, "cls")} | ${p75(a, /^(cumulativeLayoutShift|cls)/i)} | ${p75(a, /^timeToFirstByte/i)} |`,
  );
}
export {};
