// Sends owner alerts (compose.ts) to ALERT_EMAIL, a Worker secret set by the production deploy only.
// Mail itself is off without MAIL_DOMAIN (features/mail), so staging, previews and development never
// send, whatever they hold. An alert never holds up or breaks the request that caused it.
import * as workers from "cloudflare:workers";
import type { MailEnv } from "../mail/send.server";
import type { Sub } from "../mail/book";
import { INBOX_PATH } from "../suggest/admin";
import type { Draft } from "../suggest/shape";
import { nyMidnight, nyOf } from "../visits/report";
import { visitsConfig, visitsSql, type VisitsEnv } from "../visits/query.server";
import { todayVisits } from "../visits/sql";
import { alertEmail, paidAlert, signupAlert, suggestionAlert, VISITS_ALERT, visitsAlert, type Alert, type ListStats } from "./compose";

/** The bucket calls the once-a-day mark needs (R2Bucket has them). */
interface Marks {
  head(key: string): Promise<unknown>;
  put(key: string, value: string, options?: R2PutOptions): Promise<unknown>;
}
export type AlertEnv = MailEnv & VisitsEnv & { ALERT_EMAIL?: string; PUB?: Marks };

/** Every 15 minutes: the day's visits, checked against VISITS_ALERT. */
export const ALERTS_CRON = "*/15 * * * *";

const envOf = () => workers.env as AlertEnv;
// Mail's own switch (mail/send.server mailOn) without the list store, which alerts don't use. Kept
// apart from that module so this one doesn't load the lists' Durable Object.
export const alertsOn = (e: AlertEnv) => !!(e.EMAIL && e.MAIL_DOMAIN && e.ALERT_EMAIL?.includes("@"));
const siteOrigin = (e: AlertEnv) => (e.SITE_ORIGIN ?? "").replace(/\/$/, "");

/** Sends one alert; false when alerts are off. */
export async function alertOwner(e: AlertEnv, a: Alert): Promise<boolean> {
  if (!alertsOn(e) || !e.ALERT_EMAIL || !e.EMAIL) return false;
  // Straight to the binding: an alert is to the owner, so no list, unsubscribe or opt-out applies.
  await e.EMAIL.send({ from: { email: `alerts@${e.MAIL_DOMAIN}`, name: "Pier" }, to: e.ALERT_EMAIL, ...alertEmail(a) });
  return true;
}

/** Runs after the response when the runtime allows it; a failure goes to the log only. */
function later(work: () => Promise<unknown>) {
  const p = work().catch((err: unknown) => console.error("alert failed", String(err).slice(0, 200)));
  (workers as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil?.(p);
}

/** A suggestion was saved. */
export function alertSuggestion(d: Draft, e = envOf()) {
  if (!alertsOn(e)) return;
  later(() => alertOwner(e, suggestionAlert(d, siteOrigin(e), INBOX_PATH)));
}

/** Someone confirmed a subscription. */
export function alertSignup(
  s: Pick<Sub, "list" | "page"> & Partial<Pick<Sub, "role" | "pro">>,
  stats: () => Promise<ListStats | undefined>,
  e = envOf(),
) {
  if (!alertsOn(e)) return;
  later(async () => {
    const st = (await stats()) ?? { total: 0 };
    return alertOwner(e, signupAlert(s.list, st, s.page, { role: s.role, pro: s.pro === 1 }));
  });
}

/** Someone paid for Watch Pro. */
export function alertPaid(lang: string, stats: () => Promise<{ paying: number } | undefined>, e = envOf()) {
  if (!alertsOn(e)) return;
  later(async () => alertOwner(e, paidAlert((await stats())?.paying ?? 1, lang)));
}

const visitsFile = (day: string) => `ops/alerts/visits-${day}.json`;
const timeOf = (at: number) =>
  new Date(at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

/** The cron: once the New York day passes VISITS_ALERT visits, one alert for that day. */
export async function visitsCheck(e: AlertEnv, at: number): Promise<string> {
  if (!alertsOn(e) || !e.PUB) return "off";
  const day = nyOf(at).day;
  if ((await e.PUB.head(visitsFile(day))) != null) return "sent today";
  const c = visitsConfig(e);
  if (typeof c === "string") return `no ${c}`;
  const rows = await visitsSql(c, todayVisits(c.ds, nyMidnight(day)));
  const visits = Math.round(Number(rows[0]?.n) || 0);
  if (visits < VISITS_ALERT) return `${visits}`;
  if (!(await alertOwner(e, visitsAlert(visits, day, timeOf(at), siteOrigin(e))))) return "not sent";
  await e.PUB.put(visitsFile(day), JSON.stringify({ visits, at }), {
    httpMetadata: { contentType: "application/json" },
  });
  return `alerted ${visits}`;
}

/** The Cron Trigger's share: undefined for a schedule that isn't ours. */
export async function alertsCron(cron: string, at: number, e = envOf()): Promise<string | undefined> {
  return cron === ALERTS_CRON ? visitsCheck(e, at) : undefined;
}
