// Owner alerts: short emails to the site's owner when a suggestion arrives, someone confirms an email
// subscription, or a New York day passes VISITS_ALERT visits. This file only words them; sending is
// in alerts.server.ts. They carry counts and the suggestion's own text, never a subscriber's address
// or anything about a visitor.
import type { Draft } from "../suggest/shape";
import type { List } from "../mail/shape";
import { emailHtml, esc, INK } from "../mail/render";

/** Visits in one New York day that earn an alert (once per day). */
export const VISITS_ALERT = 1000;
export const VISITS_PATH = "/ops/visits";

export interface Alert {
  subject: string;
  /** Plain lines; the last one may be a link. */
  lines: string[];
}

const LIST_NAME: Record<List, string> = { letter: "weekly story email", watch: "Pier Watch" };
const n = (x: number) => x.toLocaleString("en-US");

export function suggestionAlert(d: Draft, origin: string, inboxPath: string): Alert {
  const head = d.text.replace(/\s+/g, " ").trim();
  const short = head.length > 60 ? `${head.slice(0, 57)}...` : head;
  return {
    subject: `Suggestion (${d.kind}): ${short}`,
    lines: [
      d.text.trim(),
      [
        d.page ? `Page: ${d.page}` : "",
        d.lang && d.lang !== "en" ? `Language: ${d.lang}` : "",
        `Reply address: ${d.contact ? "yes" : "no"}`,
      ]
        .filter(Boolean)
        .join(" · "),
      `${origin}${inboxPath}`,
    ],
  };
}

export function signupAlert(list: List, total: number, page: string): Alert {
  const lines = [`Someone confirmed the ${LIST_NAME[list]}. ${n(total)} subscriber${total === 1 ? "" : "s"} now.`];
  if (page) lines.push(`Signed up on ${page}`);
  return { subject: `New subscriber: ${LIST_NAME[list]} (${n(total)} total)`, lines };
}

export function visitsAlert(visits: number, day: string, time: string, origin: string): Alert {
  return {
    subject: `Pier passed ${n(VISITS_ALERT)} visits today (${n(visits)})`,
    lines: [`${n(visits)} visits on ${day} as of ${time} New York time.`, `${origin}${VISITS_PATH}`],
  };
}

/** The alert as an email: plain text, and the same lines in the shared light layout. */
export function alertEmail(a: Alert): { subject: string; text: string; html: string } {
  const isLink = (l: string) => /^https?:\/\//.test(l);
  const body = a.lines
    .map((l) =>
      isLink(l)
        ? `<p style="margin:0 0 14px"><a href="${esc(l)}" style="color:${INK.fg}">${esc(l)}</a></p>`
        : `<p style="margin:0 0 14px;white-space:pre-wrap;font-size:15px;line-height:1.5">${esc(l)}</p>`,
    )
    .join("\n");
  return {
    subject: a.subject,
    text: a.lines.join("\n\n"),
    html: emailHtml("en", a.subject, body, { lines: ["Owner alert. Only you get these."], links: [] }),
  };
}
