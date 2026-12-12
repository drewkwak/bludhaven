// Live MTA subway arrivals proxy (/live/subway/<station>?r=A,C,E) with isolate caching.
import { SUBWAY_RT } from "@bludhaven/catalog/live";
import { alertsAt, arrivalsAt, soonest, STATION_ID, type ServiceAlert, type StationArrivals } from "../../lib/gtfsrt";

type Fetch = (url: string, init?: RequestInit & { cf?: { cacheTtl?: number; cacheEverything?: boolean } }) => Promise<Response>;
type AlertFeed = Parameters<typeof alertsAt>[0];

const [FEED_S, ALERTS_S] = [20, 60];
const kept = new Map<string, { at: number; body: Uint8Array }>();
let alertsKept: { at: number; feed: AlertFeed } | undefined;

async function feed(name: string, fetcher: Fetch, now: number): Promise<Uint8Array | undefined> {
  const k = kept.get(name);
  if (k && now - k.at < FEED_S * 1000) return k.body;
  const r = await fetcher(SUBWAY_RT.feed(name), { cf: { cacheTtl: FEED_S, cacheEverything: true } }).catch(() => undefined);
  if (!r?.ok) return k?.body;
  const body = new Uint8Array(await r.arrayBuffer());
  kept.set(name, { at: now, body });
  return body;
}

async function alertsFeed(fetcher: Fetch, now: number): Promise<AlertFeed | undefined> {
  if (alertsKept && now - alertsKept.at < ALERTS_S * 1000) return alertsKept.feed;
  const r = await fetcher(SUBWAY_RT.alerts, { cf: { cacheTtl: ALERTS_S, cacheEverything: true } }).catch(() => undefined);
  if (!r?.ok) return alertsKept?.feed;
  try {
    const f = (await r.json()) as AlertFeed;
    alertsKept = { at: now, feed: f };
    return f;
  } catch { return alertsKept?.feed; }
}

const fail = (status: number, detail: string) =>
  new Response(JSON.stringify({ type: "about:blank", title: "Subway arrivals unavailable", status, detail }), {
    status, headers: { "content-type": "application/problem+json", "cache-control": "no-store" },
  });

export const feedsFor = (routes: string[]): string[] =>
  Object.entries(SUBWAY_RT.feeds).filter(([, rs]) => rs.some((r) => routes.includes(r))).map(([n]) => n);

export async function subwayResponse(path: string, search: URLSearchParams, fetcher: Fetch = fetch, now = Date.now()): Promise<Response> {
  const station = /^\/([^/]+)$/.exec(path)?.[1] ?? "";
  if (!STATION_ID.test(station)) return fail(404, "No such subway station.");
  const routes = (search.get("r") ?? "").split(",").filter(Boolean).slice(0, 12);
  const names = feedsFor(routes);
  if (!names.length) return fail(400, "Name the lines that stop at this station.");
  const t = Math.floor(now / 1000);
  const [bodies, af] = await Promise.all([Promise.all(names.map((n) => feed(n, fetcher, now))), alertsFeed(fetcher, now)]);
  if (bodies.every((b) => !b)) return fail(502, "The MTA's arrival feed didn't answer.");
  let asOf = 0;
  const all = [];
  for (const b of bodies) {
    if (!b) continue;
    try { const a = arrivalsAt(b, station, t); asOf = Math.max(asOf, a.asOf); all.push(...a.next); } catch { /* skip garbled feed */ }
  }
  let alerts: ServiceAlert[] | undefined;
  try { alerts = af ? alertsAt(af, station, routes, t) : undefined; } catch { alerts = undefined; }
  const out: StationArrivals = { station, asOf, next: soonest(all), ...(alerts ? { alerts } : {}) };
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": `public, max-age=${FEED_S}` } });
}
