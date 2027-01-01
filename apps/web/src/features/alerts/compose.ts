// Owner alerts: short emails to the site's owner when a suggestion arrives, someone confirms an email
// subscription, a New York day passes VISITS_ALERT visits, or a day's use costs too much. This file only words them; sending is
// in alerts.server.ts. They carry counts and the suggestion's own text, never a subscriber's address
// or anything about a visitor.
import type { Draft } from "../suggest/shape";
import type { List } from "../mail/shape";
import { emailHtml, esc, INK } from "../mail/render";
import { COST_ALERT, monthAtPace, type DayUse } from "./cost";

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

export function visitsAlert(visits: number, day: string, time: string, origin: string): Alert {
  return {
    subject: `Pier passed ${n(VISITS_ALERT)} visits today (${n(visits)})`,
    lines: [`${n(visits)} visits on ${day} as of ${time} New York time.`, `${origin}${VISITS_PATH}`],
  };
}

/** The pipeline's freshness report (packages/pipeline quality/freshness.ts, pub/freshness.json). */
export interface FreshnessReport {
  checked_at: string;
  behind: { dataset: string; source: string | null; days: number }[];
}
/** Hours without a finished refresh before that itself is worth an email. */
export const REFRESH_LATE_HOURS = 60;

/** Data that fell behind the city's, or a refresh that stopped finishing; undefined when all is well. */
export function dataAlert(r: FreshnessReport, at: number): Alert | undefined {
  const late = (at - Date.parse(r.checked_at)) / 3_600_000;
  if (late > REFRESH_LATE_HOURS)
    return {
      subject: "Pier's daily data refresh has stopped finishing",
      lines: [`The last refresh to finish was ${n(Math.round(late / 24))} days ago.`],
    };
  if (!r.behind.length) return undefined;
  return {
    subject: `Pier's data is behind the city's (${n(r.behind.length)} set${r.behind.length === 1 ? "" : "s"})`,
    lines: r.behind.map((b) =>
      b.source === null
        ? `${b.dataset}: last built ${n(Math.round(b.days))} days ago`
        : `${b.dataset}: the city's table (${b.source}) is ${n(Math.round(b.days))} days newer than ours`,
    ),
  };
}

/** A day whose use would pass COST_ALERT over a month; undefined under it. */
export function costAlert(day: DayUse): Alert | undefined {
  const { total, parts } = monthAtPace(day);
  if (total < COST_ALERT) return undefined;
  const usd = (x: number) => `$${n(Math.round(x))}`;
  const over = parts.filter((p) => p.dollars >= 0.5).map((p) => `${p.name} ${usd(p.dollars)}`);
  return {
    subject: `Pier's hosting is running at ${usd(total)} a month`,
    lines: [
      `At the last 24 hours' pace, Cloudflare would charge about ${usd(total)} for a month. This email comes at ${usd(COST_ALERT)} or more.`,
      `On top of the $5 plan: ${over.join(" · ")}`,
      `${n(Math.round(day.requests))} requests in those 24 hours. A jump with no more visits than usual is most likely crawlers.`,
    ],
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
