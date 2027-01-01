// How the deployment is holding up, read-only, from Cloudflare's APIs: the plans, each Worker's
// requests, errors and CPU time over the last day (and its busiest hour), R2 operations, the
// zone's responses by status and cache result, and the zone's rate-limit and AI Gateway settings.
// Prints counts and plan names only, never an account, zone or gateway id (the logs are public).
// Needs a token with Account Analytics Read and Zone Analytics Read; anything the token can't
// read is reported as unavailable, not as a failure.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/capacity.ts [zone name]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const zoneName = process.argv[2] ?? process.env.ZONE_NAME ?? "";
if (!account || !token) {
  console.log("usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/capacity.ts [zone name]");
  process.exit(2);
}
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };

async function rest(path: string): Promise<{ ok: boolean; status: number; result?: unknown; errors?: unknown }> {
  const r = await fetch(`${API}${path}`, { headers: auth }).catch(() => undefined);
  if (!r) return { ok: false, status: 0 };
  const j = (await r.json().catch(() => ({}))) as { success?: boolean; result?: unknown; errors?: unknown };
  return { ok: r.ok && j.success !== false, status: r.status, result: j.result, errors: j.errors };
}
async function gql<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<{ data?: T; errors?: { message: string }[] }> {
  const r = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return (await r.json().catch(() => ({ errors: [{ message: `HTTP ${r.status}` }] }))) as never;
}
const n = (x: number) => Math.round(x).toLocaleString("en-US");
const ms = (us: number) => `${(us / 1000).toFixed(1)} ms`;
const unavailable = (what: string, why: unknown) =>
  console.log(`${what}: unavailable (${typeof why === "string" ? why : JSON.stringify(why).slice(0, 200)})`);

// For the month's estimate: the day's numbers times 30, at Workers Paid and R2 list prices
// (Dec 2026), after each allowance. Rough: CPU uses each row's median.
const day = { requests: 0, cpuMs: 0, r2A: 0, r2B: 0 };
const until = new Date();
const since = new Date(until.getTime() - 24 * 3600e3);
const vars = { acc: account, since: since.toISOString(), until: until.toISOString() };
console.log(`Window: last 24 hours to ${until.toISOString()} (UTC)\n`);

// Plans. Subscriptions need Billing Read; the zone's plan comes with the zone itself.
const subs = await rest(`/accounts/${account}/subscriptions`);
if (subs.ok && Array.isArray(subs.result)) {
  for (const s of subs.result as {
    rate_plan?: { public_name?: string; id?: string };
    product?: { name?: string };
    state?: string;
  }[]) {
    console.log(`Subscription: ${s.rate_plan?.public_name ?? s.rate_plan?.id ?? "?"} (${s.state ?? "?"})`);
  }
} else unavailable("Account subscriptions", subs.status);
const settings = await rest(`/accounts/${account}/workers/account-settings`);
if (settings.ok) console.log(`Workers account settings: ${JSON.stringify(settings.result)}`);
else unavailable("Workers account settings", settings.status);

let zoneId = "";
if (zoneName) {
  const z = await rest(`/zones?name=${encodeURIComponent(zoneName)}`);
  const zone = Array.isArray(z.result)
    ? (z.result[0] as { id: string; plan?: { name?: string } } | undefined)
    : undefined;
  if (zone) {
    zoneId = zone.id;
    console.log(`Zone ${zoneName}: plan ${zone.plan?.name ?? "?"}`);
  } else unavailable(`Zone ${zoneName}`, z.status);
}

// Workers: the day by Worker and outcome, then the busiest hour of the app Workers.
const W = `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
  byScript: workersInvocationsAdaptive(limit: 200, filter: {datetime_geq: $since, datetime_leq: $until}) {
    sum { requests errors subrequests } quantiles { cpuTimeP50 cpuTimeP99 wallTimeP50 wallTimeP99 } dimensions { scriptName status } }
  byHour: workersInvocationsAdaptive(limit: 2000, filter: {datetime_geq: $since, datetime_leq: $until}) {
    sum { requests errors } quantiles { cpuTimeP99 } dimensions { scriptName datetimeHour } } } } }`;
