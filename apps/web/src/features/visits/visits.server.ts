// /ops/visits (the page) and /api/ops/visits (its data): the site's visitors, for its owner only.
// The same gate as the suggestion inbox; anyone else gets a plain 404 from both, so neither is
// known to exist. In local development the gate is open and ?sample=1 draws made-up numbers.
import { ownerAllowed } from "../analytics/access.server";
import { siteFor } from "../seo/site.server";
import { readVisits } from "./query.server";
import { isRange, type Range, type Visits } from "./report";

export const VISITS_PATH = "/ops/visits";
export const VISITS_API = "/api/ops/visits";
/** The page, also under the Spanish prefix, which draws the same route. */
export const isVisitsPage = (path: string) => /^(?:\/es)?\/ops\/visits\/?$/.test(path);

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
const allowed = (req: Request) => (import.meta.env.DEV ? Promise.resolve(true) : ownerAllowed(req));

/** The page itself: undefined lets the app draw it; anyone but the owner gets a 404. */
export async function visitsPageGate(req: Request): Promise<Response | undefined> {
  return (await allowed(req)) ? undefined : notFound();
}

/** Reads are held this long per range, so refreshing phones don't each cost five queries. */
const HOLD = 20_000;
const held = new Map<Range, { at: number; body: string }>();

async function bodyFor(range: Range, host: string, sample: boolean): Promise<string> {
  if (import.meta.env.DEV && sample) {
    const { sampleVisits } = await import("./sample");
    return JSON.stringify(sampleVisits(range, Date.now()));
  }
  const hit = held.get(range);
  if (hit && Date.now() - hit.at < HOLD) return hit.body;
  let out: Visits | { missing: string };
  try {
    const r = await readVisits(range, host);
    out = typeof r === "string" ? { missing: r } : r;
  } catch (err) {
    console.error("visits: read failed", String(err).slice(0, 200));
    out = { missing: "read" };
  }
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
