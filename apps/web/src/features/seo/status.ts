// Pages for something that does not exist (a lot, place, business, network or finding with no
// record) still render their "not found" view, and are served as 404 so search engines drop the
// URL. A route's `headers` carry the status to server.ts, which sets it on the HTML response; a
// client navigation never reads them. Kept import-free: the route files are in every page's bundle.

export const STATUS_HEADER = "x-bh-status";

/** The 404 marker when the loader found no such record; "data" (nothing published yet) stays 200. */
export function notFoundHeaders(
  res: { ok: boolean; v?: unknown } | undefined,
  missing?: boolean,
): Record<string, string> {
  const v = res?.ok ? (res.v as { missing?: unknown } | undefined) : undefined;
  const gone = missing ?? (!!v && typeof v === "object" && "missing" in v && v.missing !== "data");
  return res?.ok && gone ? { [STATUS_HEADER]: "404" } : {};
}

/** server.ts: the page's response with the marked status, and without the marker. */
export function withPageStatus(res: Response): Response {
  if (!res.headers.has(STATUS_HEADER)) return res;
  const marked = res.status === 200 && res.headers.get(STATUS_HEADER) === "404";
  const out = new Response(res.body, {
    status: marked ? 404 : res.status,
    statusText: marked ? "Not Found" : res.statusText,
    headers: res.headers,
  });
  out.headers.delete(STATUS_HEADER);
  return out;
}
