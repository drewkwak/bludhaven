// Sending one email through Cloudflare Email Sending (the EMAIL send_email binding), from
// <list>@MAIL_DOMAIN. Mail is off unless the binding, the list store and MAIL_DOMAIN are all set,
// so a deployment without them (staging, previews, development) never sends.
import type { MailList } from "./list.server";
import { listOf } from "./list.server";
import { UNSUBSCRIBE_PATH, type List } from "./shape";

/** The structured send() of the send_email binding (Email Sending Workers API). */
export interface EmailSender {
  send(m: {
    from: { email: string; name: string };
    to: string;
    subject: string;
    html: string;
    text: string;
    headers?: Record<string, string>;
  }): Promise<{ messageId: string }>;
}

export interface MailEnv {
  MAIL?: DurableObjectNamespace<MailList>;
  EMAIL?: EmailSender;
  /** The sending subdomain, onboarded in Email Sending. Unset: mail is off. */
  MAIL_DOMAIN?: string;
  /** A postal address for the footer of mail that needs one. Unset: left out. */
  MAIL_POSTAL?: string;
  SITE_ORIGIN?: string;
  ANALYTICS_SALT?: string;
  /** Watch Pro (watch/pro.ts): Stripe's key, and the customer portal link where Pro is cancelled. */
  STRIPE_SECRET_KEY?: string;
  WATCH_PRO_MANAGE?: string;
}

export const mailOn = (e: MailEnv) => !!(e.EMAIL && e.MAIL && e.MAIL_DOMAIN);
/** Links in emails go to the public site; a request's own origin stands in without SITE_ORIGIN. */
export const siteOrigin = (e: MailEnv, fallback = "") =>
  (e.SITE_ORIGIN !== undefined && e.SITE_ORIGIN !== "" ? e.SITE_ORIGIN : fallback).replace(/\/$/, "");

const FROM_NAME: Record<List, string> = { watch: "Pier Watch", letter: "Pier" };

export interface Outgoing {
  to: string;
  list: List;
  subject: string;
  html: string;
  text: string;
  /** The subscription's unsubscribe token: adds List-Unsubscribe and one-click (RFC 8058). */
  unsub?: string;
  /** Sent even to an address that unsubscribed (a confirmation it just asked for). */
  transactional?: boolean;
  origin?: string;
}

/** The unsubscribe link for a subscription. */
export const unsubLink = (origin: string, unsub: string) =>
  `${origin}${UNSUBSCRIBE_PATH}?u=${encodeURIComponent(unsub)}`;

/** Sends one email; false when mail is off or the address unsubscribed from the list. */
export async function sendMail(e: MailEnv, m: Outgoing): Promise<boolean> {
  const mail = e.EMAIL;
  if (!mail || !mailOn(e)) return false;
  if (!m.transactional && (await listOf(e)?.isGone(m.to, m.list))) return false;
  const origin = siteOrigin(e, m.origin);
  const headers: Record<string, string> = {};
  if (m.unsub && origin) {
    headers["List-Unsubscribe"] = `<${unsubLink(origin, m.unsub)}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  await mail.send({
    from: { email: `${m.list}@${e.MAIL_DOMAIN}`, name: FROM_NAME[m.list] },
    to: m.to,
    subject: m.subject,
    html: m.html,
    text: m.text,
    ...(Object.keys(headers).length ? { headers } : {}),
  });
  return true;
}
