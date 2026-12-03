// Real-user Core Web Vitals (features/perf): the 75th percentile of each metric over the last days,
// by route shape and device, from the Workers Analytics Engine dataset the app Worker writes to.
// Google judges a page by its p75, so that is the number here. Needs an API token with Account
// Analytics Read, and prints nothing personal (the beacons hold none).
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/perf/field.ts bludhaven-web-staging [days]
const dataset = (process.argv[2] ?? "").replace(/[^a-z0-9_]/gi, "_").replace(/(_vitals)?$/, "_vitals");
const days = Math.max(1, Math.min(90, Number(process.argv[3] ?? 7)));
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!process.argv[2] || !account || !token) {
  console.log("usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/perf/field.ts <app Worker name> [days]");
  process.exit(2);
}

import { syncIssue } from "./issue";

// Good / poor thresholds (web.dev). CLS is stored in thousandths.
const GOOD: Record<string, [number, number]> = { LCP: [2500, 4000], INP: [200, 500], CLS: [100, 250], FCP: [1800, 3000], TTFB: [800, 1800] };
const sql = `SELECT blob2 AS route, blob3 AS device, blob1 AS metric, quantileExactWeighted(0.75)(double1, _sample_interval) AS p75,
  SUM(_sample_interval) AS n FROM ${dataset} WHERE timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY route, device, metric ORDER BY route, device, metric`;
const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: sql });
if (!r.ok) {
  console.log(`field: the SQL API answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
  process.exit(1);
}
const { data } = (await r.json()) as { data: { route: string; device: string; metric: string; p75: number; n: number }[] };
const rows = new Map<string, Record<string, { p75: number; n: number }>>();
for (const d of data) {
  const k = `${d.route} | ${d.device}`;
  rows.set(k, { ...rows.get(k), [d.metric]: { p75: Number(d.p75), n: Number(d.n) } });
}
const cell = (m: string, x?: { p75: number }) => {
  if (!x) return "–";
  const [good, poor] = GOOD[m]!;
  const v = m === "CLS" ? (x.p75 / 1000).toFixed(2) : `${Math.round(x.p75)}`;
  return `${v} ${x.p75 <= good ? "good" : x.p75 <= poor ? "needs work" : "poor"}`;
};
const table = [
  `Real visits, last ${days} days, 75th percentile (ms; CLS unitless).`,
  "",
  "| Route | Device | Views | LCP | INP | CLS | FCP | TTFB |",
  "|---|---|---|---|---|---|---|---|",
  ...[...rows].map(([k, m]) => `| \`${k.split(" | ")[0]}\` | ${k.split(" | ")[1]} | ${Math.round(m.LCP?.n ?? m.FCP?.n ?? 0)} | ${["LCP", "INP", "CLS", "FCP", "TTFB"].map((x) => cell(x, m[x])).join(" | ")} |`),
].join("\n");
// First bytes by the server's state: a cold isolate has read nothing into memory yet.
const sql2 = `SELECT blob2 AS route, blob6 AS isolate, quantileExactWeighted(0.75)(double1, _sample_interval) AS p75, SUM(_sample_interval) AS n
  FROM ${dataset} WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND blob1 = 'TTFB' AND blob6 != '' GROUP BY route, isolate ORDER BY route, isolate`;
const r2 = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: sql2 });
const split = r2.ok ? ((await r2.json()) as { data: { route: string; isolate: string; p75: number; n: number }[] }).data : [];
const ttfb = split.length
  ? ["", "First byte (TTFB) p75 by the server's isolate:", "", "| Route | Isolate | Views | TTFB |", "|---|---|---|---|",
    ...split.map((d) => `| \`${d.route}\` | ${d.isolate} | ${Math.round(Number(d.n))} | ${cell("TTFB", { p75: Number(d.p75) })} |`)].join("\n")
  : "";
