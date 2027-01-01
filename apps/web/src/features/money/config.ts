// What pays for the site (ADR 0030): one sponsor line in the sidebar, a "Chip in" link, and a
// renters-insurance referral on building pages. Every piece is off until its value is set (C9), so
// a fork or a fresh deploy shows none of them. Pure: the server reads it from the Worker's vars and
// the root loader hands the public part to the page.
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { m } from "../../paraglide/messages.js";

/** The public part, hydrated with the page. Nothing here names a visitor. */
export interface Money {
  /** The sidebar's sponsor line: a direct sponsor's own words, or "network" (fetched per view). */
  sponsor?: { kind: "direct"; text: string; url: string } | { kind: "network" };
  /** Where "Chip in" goes (a payment link). */
  chipIn?: string;
  /**
   * How the donate page takes a gift: "checkout" when the Worker holds a Stripe key (the page picks
   * the amount, Stripe's Checkout takes the card), "link" when only the payment link is set.
   */
  donate?: "checkout" | "link";
  /** The renters-insurance referral on building pages: the insurer's name and the referral link. */
  insurance?: { name: string; url: string };
  /** The visitor closed the report's donation card (their own cookie, DONATE_CARD_COOKIE). */
  cardOff?: true;
  /** Email signups (Pier Watch, the weekly letter: features/mail) are on: a sending domain is set. */
  mail?: true;
}

/** Set for 3 days when a visitor closes the report's donation card; the server reads it, so it never flashes. */
export const DONATE_CARD_COOKIE = "donate_card";

export interface MoneyEnv {
  SPONSOR_TEXT?: string;
  SPONSOR_URL?: string;
  ETHICALADS_PUBLISHER?: string;
  ASK_SUPPORT_URL?: string;
  /** A Worker secret. Only whether it is set reaches the page. */
  STRIPE_SECRET_KEY?: string;
  INSURANCE_NAME?: string;
  INSURANCE_URL?: string;
  MAIL_DOMAIN?: string;
}

/** A link visitors open: https only, no spaces or markup. */
export const httpsLink = (v: string | undefined) => {
  const x = (v ?? "").trim();
  return /^https:\/\/[^\s"'<>]+$/.test(x) ? x : undefined;
};

/** Plain words, one line, short: a sponsor or insurer can't put markup or a paragraph on the page. */
export const plainText = (v: string | undefined, max: number) => {
  const x = (v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return x && x.length <= max ? x : undefined;
};

/** A publisher slug as EthicalAds issues them. */
export const publisherOk = (v: string | undefined) => /^[a-z0-9][a-z0-9_-]{1,63}$/i.test((v ?? "").trim());

export function moneyFrom(e: MoneyEnv): Money {
  const out: Money = {};
  const text = plainText(e.SPONSOR_TEXT, 90);
  const url = httpsLink(e.SPONSOR_URL);
  // A direct sponsor (sold by hand, say to a local business) wins over the network.
  if (text && url) out.sponsor = { kind: "direct", text, url };
  else if (publisherOk(e.ETHICALADS_PUBLISHER)) out.sponsor = { kind: "network" };
  const chip = httpsLink(e.ASK_SUPPORT_URL);
  if (chip) out.chipIn = chip;
  if ((e.MAIL_DOMAIN ?? "").trim()) out.mail = true;
  if ((e.STRIPE_SECRET_KEY ?? "").trim()) out.donate = "checkout";
  else if (chip) out.donate = "link";
  const name = plainText(e.INSURANCE_NAME, 40);
  const ins = httpsLink(e.INSURANCE_URL);
  if (name && ins) out.insurance = { name, url: ins };
  return out;
}

/** One ad line as the sidebar shows it, from a direct sponsor or the network. */
export interface SponsorLine {
  text: string;
  url: string;
  /** Who placed it, shown small: "EthicalAds" for the network, empty for a direct sponsor. */
  via: string;
}

/**
 * The network's decision (EthicalAds' /api/v1/decision/) reduced to one plain line, or undefined
 * when it sent no ad or something unexpected. Only the plain-text body is used, never its HTML or
 * images, so nothing from the network runs or loads in the page.
 */
export function lineFromDecision(x: unknown): (SponsorLine & { viewUrl?: string }) | undefined {
  const d = x as {
    body?: unknown;
    copy?: { headline?: unknown; content?: unknown };
    link?: unknown;
    view_url?: unknown;
  } | null;
  if (!d || typeof d !== "object") return undefined;
  const head = typeof d.copy?.headline === "string" ? d.copy.headline : "";
  const content = typeof d.copy?.content === "string" ? d.copy.content : "";
  const text = plainText(head && content ? `${head} ${content}` : typeof d.body === "string" ? d.body : content, 160);
  const url = httpsLink(typeof d.link === "string" ? d.link : undefined);
  if (!text || !url) return undefined;
  const view = httpsLink(typeof d.view_url === "string" ? d.view_url : undefined);
  return { text, url, via: "EthicalAds", ...(view ? { viewUrl: view } : {}) };
}

/** Why renters insurance matters for this building, from the home report's headlines. */
export function insuranceReason(items: { key: string; title: string }[]): string {
  if (items.some((h) => /\bfire\b/i.test(h.title)))
    return m.side_money_ins_fire();
  if (items.some((h) => h.key === "flood" || h.key === "storm"))
    return m.side_money_ins_flood();
  return m.side_money_ins();
}

/** What the Donate link is, for its tooltip and screen readers. */
export const donateTitle = () => m.money_donate_title({ brand: BRAND_NAME });

/** The site's own donate page, which every Donate and Chip in link opens. */
export const DONATE_PATH = "/donate";
