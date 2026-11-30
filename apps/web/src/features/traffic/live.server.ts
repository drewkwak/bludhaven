// NYC DOT's live traffic cameras, passed through this Worker: the camera list (cached an hour) and
// each camera's latest still (cached two seconds, so a crowd watching one camera is one request a
// beat). Only cameras on DOT's own list can be asked for, so this is never an open proxy, and a
// visitor's browser never talks to DOT directly (the page's CSP keeps images to this origin).
import { TRAFFIC_CAMS } from "@bludhaven/catalog/live";
import { compactCams, type TrafficCamsFile, type UpstreamCam } from "../../lib/traffic";

type Fetch = (
  url: string,
  init?: RequestInit & { cf?: { cacheTtl?: number; cacheEverything?: boolean } },
) => Promise<Response>;

const LIST_S = 3600;
const STILL_S = 2;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let kept: { at: number; file: TrafficCamsFile } | undefined;

// Each camera's latest still, kept two seconds in this Worker's memory, and one DOT request at a time
// per camera: however many people watch one camera, DOT is asked at most once a beat from here. The
// fetch below also asks Cloudflare's edge cache for the same, which covers the Worker's other copies.
type Still = { body: ArrayBuffer; type: string } | undefined;
const stills = new Map<string, { at: number; still: Promise<Still> }>();
const MAX_STILLS = 300;

function still(fetcher: Fetch, id: string, now: number): Promise<Still> {
  const hit = stills.get(id);
  if (hit && now - hit.at < STILL_S * 1000) return hit.still;
  const p = fetcher(`${TRAFFIC_CAMS.image(id)}?t=${Math.floor(now / (STILL_S * 1000))}`, {
    cf: { cacheTtl: STILL_S, cacheEverything: true },
  })
    .then(async (r) => {
      const type = r.headers.get("content-type") ?? "";
      return r.ok && type.startsWith("image/") ? { body: await r.arrayBuffer(), type } : undefined;
    })
    .catch(() => undefined);
  stills.delete(id);
  stills.set(id, { at: now, still: p });
  if (stills.size > MAX_STILLS) stills.delete(stills.keys().next().value!);
  return p;
}

async function list(fetcher: Fetch, now: number): Promise<TrafficCamsFile | undefined> {
  if (kept && now - kept.at < LIST_S * 1000) return kept.file;
  const r = await fetcher(TRAFFIC_CAMS.list, {
    cf: { cacheTtl: LIST_S, cacheEverything: true },
    headers: { accept: "application/json" },
  }).catch(() => undefined);
  if (!r?.ok) return kept?.file;
  const raw = (await r.json().catch(() => undefined)) as UpstreamCam[] | undefined;
  if (!Array.isArray(raw)) return kept?.file;
  const file = compactCams(raw, new Date(now).toISOString());
  if (!file.cams.length) return kept?.file;
  kept = { at: now, file };
  return file;
}

const fail = (status: number, detail: string) =>
  new Response(JSON.stringify({ type: "about:blank", title: "Traffic cameras unavailable", status, detail }), {
    status,
    headers: { "content-type": "application/problem+json", "cache-control": "no-store" },
  });

/** /live/trafficcams (the list) and /live/trafficcams/<id>.jpg (a camera's latest still). */
export async function trafficResponse(path: string, fetcher: Fetch = fetch, now = Date.now()): Promise<Response> {
  const file = await list(fetcher, now);
  if (!file) return fail(502, "NYC DOT's camera list didn't answer.");
  if (path === "")
    return new Response(JSON.stringify(file), {
      headers: { "content-type": "application/json", "cache-control": `public, max-age=${LIST_S / 4}` },
    });
  const id = /^\/([^/]+)\.jpg$/.exec(path)?.[1];
  if (!id || !ID.test(id) || !file.cams.some((c) => c[4] === id)) return fail(404, "No such NYC DOT camera.");
  const got = await still(fetcher, id, now);
  if (!got) return fail(502, "This camera has no picture right now.");
  return new Response(got.body, {
    headers: { "content-type": got.type, "cache-control": `public, max-age=${STILL_S}` },
  });
}
