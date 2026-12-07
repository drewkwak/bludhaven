// Reads the visitors report from Analytics Engine's SQL API and, when the token may, Cloudflare
// Web Analytics' own count. A Worker can write to Analytics Engine but not read it back, so this
// needs a read-only API token (ANALYTICS_READ_TOKEN: Account Analytics Read) and the account it
// belongs to (ANALYTICS_ACCOUNT), both Worker secrets set by the deploy. Without them the page
// says what is missing. Nothing read here names a visitor.
import { env } from "cloudflare:workers";
import stories from "../stories/stories.json";
import {
  liveOf,
  nyOf,
  pagesOf,
  rangeStart,
  recentOf,
  seriesOf,
  sourcesOf,
  viewDevices,
  type DetailRow,
  type HourRow,
  type MinuteRow,
  type VisitRow,
  type Range,
  type Visits,
} from "./report";

interface VisitsEnv {
  ANALYTICS_READ_TOKEN?: string;
  ANALYTICS_ACCOUNT?: string;
  /** This deployment's product-events dataset (scripts/setup.ts). */
  EVENTS_DATASET?: string;
}

export type Missing = "token" | "dataset";
const API = "https://api.cloudflare.com/client/v4";
const TITLES: Record<string, string> = Object.fromEntries(stories.map((s) => [s.path, s.title]));

/** "2026-12-07 05:00:00": the SQL API's own time format, in UTC. */
const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

type Cfg = { token: string; account: string; ds: string };

function configOf(): Cfg | Missing {
  const e: VisitsEnv = env;
  if (!e.ANALYTICS_READ_TOKEN || !e.ANALYTICS_ACCOUNT) return "token";
  if (!e.EVENTS_DATASET || !/^[a-z0-9_]{1,64}$/.test(e.EVENTS_DATASET)) return "dataset";
  return { token: e.ANALYTICS_READ_TOKEN, account: e.ANALYTICS_ACCOUNT, ds: e.EVENTS_DATASET };
}

async function sql(c: Cfg, query: string): Promise<Record<string, unknown>[]> {
  const r = await fetch(`${API}/accounts/${c.account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${c.token}` },
    body: query,
  });
  if (!r.ok) throw new Error(`analytics sql ${r.status}`);
  const body = await r.json<{ data?: Record<string, unknown>[] }>();
  return body.data ?? [];
}

/** Web Analytics' visits and page loads for this host since `start`; undefined when it can't be read. */
async function webAnalytics(c: Cfg, host: string, start: number): Promise<Visits["cloudflare"]> {
  const query = `query($acc: String!, $since: Time!, $host: String!) { viewer { accounts(filter: {accountTag: $acc}) {
    t: rumPageloadEventsAdaptiveGroups(limit: 1, filter: {datetime_geq: $since, requestHost: $host}) { count sum { visits } } } } }`;
  try {
    const r = await fetch(`${API}/graphql`, {
      method: "POST",
      headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
      body: JSON.stringify({ query, variables: { acc: c.account, since: new Date(start).toISOString(), host } }),
    });
    type Gql = { data?: { viewer?: { accounts?: { t?: { count: number; sum?: { visits: number } }[] }[] } } };
    const row = (await r.json<Gql>()).data?.viewer?.accounts?.[0]?.t?.[0];
    return row ? { visits: num(row.sum?.visits), views: num(row.count) } : undefined;
  } catch {
    return undefined;
  }
}

function queries(ds: string, start: number) {
  const kinds = "blob1 IN ('view', 'from')";
  return {
    hours: `SELECT toStartOfHour(timestamp) AS t, blob1 AS k, blob3 AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${kinds} AND timestamp > NOW() - INTERVAL '31' DAY GROUP BY t, k, d`,
    pages: `SELECT blob4 AS x, '' AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE blob1 = 'view' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x`,
    sources: `SELECT blob4 AS x, blob3 AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE blob1 = 'from' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x, d`,
    minutes: `SELECT toStartOfInterval(timestamp, INTERVAL '1' MINUTE) AS t, blob1 AS k, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${kinds} AND timestamp > NOW() - INTERVAL '31' MINUTE GROUP BY t, k`,
    // The last day's events that carry a visit id, newest first: enough rows for the latest visits.
    recent: `SELECT blob5 AS v, timestamp AS t, blob1 AS k, blob4 AS x, blob3 AS d, double2 AS i FROM ${ds}
      WHERE ${kinds} AND blob5 != '' AND timestamp > NOW() - INTERVAL '1' DAY ORDER BY timestamp DESC LIMIT 3000`,
    first: `SELECT MIN(timestamp) AS t FROM ${ds} WHERE blob1 = 'from' AND blob4 = 'direct' AND timestamp > NOW() - INTERVAL '31' DAY`,
  };
}

const hourRows = (rows: Record<string, unknown>[]): HourRow[] =>
  rows.map((r) => ({ t: str(r.t), k: str(r.k), d: str(r.d), n: num(r.n) }));
const detailRows = (rows: Record<string, unknown>[]): DetailRow[] =>
  rows.map((r) => ({ x: str(r.x), d: str(r.d), n: num(r.n) }));
const minuteRows = (rows: Record<string, unknown>[]): MinuteRow[] =>
  rows.map((r) => ({ t: str(r.t), k: str(r.k), n: num(r.n) }));
const visitRows = (rows: Record<string, unknown>[]): VisitRow[] =>
  rows.map((r) => ({ v: str(r.v), t: str(r.t), k: str(r.k), x: str(r.x), d: str(r.d), i: num(r.i) }));

/** The report for a range, read now. `host` is the site's own host, for Web Analytics. */
export async function readVisits(range: Range, host: string, now = Date.now()): Promise<Visits | Missing> {
  const c = configOf();
  if (typeof c === "string") return c;
  const start = rangeStart(range, now);
  const q = queries(c.ds, start);
  const [hours, pages, sources, minutes, first, recent, cloudflare] = await Promise.all([
    sql(c, q.hours),
    sql(c, q.pages),
    sql(c, q.sources),
    sql(c, q.minutes),
    sql(c, q.first),
    sql(c, q.recent),
    webAnalytics(c, host, start),
  ]);
  const series = seriesOf(hourRows(hours), now);
  const src = sourcesOf(detailRows(sources));
  const firstAt = str(first[0]?.t);
  const since =
    firstAt && !firstAt.startsWith("1970") ? nyOf(Date.parse(`${firstAt.replace(" ", "T")}Z`)).day : undefined;
  return {
    at: now,
    range,
    live: liveOf(minuteRows(minutes), now),
    ...series,
    ...pagesOf(detailRows(pages), TITLES),
    sources: src.sources,
    // Before visits were counted, phone and desktop come from page views.
    device: src.device.phone + src.device.desktop > 0 ? src.device : viewDevices(hourRows(hours), start),
    ...(since ? { since } : {}),
    ...(cloudflare ? { cloudflare } : {}),
    recent: recentOf(visitRows(recent), TITLES),
  };
}