type Row = {
  sum: { requests: number; errors: number; subrequests: number };
  quantiles: { cpuTimeP50: number; cpuTimeP99: number; wallTimeP50: number; wallTimeP99: number };
  dimensions: { scriptName: string; status: string };
};
type H = {
  sum: { requests: number; errors: number };
  quantiles: { cpuTimeP99: number };
  dimensions: { scriptName: string; datetimeHour: string };
};
const w = await gql<{ viewer?: { accounts?: { byScript: Row[]; byHour: H[] }[] } }>(W, vars);
const acc = w.data?.viewer?.accounts?.[0];
if (!acc) unavailable("Workers analytics", w.errors?.map((e) => e.message).join("; ") ?? "no data");
else {
  const mine = (s: string) => s.startsWith("bludhaven-") && !s.startsWith("bludhaven-spike") && !/-pr-\d+$/.test(s);
  const rows = acc.byScript
    .filter((r) => mine(r.dimensions.scriptName))
    .sort((a, b) => b.sum.requests - a.sum.requests);
  let total = 0;
  console.log("\nWorkers, last 24 h (requests by outcome; CPU and wall time p50/p99):");
  for (const r of rows) {
    total += r.sum.requests;
    const q = r.quantiles;
    day.requests += r.sum.requests;
    day.cpuMs += (r.sum.requests * q.cpuTimeP50) / 1000;
    console.log(
      `  ${r.dimensions.scriptName.padEnd(26)} ${r.dimensions.status.padEnd(22)} ${n(r.sum.requests).padStart(11)} req  ${n(r.sum.errors).padStart(7)} err  ` +
        `${n(r.sum.subrequests).padStart(9)} subreq  cpu ${ms(q.cpuTimeP50)} / ${ms(q.cpuTimeP99)}  wall ${ms(q.wallTimeP50)} / ${ms(q.wallTimeP99)}`,
    );
  }
  const all = acc.byScript.reduce((s, r) => s + r.sum.requests, 0);
  console.log(`  bludhaven Workers: ${n(total)} requests; whole account: ${n(all)} requests in 24 h`);
  const hours = new Map<string, { req: number; err: number; cpu: number }>();
  for (const h of acc.byHour) {
    if (!["bludhaven-web", "bludhaven-tiles", "bludhaven-og"].includes(h.dimensions.scriptName)) continue;
    const k = `${h.dimensions.scriptName} ${h.dimensions.datetimeHour}`;
    const x = hours.get(k) ?? { req: 0, err: 0, cpu: 0 };
    hours.set(k, {
      req: x.req + h.sum.requests,
      err: x.err + h.sum.errors,
      cpu: Math.max(x.cpu, h.quantiles.cpuTimeP99),
    });
  }
  console.log("\nProduction Workers by hour (requests, errors, worst CPU p99):");
  for (const [k, v] of [...hours].sort((a, b) => a[0].localeCompare(b[0])))
    console.log(`  ${k}  ${n(v.req).padStart(9)}  ${n(v.err).padStart(6)} err  cpu p99 ${ms(v.cpu)}`);
}

// R2: operations by action over the day (Class A writes and lists, Class B reads).
const R = `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
  r2OperationsAdaptiveGroups(limit: 100, filter: {datetime_geq: $since, datetime_leq: $until}) { sum { requests } dimensions { actionType responseStatusCode } } } } }`;
type Op = { sum: { requests: number }; dimensions: { actionType: string; responseStatusCode: number } };
const r2 = await gql<{ viewer?: { accounts?: { r2OperationsAdaptiveGroups: Op[] }[] } }>(R, vars);
const ops = r2.data?.viewer?.accounts?.[0]?.r2OperationsAdaptiveGroups;
if (!ops) unavailable("R2 analytics", r2.errors?.map((e) => e.message).join("; ") ?? "no data");
else {
  const by = new Map<string, number>();
  for (const o of ops) by.set(o.dimensions.actionType, (by.get(o.dimensions.actionType) ?? 0) + o.sum.requests);
  console.log("\nR2 operations, last 24 h (whole account):");
  for (const [k, v] of [...by].sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(28)} ${n(v)}`);
  for (const [k, v] of by) {
    if (/^(GetObject|HeadObject|HeadBucket)$/.test(k)) day.r2B += v;
    else day.r2A += v;
  }
}

{
  const over = (x: number, free: number) => Math.max(0, x * 30 - free);
  const cost = {
    requests: (over(day.requests, 10e6) / 1e6) * 0.3,
    cpu: (over(day.cpuMs, 30e6) / 1e6) * 0.02,
    r2Reads: (over(day.r2B, 10e6) / 1e6) * 0.36,
    r2Writes: (over(day.r2A, 1e6) / 1e6) * 4.5,
  };
  const sum = 5 + Object.values(cost).reduce((a, b) => a + b, 0);
  const parts = Object.entries(cost).map(([k, v]) => `${k} $${v.toFixed(0)}`);
  console.log(`\nMonth at this day's rate (rough): $${sum.toFixed(0)} = $5 plan + ${parts.join(" + ")}`);
}

