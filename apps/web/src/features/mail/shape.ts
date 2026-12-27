// Email lists, shared by every feature that writes to people (Pier Watch, the weekly letter): what
// a signup may say, and how an address is read. Kept per signup: the address, the list, its topic
// (a Watch's tax lot), the email's language, the role the person picked, the Pro interest box and
// the page it came from. Nothing about who sent it: no IP, no visitor id, no open or click tracking.
import { isDisposable } from "./disposable";

export const MAIL_PATH = "/api/v1/mail";
export const CONFIRM_PATH = "/mail/confirm";
export const UNSUBSCRIBE_PATH = "/mail/unsubscribe";

/** "watch": one building's new city records, weekly. "letter": the week's stories. */
export const LISTS = ["watch", "letter"] as const;
export type List = (typeof LISTS)[number];
export const ROLES = ["owner", "tenant", "manager", "other", ""] as const;
export type Role = (typeof ROLES)[number];
export const MAIL_LANGS = ["en", "es", "zh-hans", "zh-hant"] as const;
export type MailLang = (typeof MAIL_LANGS)[number];

export interface Signup {
  email: string;
  list: List;
  /** A Watch's tax lot (BBL); empty for the letter. */
  topic: string;
  lang: MailLang;
  role: Role;
  /** Asked to hear when Pro starts. */
  pro: boolean;
  page: string;
}

/** The endpoint's answer. "bot" is never sent: a bot is told "sent". */
export type MailReply =
  { ok: true; state: "sent" } | { ok: false; reason: "email" | "domain" | "disposable" | "topic" | "limit" | "off" };

const REASONS = ["email", "domain", "disposable", "topic", "limit", "off"] as const;

/** A form sent this fast after it opened was filled by a script. */
const MIN_FILL_MS = 1500;
const MAX_EMAIL = 254;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const isOf = <T extends string>(all: readonly T[], v: unknown): v is T => all.some((a) => a === v);
const oneOf = <T extends string>(all: readonly T[], v: unknown, d: T): T => (isOf(all, v) ? v : d);

/**
 * An address as it is kept and compared: trimmed, the domain lower-cased (the part before @ is the
 * mailbox's own business, but every large provider ignores its case too, so all of it is lowered).
 * Undefined when it can't be an address.
 */
export function normalEmail(v: unknown): string | undefined {
  const s = str(v).trim().toLowerCase();
  if (s.length < 6 || s.length > MAX_EMAIL) return undefined;
  // One @, something before it, a dotted domain after it, no spaces or angle brackets.
  if (!/^[^\s@<>"(),;:\\[\]]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(s))
    return undefined;
  const tld = s.slice(s.lastIndexOf(".") + 1);
  return /^[a-z]{2,}$/.test(tld) ? s : undefined;
}

export const isBbl = (v: string) => /^[1-5]\d{9}$/.test(v);

export type MailChecked =
  { ok: true; signup: Signup } | { ok: false; reason: "bot" | "email" | "disposable" | "topic" };

/** `website` is a field people never see; `ms` is how long the form was open. */
export function checkSignup(body: unknown): MailChecked {
  const field = (k: string): unknown => (typeof body === "object" && body !== null ? Reflect.get(body, k) : undefined);
  const ms = field("ms");
  if (str(field("website")) || (typeof ms === "number" && ms < MIN_FILL_MS)) return { ok: false, reason: "bot" };
  const email = normalEmail(field("email"));
  if (!email) return { ok: false, reason: "email" };
  if (isDisposable(email)) return { ok: false, reason: "disposable" };
  const list = oneOf(LISTS, field("list"), "letter");
  const topic = str(field("topic"));
  if (list === "watch" ? !isBbl(topic) : topic !== "") return { ok: false, reason: "topic" };
  const page = str(field("page"));
  return {
    ok: true,
    signup: {
      email,
      list,
      topic,
      lang: oneOf(MAIL_LANGS, field("lang"), "en"),
      role: oneOf(ROLES, field("role"), ""),
      pro: field("pro") === true,
      // A same-site path only, never a full address.
      page: /^\/(?!\/)/.test(page) ? page.slice(0, 300) : "",
    },
  };
}

/** What the endpoint answered, or "off" when it answered nothing readable. */
export function mailReplyOf(v: unknown): MailReply {
  if (typeof v !== "object" || v === null || !("ok" in v)) return { ok: false, reason: "off" };
  if (v.ok === true) return { ok: true, state: "sent" };
  return { ok: false, reason: oneOf(REASONS, "reason" in v ? v.reason : undefined, "off") };
}

/** An address shown back to its owner without spelling it out: a•••@gmail.com. */
export const maskEmail = (email: string) => {
  const at = email.indexOf("@");
  return at < 1 ? email : `${email[0]}•••${email.slice(at)}`;
};
