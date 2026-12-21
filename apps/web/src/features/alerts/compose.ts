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

/** The demand test's counts (MailBook.stats): confirmed subscribers by role, and Pro interest. */
export interface ListStats {
  total: number;
  pro?: number;
  roles?: Record<string, number>;
}
const ROLE_NAME: Record<string, [one: string, many: string]> = {
  owner: ["owner", "owners"],
  manager: ["manager", "managers"],
  tenant: ["tenant", "tenants"],
  other: ["other", "other"],
  unsaid: ["not said", "not said"],
};
const roleName = (r: string, c = 1) => ROLE_NAME[r]?.[c === 1 ? 0 : 1] ?? r;

/** Who signed up: the role they picked and whether they asked to hear about Pro (Watch only). */
export interface SignupWho {
  role?: string;
  pro?: boolean;
}

export function signupAlert(list: List, stats: ListStats, page: string, who: SignupWho = {}): Alert {
  const { total } = stats;
  const lines = [`Someone confirmed the ${LIST_NAME[list]}. ${n(total)} subscriber${total === 1 ? "" : "s"} now.`];
  if (page) lines.push(`Signed up on ${page}`);
  if (list === "watch") {
    const role = roleName(who.role === undefined || who.role === "" ? "unsaid" : who.role);
    lines.push(`This one: ${role}${who.pro === true ? ", wants Pro" : ""}`);
    const roles = Object.entries(stats.roles ?? {})
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([r, c]) => `${n(c)} ${roleName(r, c)}`);
    if (roles.length) lines.push(`All: ${roles.join(" · ")}`);
    lines.push(`Asked to hear about Pro: ${n(stats.pro ?? 0)} of ${n(total)}`);
  }
  return { subject: `New subscriber: ${LIST_NAME[list]} (${n(total)} total)`, lines };
}

/** Someone paid for Watch Pro. */
export function paidAlert(paying: number, lang: string): Alert {
  return {
    subject: `Pier Watch Pro: new subscriber (${n(paying)} paying)`,
    lines: [
      `Someone started Watch Pro at $12 a month. ${n(paying)} paying now.`,
      ...(lang !== "en" ? [`Language: ${lang}`] : []),
    ],
  };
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
