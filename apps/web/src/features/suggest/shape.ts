// Suggestions from visitors, shared by the form (routes/suggest), the endpoint (suggest.server)
// and the private inbox (admin.server). Kept: what was typed, an optional reply address, the page
// it came from and the site's language. Nothing about who sent it.

export const SUGGEST_PATH = "/api/v1/suggest";
export const KINDS = ["idea", "problem", "correction"] as const;
export const STATUSES = ["new", "planned", "done", "declined", "spam"] as const;
export type Kind = (typeof KINDS)[number];
export type Status = (typeof STATUSES)[number];

export interface Draft {
  kind: Kind;
  text: string;
  contact: string;
  page: string;
  lang: string;
}
export interface Suggestion extends Draft {
  id: string;
  at: number;
  status: Status;
  note: string;
}

/** The endpoint's answer. "bot" is never sent: a bot is told "ok". */
export type Reply = { ok: true } | { ok: false; reason: "short" | "long" | "limit" | "off" };

const MAX_TEXT = 2000;
const MAX_CONTACT = 200;
/** A form sent this fast after it opened was filled by a script. */
const MIN_FILL_MS = 1500;

const str = (v: unknown) => (typeof v === "string" ? v : "");
// Control and direction-override characters out, so stored text reads as it was typed.
const clean = (v: unknown) =>
  str(v)
    .replace(/(?!\n)[\p{Cc}\p{Bidi_Control}]/gu, "")
    .trim();
const isOf = <T extends string>(all: readonly T[], v: unknown): v is T => all.some((a) => a === v);
const oneOf = <T extends string>(all: readonly T[], v: unknown, d: T): T => (isOf(all, v) ? v : d);

export type Checked = { ok: true; draft: Draft } | { ok: false; reason: "bot" | "short" | "long" };

/** `website` is a field people never see; `ms` is how long the form was open. */
export function check(body: unknown): Checked {
  const field = (k: string): unknown => (typeof body === "object" && body !== null ? Reflect.get(body, k) : undefined);
  const ms = field("ms");
  if (str(field("website")) || (typeof ms === "number" && ms < MIN_FILL_MS)) return { ok: false, reason: "bot" };
  const text = clean(field("text"));
  const contact = clean(field("contact"));
  if (text.length < 3) return { ok: false, reason: "short" };
  if (text.length > MAX_TEXT || contact.length > MAX_CONTACT) return { ok: false, reason: "long" };
  const page = str(field("page"));
  return {
    ok: true,
    draft: {
      kind: oneOf(KINDS, field("kind"), "idea"),
      text,
      contact,
      // A same-site path only, never a full address.
      page: /^\/(?!\/)/.test(page) ? page.slice(0, 300) : "",
      lang: oneOf(["en", "es", "zh-hans", "zh-hant"], field("lang"), "en"),
    },
  };
}

export const isStatus = (v: unknown): v is Status => isOf(STATUSES, v);
export const isKind = (v: unknown): v is Kind => isOf(KINDS, v);
/** What the endpoint answered, or "off" when it answered nothing readable. */
export const replyOf = (v: unknown): Reply => {
  if (typeof v !== "object" || v === null || !("ok" in v)) return { ok: false, reason: "off" };
  if (v.ok === true) return { ok: true };
  const reason = "reason" in v ? v.reason : undefined;
  return { ok: false, reason: reason === "short" || reason === "long" || reason === "limit" ? reason : "off" };
};
