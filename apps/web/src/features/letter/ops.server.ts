// GET/POST /ops/letter: this week's letter as subscribers will see it, with the owner's Approve or
// Hold above it. Only the owner (Cloudflare Access or the owner pass, like /ops/inbox) gets in;
// anyone else gets a plain 404. Approving saves the draft as shown; it goes out Saturday at 9 AM
// New York, or at the next hourly run when approved later that day.
import { env } from "cloudflare:workers";
import { ownerAllowed } from "../analytics/access.server";
import { listOf } from "../mail/list.server";
import { mailOn, siteOrigin } from "../mail/send.server";
import { emailHtml, esc, INK } from "../mail/render";
import { liveStories } from "../stories/list";
import { loadState, saveState, type LetterEnv, LETTER_OPS_PATH } from "./send.server";
import { statusLine, storiesOf, type LetterState } from "./state";
import { composeLetter, letterKey, weekStories } from "./week";

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "same-origin",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/** Approve or hold this week's letter; a letter already sending stays approved, so the rest get it. */
async function decide(e: LetterEnv, key: string, state: LetterState | undefined, act: unknown) {
  if (state?.done || (act !== "approve" && act !== "hold")) return;
  const paths = state?.approved ? state.paths : weekStories(liveStories(), key).map((s) => s.path);
  const base: LetterState = state ?? { key, paths, approved: false, cursor: "", sent: 0, done: false };
  await saveState(e, { ...base, key, paths, approved: act === "approve" || base.sent > 0 });
}

const btn = (act: string, label: string, solid: boolean) =>
  `<button name="act" value="${act}" style="font:inherit;font-weight:600;font-size:15px;height:40px;padding:0 18px;border-radius:20px;cursor:pointer;${solid ? `border:0;background:${INK.solid};color:${INK.onSolid}` : `border:1px solid ${INK.rule};background:${INK.page};color:${INK.fg}`}">${label}</button>`;

/** The bar above the letter: where it stands, and Approve or Hold. */
function barOf(
  key: string,
  state: LetterState | undefined,
  subscribers: number,
  { on, any }: { on: boolean; any: boolean },
): string {
  const actions =
    state?.done || !any
      ? ""
      : `<form method="post" style="display:flex;gap:8px;margin:12px 0 0">${state?.approved ? btn("hold", "Hold", false) : btn("approve", "Approve", true)}</form>`;
  return (
    `<div style="background:${INK.well};border-radius:10px;padding:14px 16px;margin:0 0 24px">` +
    `<p style="font-size:14px;color:${INK.fg2};margin:0">${esc(`Letter for Saturday ${key}. ${statusLine(state, subscribers, on)}`)}</p>${actions}</div>`
  );
}

export async function letterOpsResponse(req: Request, url: URL, e = env as LetterEnv): Promise<Response> {
  if (!(await ownerAllowed(req))) return notFound();
  const key = letterKey(Date.now());
  const state = await loadState(e, key);
  if (req.method === "POST") {
    if (req.headers.get("origin") !== url.origin) return new Response("Forbidden", { status: 403 });
    await decide(e, key, state, (await req.formData()).get("act"));
    return new Response(null, { status: 303, headers: { location: LETTER_OPS_PATH } });
  }
  const stories = state?.approved ? storiesOf(state.paths) : weekStories(liveStories(), key);
  const subscribers = (await listOf(e)?.stats("letter"))?.total ?? 0;
  const bar = barOf(key, state, subscribers, { on: mailOn(e), any: stories.length > 0 });
  const origin = siteOrigin(e, url.origin);
  const letter = composeLetter(stories, key, {
    origin,
    unsub: `${origin}${LETTER_OPS_PATH}`,
    postal: e.MAIL_POSTAL,
    note: bar,
  });
  const html =
    letter?.html ??
    emailHtml("en", "Letter", `${bar}<p style="font-size:15px;margin:0">No new story this week, so no letter.</p>`, {
      lines: [],
      links: [],
    });
  return new Response(html, { headers: HEADERS });
}
