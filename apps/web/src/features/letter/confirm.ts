// The weekly letter's confirmation email: what the letter is, one button, and the latest stories so
// the reader sees what they are signing up for. Pure, so tests and the mock renderer can call it.
import { button, emailHtml, esc, footerText, headline, INK, para } from "../mail/render";
import { LETTER_CONFIRM } from "../mail/words";
import type { MailLang } from "../mail/shape";
import type { StoryCard } from "../stories/list";
import { section, storyRows } from "./week";

/** How many recent stories the confirmation shows. */
export const CONFIRM_STORIES = 3;

export function letterConfirm(
  lang: MailLang,
  link: string,
  site: { origin: string; stories: StoryCard[] },
): { subject: string; html: string; text: string } {
  const w = LETTER_CONFIRM[lang];
  const recent = site.stories.slice(0, CONFIRM_STORIES);
  const foot = { lines: [], links: [], home: site.origin, pre: w.pre };
  const body =
    headline(w.headline) +
    para(esc(w.lead)) +
    `<div style="margin:6px 0 0">${button(link, w.button)}</div>` +
    (recent.length ? section(w.latest) + storyRows(recent, site.origin) : "") +
    `<p class="p3" style="font-size:13px;line-height:1.55;color:${INK.fg3};margin:28px 0 0">${esc(w.ignore)}</p>`;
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
