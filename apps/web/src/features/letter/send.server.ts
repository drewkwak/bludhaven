// Sending the weekly letter (week.ts). Two Cron Triggers (wrangler.jsonc) run it:
//  - PREVIEW_CRON, Friday evening: when the week has a story, saves the week's draft and emails the
//    owner a preview with a link to approve it (/ops/letter).
//  - SEND_CRON, hourly on Saturday from 9 AM New York: sends an approved letter in batches, each
//    run carrying on where the last stopped. A letter approved later on Saturday goes at the next run.
// The draft's state is one small file in the bucket, outside pub/ (ops/letter/<saturday>.json).
// Mail is off (features/mail) on staging, previews and development, so none of this sends there.
import { env } from "cloudflare:workers";
import { listOf } from "../mail/list.server";
import { mailOn, sendMail, siteOrigin, unsubLink, type MailEnv } from "../mail/send.server";
import { button, esc, INK } from "../mail/render";
import { liveStories, type StoryCard } from "../stories/list";
import type { Sub } from "../mail/book";
import { storiesOf, type LetterState } from "./state";
import { composeLetter, letterKey, weekStories } from "./week";

export const LETTER_OPS_PATH = "/ops/letter";
/** Friday 5 PM New York (22:00 UTC in winter, 6 PM in summer). */
export const PREVIEW_CRON = "0 22 * * 5";
/** Saturday 9 AM to 6 PM New York, hourly (UTC; an hour later in summer). */
export const SEND_CRON = "0 14-23 * * 6";

/** Emails one run may send: each costs a few subrequests (the list, the send, the mark). */
const PER_RUN = 200;
const BATCH = 50;

export type LetterEnv = MailEnv & { PUB?: R2Bucket };
type MailListStub = NonNullable<ReturnType<typeof listOf>>;

const fileOf = (key: string) => `ops/letter/${key}.json`;

export async function loadState(e: LetterEnv, key: string): Promise<LetterState | undefined> {
  const obj = await e.PUB?.get(fileOf(key));
  return obj ? obj.json<LetterState>() : undefined;
}
export async function saveState(e: LetterEnv, s: LetterState): Promise<void> {
  await e.PUB?.put(fileOf(s.key), JSON.stringify(s), { httpMetadata: { contentType: "application/json" } });
}

/** The site's contact address (the same one /privacy shows), where previews go. */
export const ownerAddress = (e: MailEnv): string | undefined => {
  const origin = siteOrigin(e);
  return origin ? `hello@${new URL(origin).host.replace(/^www\./, "")}` : undefined;
};

/** Friday: save the week's draft and send the owner its preview. */
export async function previewLetter(e: LetterEnv, at: number): Promise<string> {
  if (!mailOn(e) || !e.PUB) return "off";
  const key = letterKey(at);
  const stories = weekStories(liveStories(), key);
  if (!stories.length) return "no stories";
  const before = await loadState(e, key);
  const state: LetterState = before ?? { key, paths: [], approved: false, cursor: "", sent: 0, done: false };
  if (!state.approved) state.paths = stories.map((s) => s.path);
  await saveState(e, state);
  const to = ownerAddress(e);
  const origin = siteOrigin(e);
  if (!to) return "no owner";
  const n = (await listOf(e)?.stats("letter"))?.total ?? 0;
  const ops = `${origin}${LETTER_OPS_PATH}`;
  const note =
    `<div style="background:${INK.well};border-radius:10px;padding:14px 16px;margin:0 0 24px">` +
    `<p style="font-size:14px;color:${INK.fg2};margin:0 0 12px">${esc(`Preview. Goes to ${n} subscriber${n === 1 ? "" : "s"} Saturday at 9 AM, only once you approve it.`)}</p>` +
    `${button(ops, "Review and approve")}</div>`;
  const letter = composeLetter(storiesOf(state.paths), key, { origin, unsub: ops, postal: e.MAIL_POSTAL, note });
  if (!letter) return "no stories";
  await sendMail(e, {
    to,
    list: "letter",
    subject: `Preview: ${letter.subject}`,
    html: letter.html,
    text: `Preview. Approve it at ${ops}\n\n${letter.text}`,
    transactional: true,
  });
  return `previewed ${state.paths.length}`;
}

/** Sends the letter to one batch of subscribers, moving the cursor; how many it sent. */
async function sendBatch(
  e: LetterEnv,
  list: MailListStub,
  state: LetterState,
  batch: { stories: StoryCard[]; subs: Sub[] },
) {
  const { stories, subs } = batch;
  const origin = siteOrigin(e);
  let n = 0;
  for (const s of subs) {
    state.cursor = s.email;
    if (!s.confirmed || s.last_sent === state.key) continue;
    const letter = composeLetter(stories, state.key, {
      origin,
      unsub: unsubLink(origin, s.unsub),
      postal: e.MAIL_POSTAL,
    });
    if (!letter) return n;
    const ok = await sendMail(e, { to: s.email, list: "letter", ...letter, unsub: s.unsub }).catch(() => false);
    if (!ok) continue;
    await list.markSent(s.email, "letter", state.key);
    state.sent++;
    n++;
  }
  return n;
}

/** Saturday: send an approved letter to the next subscribers, up to PER_RUN of them. */
export async function sendLetter(e: LetterEnv, at: number): Promise<string> {
  const list = listOf(e);
  if (!mailOn(e) || !e.PUB || !list) return "off";
  const state = await loadState(e, letterKey(at));
  if (!state?.approved || state.done) return state ? "not approved or done" : "no draft";
  const stories = storiesOf(state.paths);
  let sentNow = 0;
  while (sentNow < PER_RUN && !state.done) {
    const subs = await list.batch("letter", state.cursor, BATCH);
    sentNow += await sendBatch(e, list, state, { stories, subs });
    state.done = subs.length < BATCH || !stories.length;
  }
  await saveState(e, state);
  return `sent ${sentNow}${state.done ? ", done" : ""}`;
}

/** The Cron Trigger: which run a schedule starts. */
export async function letterCron(cron: string, at: number, e = env as LetterEnv): Promise<string | undefined> {
  if (cron === PREVIEW_CRON) return previewLetter(e, at);
  if (cron === SEND_CRON) return sendLetter(e, at);
  return undefined;
}
