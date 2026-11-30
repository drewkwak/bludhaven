// The MTA's live subway arrivals, passed through this Worker: /live/subway/<station>?r=A,C,E reads
// only the feeds for those lines (each cached 20 seconds, so a crowd is one MTA request a beat) and
// answers the next trains at that station. Station ids and routes are checked against the MTA's
// own lists, so this is never an open proxy, and a visitor's browser never talks to the MTA.
import { SUBWAY_RT } from "@bludhaven/catalog/live";
import { arrivalsAt, soonest, STATION_ID, type StationArrivals } from "../../lib/gtfsrt";

type Fetch = (
  url: string,
  init?: RequestInit & { cf?: { cacheTtl?: number; cacheEverything?: boolean } },
) => Promise<Response>;

const FEED_S = 20;
const kept = new Map<string, { at: number; body: Uint8Array }>();

async function feed(name: string, fetcher: Fetch, now: number): Promise<Uint8Array | undefined> {
  const k = kept.get(name);
  if (k && now - k.at < FEED_S * 1000) return k.body;
  const r = await fetcher(SUBWAY_RT.feed(name), { cf: { cacheTtl: FEED_S, cacheEverything: true } }).catch(
    () => undefined,
  );
  if (!r?.ok) return k?.body;
  const body = new Uint8Array(await r.arrayBuffer());
  kept.set(name, { at: now, body });
  return body;
}

const fail = (status: number, detail: string) =>
  new Response(JSON.stringify({ type: "about:blank", title: "Subway arrivals unavailable", status, detail }), {
    status,
    headers: { "content-type": "application/problem+json", "cache-control": "no-store" },
  });

/** Feeds carrying any of these routes. */
export function feedsFor(routes: string[]): string[] {
  return Object.entries(SUBWAY_RT.feeds)
    .filter(([, rs]) => rs.some((r) => routes.includes(r)))
    .map(([n]) => n);
}

export async function subwayResponse(
  path: string,
  search: URLSearchParams,
  fetcher: Fetch = fetch,
  now = Date.now(),
): Promise<Response> {
  const station = /^\/([^/]+)$/.exec(path)?.[1] ?? "";
  if (!STATION_ID.test(station)) return fail(404, "No such subway station.");
  const routes = (search.get("r") ?? "").split(",").filter(Boolean).slice(0, 12);
  const names = feedsFor(routes);
  if (!names.length) return fail(400, "Name the lines that stop at this station.");
  const t = Math.floor(now / 1000);
  const bodies = await Promise.all(names.map((n) => feed(n, fetcher, now)));
  if (bodies.every((b) => !b)) return fail(502, "The MTA's arrival feed didn't answer.");
  let asOf = 0;
  const all = [];
  for (const b of bodies) {
    if (!b) continue;
    try {
      const a = arrivalsAt(b, station, t);
      asOf = Math.max(asOf, a.asOf);
      all.push(...a.next);
    } catch {
      // A truncated or garbled feed leaves its lines out; the others still answer.
    }
  }
  const out: StationArrivals = { station, asOf, next: soonest(all) };
  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": `public, max-age=${FEED_S}` },
  });
}
