// The shape of the owner's Watch report (ops.server.ts) and its yes/no checks for public logs.
import { MAX_LISTED } from "./digest";

export interface LotReport {
  /** Position in this report, standing in for the building. */
  lot: number;
  /** The baseline look happened (a lot with no records still has its marker). */
  looked: boolean;
  placeKnown: boolean;
  /** Records the lanes hold at the lot now, by lane. */
  now: Record<string, number>;
  /** Keys recorded at the first look (not news to anyone). */
  baseline: number;
  /** Keys first seen after the baseline, by New York day. */
  seenByDay: Record<string, number>;
  /** Recorded keys the data no longer has: a few is normal (records corrected); most means the key format moved. */
  vanished: number;
  /** Keys in the data that no look has recorded yet (the next morning's look will). */
  unrecorded: number;
  newestRecord: string | null;
  hearingsUpcoming: number;
}

export interface WatcherReport {
  lot: number;
  confirmed: string;
  lastSent: string;
  lang: string;
  role: string;
  pro: boolean;
  /** What Monday's email would list for this watcher, as things stand. */
  pending: number;
  listed: number;
  wouldSend: boolean;
}

export interface WatchReport {
  at: string;
  mailOn: boolean;
  siteOrigin: boolean;
  nextAlarm: string | null;
  expectedAlarm: string;
  /** The last Monday send (kept from Jan 2027 on; null before the first one after that). */
  lastSend: { day: string; sent: number; failed: number; skipped?: string } | null;
  stats: { total: number; pending: number; pro: number };
  lots: LotReport[];
  watchers: WatcherReport[];
}

/**
 * Yes/no checks only, for a public CI log: nothing about who watches, what, or when.
 * recordsMatch allows a few vanished keys per lot (the city corrects and removes records).
 */
export function verdict(r: WatchReport, now = Date.now()) {
  const next = r.nextAlarm ? Date.parse(r.nextAlarm) : NaN;
  return {
    mailOn: r.mailOn,
    siteOrigin: r.siteOrigin,
    hasWatchers: r.stats.total > 0,
    alarmScheduled: next > now && next - now <= 26 * 3_600_000,
    everyLotLooked: r.lots.every((l) => l.looked),
    placesKnown: r.lots.every((l) => l.placeKnown),
    recordsMatch: r.lots.every((l) => {
      const recorded = l.baseline + Object.values(l.seenByDay).reduce((a, b) => a + b, 0);
      return l.vanished <= Math.max(3, recorded / 10);
    }),
    emailsFitCap: r.watchers.every((w) => w.listed <= MAX_LISTED),
  };
}

/**
 * Why a Monday sent nothing, as yes/no facts for a public CI log (nothing about who or where).
 * None is a failure: a quiet building has every one false.
 */
export function quietFacts(r: WatchReport) {
  const after = (w: WatcherReport) => r.lots.find((l) => l.lot === w.lot);
  const monday = lastMonday(r.at);
  // A record first seen after a watcher's last email (or signup day) and by the last Monday should
  // have gone out that Monday.
  const owed = (w: WatcherReport) =>
    (w.lastSent || "") < monday &&
    Object.keys(after(w)?.seenByDay ?? {}).some((d) => d > (w.lastSent || w.confirmed) && d <= monday);
  return {
    lastMondaySendRecorded: r.lastSend?.day === monday,
    anySendFailed: (r.lastSend?.failed ?? 0) > 0,
    anyEmailOwedLastMonday: r.watchers.some(owed),
    anyEmailSent: r.watchers.some((w) => w.lastSent !== ""),
    anyRecordSeenSinceBaseline: r.lots.some((l) => Object.keys(l.seenByDay).length > 0),
    anyRecordDatedAfterSignup: r.watchers.some((w) => (after(w)?.newestRecord ?? "") > w.confirmed),
    anyRecordNotYetSeen: r.lots.some((l) => l.unrecorded > 0),
    anyHearingUpcoming: r.lots.some((l) => l.hearingsUpcoming > 0),
    anyEmailPendingForMonday: r.watchers.some((w) => w.wouldSend),
  };
}

/** The New York day of the latest Monday on or before a moment. */
export function lastMonday(at: string): string {
  const day = new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
