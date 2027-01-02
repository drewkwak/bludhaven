// The opening page: how a person with an old browser and a script that only says it is one are told
// apart. On January 1 2027 more than twenty versions of Chrome, Edge and Firefox, each months out of
// date, asked production for about 80,000 pages and never once for a script or a style sheet, which
// no browser can do without. They send a browser's headers, so nothing in one request gives them away.
// An out-of-date browser that arrives with no link behind it gets a tiny page first, whose script
// opens the real one. A browser runs it in the time of one request. Nothing is stored on the device:
// the real address is asked for with MARK on the end, which the page takes off again.
import { isInternal } from "../../lib/internal.server";
import { makeNonce } from "../../security";
import { ASKED_BY_A_PERSON, LINK_PREVIEW, SEARCH, turnedAway, turnedAwayResponse } from "./crawlers.server";

const MARK = "opened=1";
const MARKED = /[?&]opened=1$/;

/** The newest Chrome, Edge and Firefox asked to open a page this way; Chrome 159 was current in January 2027. */
const OLD = 156;
/** Nothing but a desktop or Android Chrome, Edge or Firefox: browsers built on them (Samsung, Opera) and apps name themselves. */
const BARE =
  /^Mozilla\/5\.0 \([^)]*\) (?:AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/(\d+)[\d.]* (?:Mobile )?Safari\/537\.36(?: Edg\/[\d.]+)?|Gecko\/[\d.]+ Firefox\/(\d+)[\d.]*)$/;

/** A page asked for by what may be a script: see above. Anything that came from a link, and everything that isn't a page, is let through. */
export function mustOpen(req: Request): boolean {
  if (req.method !== "GET" || MARKED.test(req.url) || isInternal(req)) return false;
  const h = (name: string) => req.headers.get(name) ?? "";
  const ua = h("user-agent");
  const [, chrome, firefox] = BARE.exec(ua) ?? [];
  const version = Number(chrome ?? firefox ?? Number.NaN);
  if (!(version <= OLD) || SEARCH.test(ua) || LINK_PREVIEW.test(ua) || ASKED_BY_A_PERSON.test(ua)) return false;
  if (h("referer") !== "" || !/^(?:none)?$/.test(h("sec-fetch-site"))) return false;
  return h("sec-fetch-mode") === "navigate" || h("accept").includes("text/html");
}

/** The opening page. It sends no referrer on, so the real page counts the visit as it would have: direct. */
export function openingResponse(nonce: string): Response {
  // With the origin, or an address that starts with two slashes would lead to another site.
  const script = `location.replace(location.origin+location.pathname+location.search+(location.search?"&":"?")+"${MARK}"+location.hash)`;
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><meta name="referrer" content="no-referrer"><title>Pier</title><script nonce="${nonce}">${script}</script><noscript>Turn on JavaScript to open this page.</noscript>\n`,
    {
      // A refusal to anything that doesn't run it, and never kept.
      status: 403,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store, no-transform",
        "x-robots-tag": "noindex",
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors *`,
      },
    },
  );
}

/** Production's answer to a request no page is made for: a crawler that is kept out, or a page still to be opened. */
export function notServed(req: Request, opened: boolean): Response | undefined {
  if (turnedAway(req)) return turnedAwayResponse();
  return !opened && mustOpen(req) ? openingResponse(makeNonce()) : undefined;
}

/** The request without the mark, as the rest of the app should see it; undefined when it has none. */
export function unmarked(req: Request): Request | undefined {
  return MARKED.test(req.url) ? new Request(req.url.replace(MARKED, ""), req) : undefined;
}

/** Takes the mark off the address bar, first thing in the page: before the app reads the address, and before anyone copies it. */
export const unmarkScript = (nonce: string) =>
  `<script nonce="${nonce}">history.replaceState(history.state,"",location.href.replace(/[?&]opened=1(?=#|$)/,""))</script>`;