// The billing period so far, day by day (Cloudflare bills from the 23rd; BILLING_DAY overrides),
// and what it comes to at list prices: the allowances apply to the period, not to a day.
{
  const billDay = Number(process.env.BILLING_DAY ?? 23);
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (now.getUTCDate() >= billDay ? 0 : 1), billDay));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const B = `query($acc: String!, $from: Date!, $to: Date!) { viewer { accounts(filter: {accountTag: $acc}) {
    w: workersInvocationsAdaptive(limit: 2000, filter: {date_geq: $from, date_leq: $to}) { sum { requests cpuTimeUs } dimensions { date scriptName } }
    r: r2OperationsAdaptiveGroups(limit: 2000, filter: {date_geq: $from, date_leq: $to}) { sum { requests } dimensions { date actionType } }
    d: durableObjectsInvocationsAdaptiveGroups(limit: 2000, filter: {date_geq: $from, date_leq: $to}) { sum { requests } dimensions { date } } } } }`;
  type Sum<D> = { sum: { requests: number; cpuTimeUs: number }; dimensions: D };
  type Period = {
    w: Sum<{ date: string }>[];
    r: Sum<{ date: string; actionType: string }>[];
    d?: Sum<{ date: string }>[];
  };
  const b = await gql<{ viewer?: { accounts?: Period[] } }>(B, { acc: account, from: iso(start), to: iso(now) });
  const a = b.data?.viewer?.accounts?.[0];
  if (!a) unavailable("Billing period", b.errors?.map((e) => e.message).join("; ") ?? "no data");
  else {
    type Day = { req: number; cpuMs: number; r2A: number; r2B: number; doReq: number; crawl: number };
    const days = new Map<string, Day>();
    const at = (d: string): Day => {
      const had = days.get(d);
      if (had) return had;
      const fresh = { req: 0, cpuMs: 0, r2A: 0, r2B: 0, doReq: 0, crawl: 0 };
      days.set(d, fresh);
      return fresh;
    };
    for (const w of a.w) {
      at(w.dimensions.date).req += w.sum.requests;
      at(w.dimensions.date).cpuMs += w.sum.cpuTimeUs / 1000;
    }
    for (const r of a.r) {
      if (/^(GetObject|HeadObject|HeadBucket)$/.test(r.dimensions.actionType)) at(r.dimensions.date).r2B += r.sum.requests;
      else at(r.dimensions.date).r2A += r.sum.requests;
    }
    for (const d of a.d ?? []) at(d.dimensions.date).doReq += d.sum.requests;
    console.log(`\nBilling period from ${iso(start)}, whole account, by day (Worker requests, CPU, R2 reads, R2 writes, Durable Object requests):`);
    const t = { req: 0, cpuMs: 0, r2A: 0, r2B: 0, doReq: 0 };
    for (const [d, v] of [...days].sort((x, y) => x[0].localeCompare(y[0]))) {
      t.req += v.req; t.cpuMs += v.cpuMs; t.r2A += v.r2A; t.r2B += v.r2B; t.doReq += v.doReq;
      console.log(`  ${d}  ${n(v.req).padStart(11)} req  ${n(v.cpuMs / 1000).padStart(9)} cpu-s  ${n(v.r2B).padStart(11)} r2 reads  ${n(v.r2A).padStart(9)} r2 writes  ${n(v.doReq).padStart(8)} DO`);
    }
    const over = (x: number, free: number) => Math.max(0, x - free) / 1e6;
    const cost = { requests: over(t.req, 10e6) * 0.3, cpu: over(t.cpuMs, 30e6) * 0.02, r2Reads: over(t.r2B, 10e6) * 0.36, r2Writes: over(t.r2A, 1e6) * 4.5, durableObjects: over(t.doReq, 1e6) * 0.15 };
    const metered = Object.values(cost).reduce((x, y) => x + y, 0);
    console.log(`  period so far: ${n(t.req)} req, ${n(t.cpuMs / 1000)} cpu-s, ${n(t.r2B)} R2 reads, ${n(t.r2A)} R2 writes, ${n(t.doReq)} DO requests`);
    console.log(`  metered so far at list prices (rough, excludes the $5 plan and storage): $${metered.toFixed(2)} = ${Object.entries(cost).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(" + ")}`);
  }
}

