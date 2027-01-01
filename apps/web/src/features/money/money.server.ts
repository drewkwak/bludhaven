// The server side of what pays for the site (ADR 0030): the public config for the root loader, and
// GET /api/v1/sponsor, which asks the ad network for one line on the visitor's behalf. The visitor's
// browser never talks to the network: no script, no image, no cookie, and the request carries
// neither their IP address nor their browser. The view is counted from here, once per line served.
import { env, waitUntil } from "cloudflare:workers";
import { getCookie } from "@tanstack/react-start/server";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { DONATE_CARD_COOKIE, lineFromDecision, moneyFrom, publisherOk, type Money, type MoneyEnv, type SponsorLine } from "./config";

interface SponsorEnv extends MoneyEnv {
  /** Optional Worker secret: EthicalAds' API token, for its authenticated server-to-server call. */
  ETHICALADS_TOKEN?: string;
  /** The network's ad type slug for a text line (EthicalAds sets these per publisher). */
  ETHICALADS_AD_TYPE?: string;
}
const e = () => env as unknown as SponsorEnv;

/** The site's config, plus whether this visitor closed the donation card. */
export const currentMoney = (): Money => ({ ...moneyFrom(e()), ...(getCookie(DONATE_CARD_COOKIE) === "off" ? { cardOff: true as const } : {}) });

// The network asks publishers to name themselves in the User-Agent; the site's name, never the visitor's browser.
const UA = BRAND_NAME.toLowerCase();
const DECISION = "https://server.ethicalads.io/api/v1/decision/";
// What the site is about, so the network picks a fitting advertiser; nothing about the visitor.
const KEYWORDS = ["housing", "real-estate", "open-data", "civic-tech", "new-york"];

const none = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

/** One sponsor line, or 204 when there is none (nothing configured, no ad, the network slow or down). */
export async function sponsorResponse(): Promise<Response> {
  const m = currentMoney();
  if (!m.sponsor) return none();
  if (m.sponsor.kind === "direct") {
    const line: SponsorLine = { text: m.sponsor.text, url: m.sponsor.url, via: "" };
    return Response.json(line, { headers: { "cache-control": "public, max-age=300" } });
  }
  const pub = (e().ETHICALADS_PUBLISHER ?? "").trim();
  if (!publisherOk(pub)) return none();
  const adType = /^[a-z0-9-]{1,40}$/.test(e().ETHICALADS_AD_TYPE ?? "") ? e().ETHICALADS_AD_TYPE! : "text-v1";
  const token = e().ETHICALADS_TOKEN;
  let res: Response;
  try {
    res = token
      ? await fetch(DECISION, {
          method: "POST",
          headers: {
            authorization: `Token ${token}`,
            "content-type": "application/json",
            "user-agent": `${UA} +${pub}`,
          },
          body: JSON.stringify({
            publisher: pub,
            placements: [{ div_id: "bh-sponsor", ad_type: adType, priority: 10 }],
            keywords: KEYWORDS,
          }),
          signal: AbortSignal.timeout(1500),
        })
      : await fetch(
          `${DECISION}?${new URLSearchParams({ publisher: pub, div_ids: "bh-sponsor", ad_types: adType, keywords: KEYWORDS.join("|") })}`,
          {
            headers: { "user-agent": `${UA} +${pub}` },
            signal: AbortSignal.timeout(1500),
          },
        );
  } catch {
    return none();
  }
  if (!res.ok) return none();
  const line = lineFromDecision(await res.json().catch(() => null));
  if (!line) return none();
  const { viewUrl, ...shown } = line;
  // The network counts the view when its view URL is fetched; done after answering, never by the browser.
  if (viewUrl)
    waitUntil(
      fetch(viewUrl, { headers: { "user-agent": `${UA} +${pub}` } }).then(
        () => {},
        () => {},
      ),
    );
  return Response.json(shown, { headers: { "cache-control": "no-store" } });
}
