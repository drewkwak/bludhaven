// The weekly letter's confirmation email: what the letter is, one button, and the latest stories so
// the reader sees what they are signing up for. An address that is already subscribed gets the same
// email without the button and with a way out, so signing up twice never asks twice. Pure, so tests
// can call it.
import { button, emailHtml, esc, footerText, headline, INK, para } from "../mail/render";
import { LETTER_CONFIRM } from "../mail/words";
import type { MailLang } from "../mail/shape";
import type { StoryCard } from "../stories/list";
import { section, storyRows } from "./week";

/** How many recent stories the confirmation shows. */
export const CONFIRM_STORIES = 3;

export interface ConfirmSite {
  origin: string;
  stories: StoryCard[];
}

export interface Mail {
  subject: string;
  html: string;
  text: string;
}

const small = (text: string) =>
  `<p class="p3" style="font-size:13px;line-height:1.55;color:${INK.fg3};margin:28px 0 0">${esc(text)}</p>`;

/** The email with one button to the confirm link. */
export function letterConfirm(lang: MailLang, link: string, site: ConfirmSite): Mail {
  const w = LETTER_CONFIRM[lang];
  const recent = site.stories.slice(0, CONFIRM_STORIES);
  const foot = { lines: [], links: [], home: site.origin, pre: w.pre };
  const body =
    headline(w.headline) +
    para(esc(w.lead)) +
    `<div style="margin:6px 0 0">${button(link, w.button)}</div>` +
    (recent.length ? section(w.latest) + storyRows(recent, site.origin) : "") +
    small(w.ignore);
  const text = [
    w.headline,
    w.lead,
    `${w.button}: ${link}`,
    ...recent.map((s) => `${s.title}\n${site.origin}${s.path}`),
    w.ignore,
  ]
    .join("\n\n")
    .concat(footerText(foot));
  return { subject: w.subject, html: emailHtml(lang, w.subject, body, foot), text };
}

/** The email for an address that is already subscribed: nothing to confirm, and how to stop. */
export function letterAlready(lang: MailLang, unsub: string, site: ConfirmSite): Mail {
  const w = LETTER_CONFIRM[lang];
  const recent = site.stories.slice(0, CONFIRM_STORIES);
  const foot = { lines: [], links: [[w.stop, unsub]] as [string, string][], home: site.origin, pre: w.alreadyLead };
  const body =
    headline(w.alreadyHeadline) +
    para(esc(w.alreadyLead)) +
    (recent.length ? section(w.latest) + storyRows(recent, site.origin) : "");
  const text = [w.alreadyHeadline, w.alreadyLead, ...recent.map((s) => `${s.title}\n${site.origin}${s.path}`)]
    .join("\n\n")
    .concat(footerText(foot));
  return { subject: w.alreadySubject, html: emailHtml(lang, w.alreadySubject, body, foot), text };
}