// The zone: responses by status class and cache result, and the busiest hours.
if (zoneId) {
  const Z = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
    byStatus: httpRequestsAdaptiveGroups(limit: 200, filter: {datetime_geq: $since, datetime_leq: $until}) { count dimensions { edgeResponseStatus cacheStatus } }
    byHour: httpRequestsAdaptiveGroups(limit: 100, filter: {datetime_geq: $since, datetime_leq: $until}) { count dimensions { datetimeHour } }
    bots: httpRequestsAdaptiveGroups(limit: 15, filter: {datetime_geq: $since, datetime_leq: $until}, orderBy: [count_DESC]) { count dimensions { verifiedBotCategory } }
    hosts: httpRequestsAdaptiveGroups(limit: 10, filter: {datetime_geq: $since, datetime_leq: $until}, orderBy: [count_DESC]) { count dimensions { clientRequestHTTPHost } }
    failed: httpRequestsAdaptiveGroups(limit: 25, filter: {datetime_geq: $since, datetime_leq: $until, edgeResponseStatus_geq: 500}, orderBy: [count_DESC]) { count dimensions { clientRequestHTTPHost clientRequestPath edgeResponseStatus cacheStatus } }
    failedBy: httpRequestsAdaptiveGroups(limit: 10, filter: {datetime_geq: $since, datetime_leq: $until, edgeResponseStatus_geq: 500}, orderBy: [count_DESC]) { count dimensions { userAgent verifiedBotCategory } }
    paths: httpRequestsAdaptiveGroups(limit: 25, filter: {datetime_geq: $since, datetime_leq: $until}, orderBy: [count_DESC]) { count dimensions { clientRequestPath cacheStatus } }
    lookups: httpRequestsAdaptiveGroups(limit: 20, filter: {datetime_geq: $since, datetime_leq: $until, clientRequestPath_like: "/__%"}, orderBy: [count_DESC]) { count dimensions { cacheStatus edgeResponseStatus } }
    missColos: httpRequestsAdaptiveGroups(limit: 400, filter: {datetime_geq: $since, datetime_leq: $until, clientRequestPath_like: "/__pub-cache/%", cacheStatus: "miss"}, orderBy: [count_DESC]) { count dimensions { coloCode } }
    pageColos: httpRequestsAdaptiveGroups(limit: 400, filter: {datetime_geq: $since, datetime_leq: $until, clientRequestPath_like: "/__pub-cache/%"}, orderBy: [count_DESC]) { count dimensions { coloCode } }
    agents: httpRequestsAdaptiveGroups(limit: 10, filter: {datetime_geq: $since, datetime_leq: $until}, orderBy: [count_DESC]) { count dimensions { userAgent verifiedBotCategory } } } } }`;
  type G = { count: number; dimensions: Record<string, string | number> };
  const z = await gql<{ viewer?: { zones?: Record<string, G[]>[] } }>(Z, { zone: zoneId, since: vars.since, until: vars.until });
  const zz = z.data?.viewer?.zones?.[0];
  if (!zz) unavailable("Zone analytics", z.errors?.map((e) => e.message).join("; ") ?? "no data");
  else {
    const status = new Map<string, number>();
    const cache = new Map<string, number>();
    const notOk: [string, number][] = [];
    let all = 0;
    for (const g of zz.byStatus as {
      count: number;
      dimensions: { edgeResponseStatus: number; cacheStatus: string };
    }[]) {
      all += g.count;
      const cls = `${String(g.dimensions.edgeResponseStatus)[0]}xx`;
      status.set(cls, (status.get(cls) ?? 0) + g.count);
      cache.set(g.dimensions.cacheStatus, (cache.get(g.dimensions.cacheStatus) ?? 0) + g.count);
      if (g.dimensions.edgeResponseStatus >= 500 || g.dimensions.edgeResponseStatus === 429)
        notOk.push([`${g.dimensions.edgeResponseStatus} ${g.dimensions.cacheStatus}`, g.count]);
    }
    const pct = (x: number) => `${((100 * x) / Math.max(1, all)).toFixed(2)}%`;
    console.log(`\nZone ${zoneName}, last 24 h: ${n(all)} requests`);
    console.log(
      `  by status: ${[...status]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k} ${n(v)} (${pct(v)})`)
        .join(", ")}`,
    );
    console.log(
      `  by cache: ${[...cache]
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `${k} ${n(v)} (${pct(v)})`)
        .join(", ")}`,
    );
    console.log(
      `  5xx and 429: ${
        notOk.length
          ? notOk
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => `${k}: ${n(v)}`)
              .join(", ")
          : "none"
      }`,
    );
    const hours = (zz.byHour as { count: number; dimensions: { datetimeHour: string } }[])
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
    console.log(
      `  busiest hours: ${hours.map((h) => `${h.dimensions.datetimeHour} ${n(h.count)} (${(h.count / 3600).toFixed(1)}/s)`).join(", ")}`,
    );
    const list = (title: string, rows: G[] | undefined) => {
      console.log(`  ${title}:`);
      for (const r of rows ?? [])
        console.log(
          `    ${n(r.count).padStart(11)}  ${Object.values(r.dimensions)
            .map((v) => String(v).slice(0, 110))
            .join("  ")}`,
        );
    };
    // The app Worker's own cache lookups (lib/pub.server: /__pub-cache, /__draw-cache) are counted
    // as zone requests too, and a lookup that misses is logged as a 504 with cache "miss": not a
    // visitor's error.
    list("the Worker's cache lookups (/__…) by result", zz.lookups);
    const colos = (rows?: G[]) => (rows ?? []).length;
    console.log(
      `  data centers doing cache lookups: ${colos(zz.pageColos)}; with misses: ${colos(zz.missColos)}; top misses by data center: ${(
        (zz.missColos as G[]) ?? []
      )
        .slice(0, 8)
        .map((r) => `${r.dimensions.coloCode} ${n(r.count)}`)
        .join(", ")}`,
    );
    list("by host", zz.hosts);
    list("top paths", zz.paths);
    list("top user agents", zz.agents);
    list("5xx by host, path, status, cache", zz.failed);
    list("5xx by user agent", zz.failedBy);
    console.log(
      `  by verified bot category: ${(zz.bots as { count: number; dimensions: { verifiedBotCategory: string } }[]).map((b) => `${b.dimensions.verifiedBotCategory || "(none)"} ${n(b.count)}`).join(", ")}`,
    );
  }
  // Rate limiting and custom WAF rules: what's set, by description and action only.
  for (const phase of ["http_ratelimit", "http_request_firewall_custom"]) {
    const rs = await rest(`/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`);
    if (rs.status === 404) console.log(`${phase}: no rules`);
    else if (!rs.ok) unavailable(phase, rs.status);
    else {
      const rules =
        (rs.result as { rules?: { description?: string; action?: string; enabled?: boolean; ratelimit?: unknown }[] })
          .rules ?? [];
      console.log(`${phase}: ${rules.length} rule(s)`);
      for (const r of rules)
        console.log(
          `  ${r.enabled === false ? "(off) " : ""}${r.action}: ${r.description ?? ""} ${r.ratelimit ? JSON.stringify(r.ratelimit) : ""}`,
        );
    }
  }
}

