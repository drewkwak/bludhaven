// GET/POST /ops/inbox: the suggestion inbox, for the site's owner only. Either Cloudflare Access
// (opsGate) or the owner's pass cookie (ask/pass) lets a browser in; the QA pass works on staging
// and previews only. Anyone else gets a plain 404.
import { env } from "cloudflare:workers";
import { passOf, type PassEnv } from "../../ask/pass";
import { opsGate } from "../analytics/access.server";
import { siteFor } from "../seo/site.server";
import { inboxHtml, INBOX_PATH, type View } from "./admin";
import { isStatus } from "./shape";
import { inboxOf, type SuggestEnv } from "./suggest.server";

async function allowed(req: Request): Promise<boolean> {
  if (!(await opsGate(req))) return true;
  const pass = await passOf(env as PassEnv, req.headers.get("cookie"));
  return pass?.who === "owner" || (pass?.who === "qa" && !siteFor(req.url).index);
}

const HEADERS = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex",
  // Not no-referrer: with it, browsers send "Origin: null" on the page's own form posts.
  "referrer-policy": "same-origin",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

export async function inboxResponse(req: Request, url: URL): Promise<Response> {
  const inbox = inboxOf(env as SuggestEnv);
  if (!inbox || !(await allowed(req)))
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const s = url.searchParams.get("s");
  const view: View = isStatus(s) ? s : "open";
  if (req.method === "POST") {
    // The pass cookie is SameSite=Lax, so another site can't post with it; Origin is checked too.
    if (req.headers.get("origin") !== url.origin) return new Response("Forbidden", { status: 403 });
    const f = await req.formData();
    const text = (k: string) => {
      const v = f.get(k);
      return typeof v === "string" ? v : "";
    };
    await inbox.update(text("id"), f.get("status"), text("note"));
    return new Response(null, { status: 303, headers: { location: `${INBOX_PATH}?s=${view}` } });
  }
  const [rows, counts] = await Promise.all([inbox.list(view), inbox.counts()]);
  return new Response(inboxHtml(view, rows, counts), {
    headers: { ...HEADERS, "content-type": "text/html; charset=utf-8" },
  });
}