// The slowest interactions by what was tapped: the kind of control, where its time went (input delay,
// event handlers, then drawing the next frame) and the bundle file whose script ran longest.
// "On" is the route the tap happened on, after any in-place page changes ("–" before it was sent).
const sql3 = `SELECT blob2 AS route, blob9 AS at, blob3 AS device, blob7 AS target, blob8 AS script, SUM(_sample_interval) AS n,
  quantileExactWeighted(0.75)(double1, _sample_interval) AS p75, AVG(double2) AS input, AVG(double3) AS handlers, AVG(double4) AS paint
  FROM ${dataset} WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND blob1 = 'INP' AND blob7 != '' AND double1 > 200
  GROUP BY route, at, device, target, script ORDER BY n DESC LIMIT 20`;
const r3 = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: sql3 });
const taps = r3.ok ? ((await r3.json()) as { data: { route: string; at: string; device: string; target: string; script: string; n: number; p75: number; input: number; handlers: number; paint: number }[] }).data : [];
const slow = taps.length
  ? ["", "Interactions over 200 ms, by what was tapped (average ms per part):", "", "| Route | On | Device | Target | Longest script | Count | INP p75 | Input delay | Handlers | Next paint |", "|---|---|---|---|---|---|---|---|---|---|",
    ...taps.map((d) => `| \`${d.route}\` | ${d.at ? `\`${d.at}\`` : "–"} | ${d.device} | \`${d.target}\` | ${d.script || "–"} | ${Math.round(Number(d.n))} | ${Math.round(Number(d.p75))} | ${Math.round(Number(d.input))} | ${Math.round(Number(d.handlers))} | ${Math.round(Number(d.paint))} |`)].join("\n")
  : "";
// The pages that jump: what moved in each view's largest shift, for views whose CLS is over 0.1.
const sql4 = `SELECT blob2 AS route, blob9 AS at, blob3 AS device, blob7 AS target, SUM(_sample_interval) AS n,
  quantileExactWeighted(0.75)(double1, _sample_interval) AS p75
  FROM ${dataset} WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND blob1 = 'CLS' AND blob7 != '' AND double1 > 100
  GROUP BY route, at, device, target ORDER BY n DESC LIMIT 20`;
const r4 = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: sql4 });
const jumps = r4.ok ? ((await r4.json()) as { data: { route: string; at: string; device: string; target: string; n: number; p75: number }[] }).data : [];
const shifts = jumps.length
  ? ["", "Layout shifts over 0.1, by what moved:", "", "| Route | On | Device | What moved | Views | CLS p75 |", "|---|---|---|---|---|---|",
    ...jumps.map((d) => `| \`${d.route}\` | ${d.at ? `\`${d.at}\`` : "–"} | ${d.device} | \`${d.target}\` | ${Math.round(Number(d.n))} | ${(Number(d.p75) / 1000).toFixed(2)} |`)].join("\n")
  : "";
console.log(rows.size ? table + ttfb + slow + shifts : `field: no beacons in ${dataset} yet`);
// Real visits that miss "good" on a metric Google ranks by (LCP, INP, CLS), on a route and device
// with enough views to trust its p75: one open issue lists them, edited while any remain (an edit
// notifies no one) and closed when none do. Never fails the run: these are other people's phones.
const FIELD_TITLE = "Real visits miss good Core Web Vitals";
const MIN_VIEWS = 20;
const misses = [...rows].flatMap(([k, m]) =>
  (["LCP", "INP", "CLS"] as const).flatMap((x) => {
    const v = m[x];
    return v && v.n >= MIN_VIEWS && v.p75 > GOOD[x]![0] ? [`| \`${k.split(" | ")[0]}\` | ${k.split(" | ")[1]} | ${x} | ${cell(x, v)} | ${Math.round(v.n)} |`] : [];
  }),
);
if (process.env.FIELD_ISSUE === "1") {
  const body = misses.length
    ? [`Routes whose 75th percentile over the last ${days} days misses "good" (at least ${MIN_VIEWS} views):`, "", "| Route | Device | Metric | p75 | Views |", "|---|---|---|---|---|", ...misses, "", "The full tables, with what was tapped and what moved, are in the run's summary."].join("\n")
    : "";
  await syncIssue(misses.length ? "over" : "ok", body, process.env, FIELD_TITLE);
}

const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary && rows.size) await Bun.write(summary, `${await Bun.file(summary).text().catch(() => "")}\n### Core Web Vitals from real visits (${process.argv[2]})\n\n${table}${ttfb}${slow}${shifts}\n`);