// AI Gateway: each gateway's own rate limit, cache and log settings (no ids).
const gws = await rest(`/accounts/${account}/ai-gateway/gateways`);
if (!gws.ok || !Array.isArray(gws.result)) unavailable("AI Gateway", gws.status);
else {
  console.log(`\nAI Gateways: ${gws.result.length}`);
  for (const g of gws.result as Record<string, unknown>[]) {
    const keep = [
      "rate_limiting_limit",
      "rate_limiting_interval",
      "rate_limiting_technique",
      "cache_ttl",
      "cache_invalidate_on_update",
      "collect_logs",
      "authentication",
      "log_management",
    ];
    console.log(`  gateway: ${JSON.stringify(Object.fromEntries(keep.filter((k) => k in g).map((k) => [k, g[k]])))}`);
  }
}

// Where the bill comes from: who asks (visitors' side only, not the Worker's own cache lookups), who
// asks for the drawn pictures, and how much the bucket holds. Shares, so a day's change shows.
if (zoneId) {
  type Who = { count: number; dimensions: { userAgent: string } };
  const Q = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
    all: httpRequestsAdaptiveGroups(limit: 2000, filter: {datetime_geq: $since, datetime_leq: $until, requestSource: "eyeball"}, orderBy: [count_DESC]) { count dimensions { userAgent } }
    cards: httpRequestsAdaptiveGroups(limit: 500, filter: {datetime_geq: $since, datetime_leq: $until, requestSource: "eyeball", clientRequestPath_like: "/og/%"}, orderBy: [count_DESC]) { count dimensions { userAgent } }
    maps: httpRequestsAdaptiveGroups(limit: 500, filter: {datetime_geq: $since, datetime_leq: $until, requestSource: "eyeball", clientRequestPath: "/streetmap.svg"}, orderBy: [count_DESC]) { count dimensions { userAgent } } } } }`;
  const r = await gql<{ viewer?: { zones?: Record<"all" | "cards" | "maps", Who[]>[] } }>(Q, { zone: zoneId, since: vars.since, until: vars.until });
  const z = r.data?.viewer?.zones?.[0];
  const name = (ua: string) => /[\w-]*(?:bot|crawler|spider|externalagent|externalhit|webindexer|GPT-?User)[\w-]*/i.exec(ua)?.[0] ?? "browsers, or posing as one";
  if (!z) unavailable("Requests by crawler", r.errors?.map((e) => e.message).join("; ").replaceAll(zoneId, "zone") ?? "no data");
  else
    for (const [title, rows] of [["Requests by crawler", z.all], ["Share cards by crawler", z.cards], ["Street maps by crawler", z.maps]] as const) {
      const by = new Map<string, number>();
      for (const g of rows) by.set(name(g.dimensions.userAgent), (by.get(name(g.dimensions.userAgent)) ?? 0) + g.count);
      const total = [...by.values()].reduce((x, y) => x + y, 0);
      console.log(`\n${title}, last 24 h: ${n(total)}`);
      for (const [k, v] of [...by].sort((x, y) => y[1] - x[1]).slice(0, 15)) console.log(`  ${n(v).padStart(11)}  ${((100 * v) / Math.max(1, total)).toFixed(1).padStart(5)}%  ${k}`);
    }
}
{
  type Held = { max: { payloadSize: number; metadataSize: number; objectCount: number } };
  const Q = `query($acc: String!, $day: Date!) { viewer { accounts(filter: {accountTag: $acc}) { s: r2StorageAdaptiveGroups(limit: 100, filter: {date: $day}) { max { payloadSize metadataSize objectCount } dimensions { bucketName } } } } }`;
  const r = await gql<{ viewer?: { accounts?: { s: Held[] }[] } }>(Q, { acc: account, day: since.toISOString().slice(0, 10) });
  const held = r.data?.viewer?.accounts?.[0]?.s;
  if (!held) unavailable("R2 storage", r.errors?.map((e) => e.message).join("; ") ?? "no data");
  else {
    const gb = held.reduce((x, h) => x + h.max.payloadSize + h.max.metadataSize, 0) / 1e9;
    console.log(`\nR2 storage, all buckets: ${gb.toFixed(1)} GB in ${n(held.reduce((x, h) => x + h.max.objectCount, 0))} files, about $${(Math.max(0, gb - 10) * 0.015).toFixed(2)} a month`);
  }
}

export {};
