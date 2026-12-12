// The answer when a request fails outside a page's own error screen. Kept free of Worker imports so
// the unit tests can call it directly.

/**
 * What a visitor gets when a request fails outside the page's own error screen (a storage read that
 * throws, a drawing that breaks): a plain, scriptless page or a 503 a client can retry, never
 * Cloudflare's own error page. Logged, so the failure shows in the Worker's logs.
 */
/** The page's words by language (the app's messages may be what failed to load, so they are here). */
const DOWN = {
  en: ["Pier didn't load", "Something failed on our side. Try again in a minute.", "Try again"],
  es: ["Pier no carga ahora", "Algo falló de nuestro lado. Vuelve a intentarlo en un minuto.", "Reintentar"],
  "zh-hans": ["Pier暂时无法打开", "我们这边出了问题，请过一分钟再试。", "重试"],
  "zh-hant": ["Pier暫時無法打開", "我們這邊出了問題，請過一分鐘再試。", "重試"],
} as const;

export function unavailable(req: Request, url: URL, err: unknown): Response {
  console.error("request failed", url.pathname, String(err));
  const headers: Record<string, string> = { "cache-control": "no-store", "retry-after": "30" };
  const wantsPage =
    req.method === "GET" &&
    (req.headers.get("accept") ?? "").includes("text/html") &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/pub/");
  if (!wantsPage)
    return new Response("unavailable, retry shortly", {
      status: 503,
      headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
    });
  const lang = (["es", "zh-hans", "zh-hant"] as const).find((l) => url.pathname === `/${l}` || url.pathname.startsWith(`/${l}/`)) ?? "en";
  const [title, line, again] = DOWN[lang];
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><h1>${title}</h1><p>${line}</p><p><a href="${url.pathname}${url.search}">${again}</a></p></html>`;
  // A static page with no script or style: its own policy, so the app's nonce policy is not applied.
  return new Response(html, {
    status: 503,
    headers: {
      ...headers,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
