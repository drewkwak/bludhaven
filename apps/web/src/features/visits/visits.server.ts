// /ops/visits (the page) and /api/ops/visits (its data): owner-only visitor analytics via
// Cloudflare Analytics Engine SQL + Web Analytics GraphQL. Dev mode supports ?sample=1.
import { env } from "cloudflare:workers";
import stories from "../stories/stories.json";
import { ownerAllowed } from "../analytics/access.server";
import { businessName } from "../business/data.server";
import { siteFor } from "../seo/site.server";
import { readsOf } from "./reads";
import {
  bizIds, isRange, liveOf, nyOf, pagesOf, rangeStart, recentOf, seriesOf, sourcesOf, viewDevices,
  type DetailRow, type HourRow, type MinuteRow, type Range, type VisitRow, type Visits,
} from "./report";
import { queries } from "./sql";

export const VISITS_PATH = "/ops/visits";
export const VISITS_API = "/api/ops/visits";
export const isVisitsPage = (path: string) => /^(?:\/es)?\/ops\/visits\/?$/.test(path);

interface VisitsEnv { ANALYTICS_READ_TOKEN?: string; ANALYTICS_ACCOUNT?: string; EVENTS_DATASET?: string }
type Cfg = { token: string; account: string; ds: string };
const CF_API = "https://api.cloudflare.com/client/v4";
const TITLES: Record<string, string> = Object.fromEntries(stories.map((s) => [s.path, s.title]));
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
const allowed = (req: Request) => (import.meta.env.DEV ? Promise.resolve(true) : ownerAllowed(req));

export async function visitsPageGate(req: Request): Promise<Response | undefined> {
  return (await allowed(req)) ? undefined : notFound();
}

