// Production's recent real traffic in aggregate: visits by day and source, landing pages, what a
// visit did next, devices, hours, Ask outcomes, and Web Analytics groups. Prints counts only: never
// a visit id, a question's text or a full address path.
//
//   CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… bun scripts/ops/traffic.ts <host> <hours>
import { nyOf, sourceKey, utcMs } from "../../apps/web/src/features/visits/report";
import { routeShape } from "../../apps/web/src/features/perf/shape";

const API = "https://api.cloudflare.com/client/v4";
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
const token = process.env.ANALYTICS_READ_TOKEN ?? "";
const host = process.argv[2] ?? "";
const hours = Number(process.argv[3] ?? "96");

interface Ev { t: string; k: string; r: string; d: string; x: string; v: string; i: number; w: number }
interface Q { t: string; outcome: string; route: string; template: string; via: string; w: number }

async function sql<T>(body: string): Promise<T[]> {
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body });
  if (!r.ok) { console.log(`sql ${r.status} ${(await r.text()).slice(0, 200)}`); return []; }
  return ((await r.json()) as { data: T[] }).data;
}

const window = `timestamp > NOW() - INTERVAL '${hours}' HOUR`;
const events = await sql<Ev>(`SELECT timestamp AS t, blob1 AS k, blob2 AS r, blob3 AS d, blob4 AS x, blob5 AS v, double2 AS i, _sample_interval AS w FROM bludhaven_web_events WHERE ${window} ORDER BY t LIMIT 200000 FORMAT JSON`);
const questions = await sql<Q>(`SELECT timestamp AS t, blob2 AS outcome, blob3 AS route, blob5 AS template, blob11 AS via, _sample_interval AS w FROM bludhaven_web_questions WHERE ${window} ORDER BY t LIMIT 50000 FORMAT JSON`);

