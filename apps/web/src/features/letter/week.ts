// The weekly letter: the week's new stories in one email, sent on Saturday morning to the "letter"
// list (features/mail). A week with no new story sends nothing. The owner sees each letter first
// (ops.server.ts) and it goes out only once approved. This file is the pure part: which stories a
// week holds, and the email they make.
import { button, emailHtml, esc, footerText, INK, para, type Footer } from "../mail/render";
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

/** "Saturday, December 12". */
const longDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

const COUNT = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

const href = (s: StoryCard, origin: string) => `${origin}${s.path}`;
const img = (s: StoryCard, origin: string) => (s.cover.startsWith("/") ? `${origin}${s.cover}` : s.cover);
const meta = (s: StoryCard) => [s.place, day(s.date)].filter(Boolean).join(" · ");
const KICKER = `font-size:13px;line-height:1.4;color:${INK.fg3};margin:0 0 6px`;

/** A story with its picture across the email, its headline and its line. */
export function storyLead(s: StoryCard, origin: string, label = "Read the story"): string {
  return (
    `<a href="${esc(href(s, origin))}" class="p1" style="display:block;color:${INK.fg};text-decoration:none">` +
    `<img src="${esc(img(s, origin))}" alt="${esc(s.coverAlt)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px;margin:0 0 16px">` +
    `<p class="p3" style="${KICKER}">${esc(meta(s))}</p>` +
    `<p class="p1" style="font-size:22px;line-height:1.28;font-weight:700;letter-spacing:-0.01em;margin:0 0 8px">${esc(s.title)}</p></a>` +
    para(esc(s.dek)) +
    button(href(s, origin), label)
  );
}

/** Stories as rows: a small picture beside the headline. */
export function storyRows(stories: StoryCard[], origin: string): string {
  const row = (s: StoryCard) =>
    `<tr><td class="rl th" valign="top" width="132" style="padding:18px 16px 18px 0;border-top:1px solid ${INK.rule}">` +
    `<a href="${esc(href(s, origin))}"><img src="${esc(img(s, origin))}" alt="${esc(s.coverAlt)}" width="132" height="74" style="display:block;width:132px;height:74px;border:0;border-radius:8px"></a></td>` +
    `<td class="rl" valign="top" style="padding:16px 0;border-top:1px solid ${INK.rule}">` +
    `<a href="${esc(href(s, origin))}" class="p1" style="display:block;color:${INK.fg};text-decoration:none">` +
    `<p class="p3" style="${KICKER};margin:0 0 4px">${esc(meta(s))}</p>` +
    `<p class="p1 rt" style="font-size:16.5px;line-height:1.35;font-weight:600;margin:0">${esc(s.title)}</p></a></td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${stories.map(row).join("")}</table>`;
}

/** A small heading over a group of stories. */
export const section = (text: string) =>
  `<p class="p3" style="font-size:12px;line-height:1.4;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${INK.fg3};margin:36px 0 2px">${esc(text)}</p>`;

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
  const n = stories.length;
  const intro = n === 1 ? "A new story this week" : `${COUNT[n] ?? n} new stories this week`;
  const body =
    (l.note ?? "") +
    `<p class="p3" style="${KICKER}">${esc(longDay(key))}</p>` +
    `<p class="p1" style="font-size:15px;line-height:1.4;font-weight:600;color:${INK.fg};margin:0 0 20px">${esc(intro)}</p>` +
    storyLead(lead, l.origin) +
    (rest.length ? section("Also this week") + storyRows(rest, l.origin) : "");
  const foot: Footer = {
    lines: ["You get this because you signed up on Pier. One email a week, only when there’s a new story."],
    links: [
      ["Unsubscribe", l.unsub],
      ["All stories", `${l.origin}/stories`],
      ["Privacy", `${l.origin}/privacy#email`],
    ],
    ...(l.postal ? { postal: l.postal } : {}),
    home: l.origin,
    pre: lead.dek,
  };
  const subject = lead.title;
  const text =
    [`${intro}.`, ...stories.map((s) => [s.title, s.dek, href(s, l.origin)].join("\n"))].join("\n\n") + footerText(foot);
  return { subject, html: emailHtml("en", `Pier · ${longDay(key)}`, body, foot), text };
}