async function sql(c: Cfg, query: string): Promise<Record<string, unknown>[]> {
  const r = await fetch(`${CF_API}/accounts/${c.account}/analytics_engine/sql`, {
    method: "POST", headers: { authorization: `Bearer ${c.token}` }, body: query,
  });
  if (!r.ok) throw new Error(`analytics sql ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json<{ data?: Record<string, unknown>[] }>()).data ?? [];
}

async function webAnalytics(c: Cfg, host: string, start: number): Promise<Visits["cloudflare"]> {
  const query = `query($acc: String!, $since: Time!, $host: String!) { viewer { accounts(filter: {accountTag: $acc}) {
    t: rumPageloadEventsAdaptiveGroups(limit: 1, filter: {datetime_geq: $since, requestHost: $host}) { count sum { visits } } } } }`;
  try {
    const r = await fetch(`${CF_API}/graphql`, {
      method: "POST", headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
      body: JSON.stringify({ query, variables: { acc: c.account, since: new Date(start).toISOString(), host } }),
    });
    const row = (await r.json<{ data?: { viewer?: { accounts?: { t?: { count: number; sum?: { visits: number } }[] }[] } } }>()).data?.viewer?.accounts?.[0]?.t?.[0];
    return row ? { visits: num(row.sum?.visits), views: num(row.count) } : undefined;
  } catch { return undefined; }
}

async function readVisits(range: Range, host: string, now = Date.now()): Promise<Visits | "token" | "dataset"> {
  const e = env as VisitsEnv;
  if (!e.ANALYTICS_READ_TOKEN || !e.ANALYTICS_ACCOUNT) return "token";
  if (!e.EVENTS_DATASET || !/^[a-z0-9_]{1,64}$/.test(e.EVENTS_DATASET)) return "dataset";
  const c: Cfg = { token: e.ANALYTICS_READ_TOKEN, account: e.ANALYTICS_ACCOUNT, ds: e.EVENTS_DATASET };
  const start = rangeStart(range, now);
  const q = queries(c.ds, start);
  const safe = (label: string, query: string) =>
    sql(c, query).catch((err: unknown) => { console.error(`visits: ${label} failed`, String(err).slice(0, 200)); return []; });
  const [hours, pages, sources, minutes, first, recent, reads, cloudflare] = await Promise.all([
    sql(c, q.hours), sql(c, q.pages), sql(c, q.sources), sql(c, q.minutes), sql(c, q.first),
    safe("recent", q.recent), safe("reads", q.reads), webAnalytics(c, host, start),
  ]);
  const hr: HourRow[] = hours.map((r) => ({ t: str(r.t), k: str(r.k), d: str(r.d), n: num(r.n) }));
  const dr = (rows: Record<string, unknown>[]): DetailRow[] => rows.map((r) => ({ x: str(r.x), d: str(r.d), n: num(r.n) }));
  const mr: MinuteRow[] = minutes.map((r) => ({ t: str(r.t), k: str(r.k), n: num(r.n) }));
  const vr: VisitRow[] = recent.map((r) => ({ v: str(r.v), t: str(r.t), k: str(r.k), x: str(r.x), d: str(r.d), i: num(r.i) }));
  const ids = bizIds([...pages.map((r) => str(r.x)), ...recent.map((r) => str(r.x))]).slice(0, 80);
  const names = await Promise.all(ids.map((id) => businessName(id).catch(() => undefined)));
  const titles: Record<string, string> = { ...TITLES };
  ids.forEach((id, i) => { titles[`/biz/${id}`] = names[i] ?? `No such business (${id})`; });
  const src = sourcesOf(dr(sources));
  const firstAt = str(first[0]?.t);
  const since = firstAt && !firstAt.startsWith("1970") ? nyOf(Date.parse(`${firstAt.replace(" ", "T")}Z`)).day : undefined;
  return {
    at: now, range, live: liveOf(mr, now), ...seriesOf(hr, now), ...pagesOf(dr(pages), titles),
    sources: src.sources, device: src.device.phone + src.device.desktop > 0 ? src.device : viewDevices(hr, start),
    ...(since ? { since } : {}), ...(cloudflare ? { cloudflare } : {}),
    recent: recentOf(vr, titles), reading: readsOf(dr(reads), TITLES),
  };
}

function sampleVisits(range: Range, now: number): Visits {
  let seed = 7;
  const r = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
  const ts = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
  const curve = [2, 1, 1, 0, 0, 1, 2, 4, 7, 9, 10, 11, 13, 12, 11, 11, 12, 14, 16, 18, 17, 14, 9, 5];
  const hours: HourRow[] = [];
  const top = Math.floor(now / 3_600_000) * 3_600_000;
  for (let h = 0; h < 31 * 24; h++) {
    const at = top - h * 3_600_000, nyH = (new Date(at).getUTCHours() + 19) % 24;
    const v = Math.round((curve[nyH] ?? 0) * (1 + (31 * 24 - h) / (31 * 24)) * (h > 50 && h < 70 ? 3 : 1) * (0.6 + r() * 0.8));
    for (const [d, sh] of [["phone", 0.68], ["desktop", 0.32]] as const)
      hours.push({ t: ts(at), k: "from", d, n: Math.round(v * sh) }, { t: ts(at), k: "view", d, n: Math.round(v * sh * (2.2 + r())) });
  }
  const start = rangeStart(range, now);
  const visits = hours.filter((h) => h.k === "from" && Date.parse(`${h.t.replace(" ", "T")}Z`) >= start).reduce((a, h) => a + h.n, 0);
  const pages: DetailRow[] = ([["/", 0.31], ["/b/:id", 0.22], ["/s/a-grade-restaurants", 0.14], ["/n/:id", 0.08], ["/s/assaults-on-asian-new-yorkers", 0.06], ["/benefits", 0.05], ["/biz/50001001", 0.02], ["/biz/50001002", 0.012], ["/biz/50001003", 0.008], ["/z/:id", 0.03], ["/s/building-sales-and-construction", 0.025], ["/t/:id", 0.02], ["/stories", 0.015], ["/restaurant-grades", 0.01], ["other", 0.01]] as const)
    .map(([x, s]) => ({ x, d: "", n: Math.round(visits * 2.6 * s) }));
  const sources: DetailRow[] = ([["direct", 0.38], ["site:t.co", 0.21], ["site:reddit.com", 0.14], ["site:google.com", 0.11], ["ig", 0.06], ["site:com.reddit.frontpage", 0.03], ["site:bing.com", 0.02], ["site:chatgpt.com", 0.015], ["site:streeteasy.com", 0.01]] as const)
    .flatMap(([x, s]) => [{ x, d: "phone", n: Math.round(visits * s * 0.7) }, { x, d: "desktop", n: Math.round(visits * s * 0.3) }]);
  const minutes: MinuteRow[] = [...Array.from({ length: 30 }, (_, i) => ({ t: ts(Math.floor(now / 60_000) * 60_000 - i * 60_000), k: "view", n: Math.round(r() * r() * 5) })), { t: ts(now - 4 * 60_000), k: "from", n: 7 }];
  const paths = [["/", "/b/:id", "/b/:id", "/n/:id"], ["/s/a-grade-restaurants", "/restaurant-grades", "/biz/50001001", "/biz/50001002", "/biz/50001003"], ["/"], ["/s/assaults-on-asian-new-yorkers", "/stories", "/s/building-sales-and-construction"], ["/benefits", "/benefits"], ["/", "/z/:id", "/t/:id", "/b/:id", "/o/:id", "/b/:id"]];
  const from = ["site:t.co", "direct", "site:reddit.com", "site:google.com", "ig", "site:com.reddit.frontpage"];
  const vrows: VisitRow[] = [];
  for (let n = 0; n < 24; n++) {
    const v = (0x1000_0000_0000 + n * 7919).toString(16).padStart(16, "a"), at = now - n * 11 * 60_000 - Math.round(r() * 300_000), d = r() < 0.7 ? "phone" : "desktop";
    vrows.push({ v, t: ts(at), k: "from", x: from[n % from.length]!, d, i: 1 });
    paths[n % paths.length]!.forEach((x, i) => vrows.push({ v, t: ts(at + i * 40_000), k: "view", x, d, i: 0 }));
  }
  const titles = {
    "/s/a-grade-restaurants": "A third of New York's A-grade restaurants were cited for mice, rats or roaches",
    "/s/assaults-on-asian-new-yorkers": "Serious assaults on Asian New Yorkers have doubled",
    "/s/building-sales-and-construction": "Where buildings sell, cranes follow",
    "/biz/50001001": "Sample Noodle House", "/biz/50001002": "Sample Corner Deli", "/biz/50001003": "No such business (50001003)",
  };
  const reads: DetailRow[] = Object.keys(titles).flatMap((p, k) => Array.from({ length: 40 - k * 12 }, () => {
    const secs = Math.round(r() * r() * 240);
    return { x: `${p}:${secs}:${Math.min(100, Math.floor(secs / 16) * 10 + 10)}`, d: "", n: 1 };
  }));
  const src = sourcesOf(sources);
  return {
    at: now, range, live: liveOf(minutes, now), ...seriesOf(hours, now), ...pagesOf(pages, titles),
    sources: src.sources, device: src.device, cloudflare: { visits: Math.round(visits * 0.86), views: Math.round(visits * 2.1) },
    recent: recentOf(vrows, titles), reading: readsOf(reads, titles),
  };
}

const HOLD = 20_000;
const held = new Map<Range, { at: number; body: string }>();

async function bodyFor(range: Range, host: string, sample: boolean): Promise<string> {
  if (import.meta.env.DEV && sample) return JSON.stringify(sampleVisits(range, Date.now()));
  const hit = held.get(range);
  if (hit && Date.now() - hit.at < HOLD) return hit.body;
  let out: Visits | { missing: string };
  try { const r = await readVisits(range, host); out = typeof r === "string" ? { missing: r } : r; }
  catch (err) { console.error("visits: read failed", String(err).slice(0, 200)); out = { missing: "read" }; }
  const body = JSON.stringify(out);
  if (!("missing" in out)) held.set(range, { at: Date.now(), body });
  return body;
}

export async function visitsApiResponse(req: Request, url: URL): Promise<Response> {
  if (req.method !== "GET" || !(await allowed(req))) return notFound();
  const r = url.searchParams.get("range");
  const range: Range = isRange(r) ? r : "today";
  const host = new URL(siteFor(req.url).origin).hostname;
  return new Response(await bodyFor(range, host, url.searchParams.has("sample")), {
    headers: { "content-type": "application/json", "cache-control": "private, no-store", "x-robots-tag": "noindex" },
  });
}
