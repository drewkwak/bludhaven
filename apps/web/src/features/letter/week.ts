// The weekly letter: the week's new stories in one email, sent on Saturday morning to the "letter"
// list (features/mail). A week with no new story sends nothing. The owner sees each letter first
// (ops.server.ts) and it goes out only once approved. This file is the pure part: which stories a
// week holds, and the email they make.
import { button, emailHtml, esc, footerText, INK, type Footer } from "../mail/render";
import type { StoryCard } from "../stories/list";

/** New York's calendar day of a moment, as YYYY-MM-DD. */
export const nyDay = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

const DAY = 86_400_000;

/**
 * The letter a moment belongs to, named by its Saturday (YYYY-MM-DD): from Sunday through Friday,
 * the coming Saturday; on Saturday, that day.
 */
export function letterKey(at: number): string {
  const today = nyDay(at);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  return new Date(Date.parse(`${today}T12:00:00Z`) + ((6 - dow + 7) % 7) * DAY).toISOString().slice(0, 10);
}

/** The Sunday a letter's week starts on. */
export const weekStart = (key: string) => new Date(Date.parse(`${key}T12:00:00Z`) - 6 * DAY).toISOString().slice(0, 10);

/** The stories published in a letter's week (Sunday through its Saturday), newest first. */
export function weekStories(all: StoryCard[], key: string): StoryCard[] {
  const from = weekStart(key);
  return all.filter((s) => s.date >= from && s.date <= key).sort((a, b) => b.date.localeCompare(a.date));
}

/** "Dec 12". */
const day = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const COUNT = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

export interface LetterLinks {
  /** The public site, without a trailing slash. */
  origin: string;
  /** This subscriber's unsubscribe page. */
  unsub: string;
  /** A postal address for the footer, when one is set (MAIL_POSTAL). */
  postal?: string;
  /** HTML put above the letter (the owner's preview note). */
  note?: string;
}

export interface Letter {
  subject: string;
  html: string;
  text: string;
}

/** The email for a week's stories. Undefined for a week without one: nothing is sent. */
export function composeLetter(stories: StoryCard[], key: string, l: LetterLinks): Letter | undefined {
  const [lead, ...rest] = stories;
  if (!lead) return undefined;
  const href = (s: StoryCard) => `${l.origin}${s.path}`;
  const img = (s: StoryCard) => (s.cover.startsWith("/") ? `${l.origin}${s.cover}` : s.cover);
  const meta = (s: StoryCard) => [s.place, day(s.date)].filter(Boolean).join(" · ");
  const n = stories.length;
  const intro =
    n === 1
      ? "A new story from the city’s records this week."
      : `${COUNT[n] ?? n} new stories from the city’s records this week.`;
  const small = `font-size:13px;color:${INK.fg3};margin:0 0 4px`;
  const leadHtml =
    `<a href="${esc(href(lead))}" style="display:block;color:${INK.fg};text-decoration:none">` +
    `<img src="${esc(img(lead))}" alt="${esc(lead.coverAlt)}" width="516" style="display:block;width:100%;height:auto;border-radius:8px;margin:0 0 12px">` +
    `<p style="${small}">${esc(meta(lead))}</p>` +
    `<p style="font-size:20px;line-height:1.3;font-weight:600;margin:0 0 6px">${esc(lead.title)}</p></a>` +
    `<p style="font-size:15px;line-height:1.5;color:${INK.fg2};margin:0 0 16px">${esc(lead.dek)}</p>` +
    button(href(lead), "Read the story");
  const row = (s: StoryCard) =>
    `<tr><td style="padding:16px 0;border-top:1px solid ${INK.rule}"><a href="${esc(href(s))}" style="display:block;color:${INK.fg};text-decoration:none">` +
    `<p style="${small}">${esc(meta(s))}</p>` +
    `<p style="font-size:17px;line-height:1.35;font-weight:600;margin:0 0 4px">${esc(s.title)}</p>` +
    `<p style="font-size:14.5px;line-height:1.45;color:${INK.fg2};margin:0">${esc(s.dek)}</p></a></td></tr>`;
  const body =
    (l.note ?? "") +
    `<p style="font-size:15px;color:${INK.fg2};margin:0 0 18px">${esc(intro)}</p>${leadHtml}` +
    (rest.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0;border-collapse:collapse">${rest.map(row).join("")}</table>`
      : "");
  const foot: Footer = {
    lines: ["You get this because you signed up on Pier. One email a week, only when there’s a new story."],
    links: [
      ["Unsubscribe", l.unsub],
      ["All stories", `${l.origin}/stories`],
      ["Privacy", `${l.origin}/privacy#email`],
    ],
    ...(l.postal ? { postal: l.postal } : {}),
  };
  const subject = lead.title;
  const text =
    [intro, ...stories.map((s) => [`${s.title}`, s.dek, href(s)].join("\n"))].join("\n\n") + footerText(foot);
  return { subject, html: emailHtml("en", `Pier · week of ${day(weekStart(key))}`, body, foot), text };
}
