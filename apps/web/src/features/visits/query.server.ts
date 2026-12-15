// Reads the visitors report from Analytics Engine's SQL API and, when the token may, Cloudflare
// Web Analytics' own count. A Worker can write to Analytics Engine but not read it back, so this
// needs a read-only API token (ANALYTICS_READ_TOKEN: Account Analytics Read) and the account it
// belongs to (ANALYTICS_ACCOUNT), both Worker secrets set by the deploy. Without them the page
// says what is missing. Nothing read here names a visitor.
import { env } from "cloudflare:workers";
import stories from "../stories/stories.json";
import { queries } from "./sql";
import { readsOf } from "./reads";
import { businessName } from "../business/data.server";
import {
  langsOf,
  offersOf,
  liveOf,
  nyOf,
  bizIds,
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

export interface VisitsEnv {
  ANALYTICS_READ_TOKEN?: string;
  ANALYTICS_ACCOUNT?: string;
  /** This deployment's product-events dataset (scripts/setup.ts). */
  EVENTS_DATASET?: string;
}

export type Missing = "token" | "dataset";
const API = "https://api.cloudflare.com/client/v4";
const TITLES: Record<string, string> = Object.fromEntries(stories.map((s) => [s.path, s.title]));

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export type Cfg = { token: string; account: string; ds: string };

/** The read token, account and dataset, or what is missing. */
export function visitsConfig(e: VisitsEnv = env): Cfg | Missing {
  if (!e.ANALYTICS_READ_TOKEN || !e.ANALYTICS_ACCOUNT) return "token";
  if (!e.EVENTS_DATASET || !/^[a-z0-9_]{1,64}$/.test(e.EVENTS_DATASET)) return "dataset";
  return { token: e.ANALYTICS_READ_TOKEN, account: e.ANALYTICS_ACCOUNT, ds: e.EVENTS_DATASET };
}

/** One Analytics Engine SQL query's rows. */
export async function visitsSql(c: Cfg, query: string): Promise<Record<string, unknown>[]> {
  const r = await fetch(`${API}/accounts/${c.account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${c.token}` },
    body: query,
  });
  // The API's reason (e.g. a column it can't type) goes to the log; it names no visitor.
  if (!r.ok) throw new Error(`analytics sql ${r.status} ${(await r.text()).slice(0, 200)}`);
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


const hourRows = (rows: Record<string, unknown>[]): HourRow[] =>
  rows.map((r) => ({ t: str(r.t), k: str(r.k), d: str(r.d), n: num(r.n) }));
const detailRows = (rows: Record<string, unknown>[]): DetailRow[] =>
  rows.map((r) => ({ x: str(r.x), d: str(r.d), n: num(r.n) }));
const minuteRows = (rows: Record<string, unknown>[]): MinuteRow[] =>
  rows.map((r) => ({ t: str(r.t), k: str(r.k), n: num(r.n) }));
const visitRows = (rows: Record<string, unknown>[]): VisitRow[] =>
  rows.map((r) => ({ v: str(r.v), t: str(r.t), k: str(r.k), x: str(r.x), d: str(r.d), i: num(r.i), l: str(r.l) }));

/** Story titles, and the names of the businesses the views name (at most 80, each from one file). */
async function withBusinessNames(xs: string[]): Promise<Record<string, string>> {
  const ids = bizIds(xs).slice(0, 80);
  const names = await Promise.all(ids.map((id) => businessName(id).catch(() => undefined)));
  const out: Record<string, string> = { ...TITLES };
  for (const [i, id] of ids.entries()) {
    // A business the data doesn't hold (closed, or an id from an old link): its page says so.
    out[`/biz/${id}`] = names[i] ?? `No such business (${id})`;
  }
  return out;
}

/** The report for a range, read now. `host` is the site's own host, for Web Analytics. */
export async function readVisits(range: Range, host: string, now = Date.now()): Promise<Visits | Missing> {
  const c = visitsConfig();
  if (typeof c === "string") return c;
  const start = rangeStart(range, now);
  const q = queries(c.ds, start);
  const [hours, pages, sources, minutes, first, recent, reads, langs, offers, cloudflare] = await Promise.all([
    visitsSql(c, q.hours),
    visitsSql(c, q.pages),
    visitsSql(c, q.sources),
    visitsSql(c, q.minutes),
    visitsSql(c, q.first),
    // The recent-visits list is extra: if its query fails, the counts still show.
    visitsSql(c, q.recent).catch((err: unknown) => {
      console.error("visits: recent failed", String(err).slice(0, 200));
      return [];
    }),
    visitsSql(c, q.reads).catch((err: unknown) => {
      console.error("visits: reads failed", String(err).slice(0, 200));
      return [];
    }),
    visitsSql(c, q.langs).catch((err: unknown) => {
      console.error("visits: langs failed", String(err).slice(0, 200));
      return undefined;
    }),
    visitsSql(c, q.offers).catch((err: unknown) => {
      console.error("visits: offers failed", String(err).slice(0, 200));
      return undefined;
    }),
    webAnalytics(c, host, start),
  ]);
  const series = seriesOf(hourRows(hours), now);
  const titles = await withBusinessNames([...pages.map((r) => str(r.x)), ...recent.map((r) => str(r.x))]);
  const src = sourcesOf(detailRows(sources));
  const firstAt = str(first[0]?.t);
  const since =
    firstAt && !firstAt.startsWith("1970") ? nyOf(Date.parse(`${firstAt.replace(" ", "T")}Z`)).day : undefined;
  return {
    at: now,
    range,
    live: liveOf(minuteRows(minutes), now),
    ...series,
    ...pagesOf(detailRows(pages), titles),
    sources: src.sources,
    // Before visits were counted, phone and desktop come from page views.
    device: src.device.phone + src.device.desktop > 0 ? src.device : viewDevices(hourRows(hours), start),
    ...(since ? { since } : {}),
    ...(langs ? { langs: langsOf(detailRows(langs)) } : {}),
    ...(offers ? { offers: offersOf(detailRows(offers)) } : {}),
    ...(cloudflare ? { cloudflare } : {}),
    recent: recentOf(visitRows(recent), titles),
    reading: readsOf(detailRows(reads), TITLES),
  };
}