const add = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
function show(title: string, m: Map<string, number>, top = 25) {
  console.log(`\n## ${title}`);
  for (const [k, n] of [...m].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${String(Math.round(n)).padStart(6)}  ${k}`);
}
const dayHour = (t: string) => nyOf(utcMs(t));
const pageOf = (e: Ev) => (/^\/s\/[a-z0-9-]+$/.test(e.x) ? e.x : e.r || "?");
const src = (e: Ev) => sourceKey(e.x);

console.log(`events ${events.length} rows, questions ${questions.length} rows, last ${hours} h, NY time`);

// Visits (from events) by day and source.
const byDay = new Map<string, number>();
const bySrcDay = new Map<string, number>();
const fromDevice = new Map<string, number>();
const hourly = new Map<string, number>();
for (const e of events.filter((e) => e.k === "from")) {
  const { day, hour } = dayHour(e.t);
  add(byDay, day, e.w);
  add(bySrcDay, `${day}  ${src(e)}`, e.w);
  add(fromDevice, `${src(e)}  ${e.d}`, e.w);
  add(hourly, `${day} ${String(hour).padStart(2, "0")}h  ${src(e) === "Reddit" ? "Reddit" : "other"}`, e.w);
}
show("Visits by day", byDay);
show("Visits by day and source", bySrcDay, 60);
show("Visits by source and device", fromDevice, 40);
show("Visits by hour (Reddit vs other)", hourly, 120);

// Views by page.
const views = new Map<string, number>();
for (const e of events.filter((e) => e.k === "view")) add(views, `${dayHour(e.t).day}  ${pageOf(e)}`, e.w);
show("Page views by day and page", views, 60);

// Per visit (visits with an id): landing page, pages, length, what they did.
const visits = new Map<string, Ev[]>();
for (const e of events) if (e.v && (e.k === "view" || e.k === "from")) (visits.get(e.v) ?? visits.set(e.v, []).get(e.v)!).push(e);
const landing = new Map<string, number>();
const depth = new Map<string, number>();
const length = new Map<string, number>();
const next = new Map<string, number>();
for (const rows of visits.values()) {
  rows.sort((a, b) => utcMs(a.t) - utcMs(b.t) || a.i - b.i);
  const from = rows.find((e) => e.k === "from");
  const vs = rows.filter((e) => e.k === "view");
  if (!from || vs.length === 0) continue;
  const s = src(from);
  const first = pageOf(vs[0]);
  add(landing, `${s}  ->  ${first}`);
  const n = vs.length;
  add(depth, `${s}  ${n === 1 ? "1 page" : n <= 3 ? "2-3 pages" : n <= 9 ? "4-9 pages" : "10+ pages"}`);
  const secs = (utcMs(rows[rows.length - 1].t) - utcMs(rows[0].t)) / 1000;
  add(length, `${s}  ${secs < 10 ? "<10 s" : secs < 60 ? "10-60 s" : secs < 300 ? "1-5 min" : "5+ min"}`);
  for (const p of new Set(vs.slice(1).map(pageOf))) add(next, `${first}  then  ${p}`);
}
console.log(`\nvisits with an id: ${visits.size}`);
show("Landing page by source", landing, 50);
show("Pages per visit by source", depth, 50);
show("Visit length by source (first to last beacon)", length, 50);
show("After landing, pages also seen (visits)", next, 50);

// Clicks.
const clicks = new Map<string, number>();
for (const e of events.filter((e) => e.k !== "view" && e.k !== "from" && e.k !== "area")) add(clicks, `${e.k}  ${e.k === "worth" ? e.x.split(":")[0] : e.k === "followup" ? e.x : ""}`, e.w);
show("Clicks", clicks);

// Ask.
const qs = new Map<string, number>();
const qday = new Map<string, number>();
for (const q of questions) { add(qs, `${q.outcome}  ${q.route}  ${q.template || "-"}`, q.w); add(qday, `${dayHour(q.t).day}  ${q.outcome}`, q.w); }
show("Questions by day and outcome", qday, 40);
show("Questions by outcome, route, template", qs, 40);

// Web Analytics.
const since = new Date(Date.now() - hours * 3_600_000).toISOString();
const r = await fetch(`${API}/graphql`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({
    query: `query($acc: String!, $since: Time!, $host: String!) { viewer { accounts(filter: {accountTag: $acc}) {
      g: rumPageloadEventsAdaptiveGroups(limit: 5000, filter: {datetime_geq: $since, requestHost: $host}) {
        count sum { visits } dimensions { date refererHost deviceType requestPath countryName } } } } }`,
    variables: { acc: account, since, host },
  }),
});
type G = { count: number; sum: { visits: number }; dimensions: { date: string; refererHost: string; deviceType: string; requestPath: string; countryName: string } };
const g: G[] = r.ok ? (((await r.json()) as { data?: { viewer: { accounts: { g: G[] }[] } } }).data?.viewer.accounts[0]?.g ?? []) : [];
console.log(`\nweb analytics groups: ${g.length} (http ${r.status})`);
const wa = { day: new Map<string, number>(), ref: new Map<string, number>(), dev: new Map<string, number>(), path: new Map<string, number>(), country: new Map<string, number>() };
for (const x of g) {
  const d = x.dimensions;
  add(wa.day, `${d.date}  visits`, x.sum.visits);
  add(wa.day, `${d.date}  loads`, x.count);
  add(wa.ref, d.refererHost || "(none)", x.sum.visits);
  add(wa.dev, d.deviceType, x.sum.visits);
  add(wa.path, /^\/(es\/)?s\/[a-z0-9-]+$/.test(d.requestPath) ? d.requestPath : routeShape(d.requestPath), x.count);
  add(wa.country, d.countryName, x.sum.visits);
}
show("Web Analytics by day (UTC)", wa.day);
show("Web Analytics visits by referrer", wa.ref, 30);
show("Web Analytics visits by device", wa.dev);
show("Web Analytics loads by page", wa.path, 30);
show("Web Analytics visits by country", wa.country, 12);
