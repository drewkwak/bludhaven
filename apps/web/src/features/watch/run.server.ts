// Pier Watch's schedule, run by the email lists' Durable Object alarm (MailList.alarm): every
// morning after the data refresh it notes the records at each watched building; on Mondays it
// writes each watcher about what is new since their last email.
import { json, openViolationsAt } from "../dossier/data.server";
import { lotRecordsWith, type LotRecord } from "../dossier/lotRecords";
import { nyDay, type MailBook, type Sub } from "../mail/book";
import { placeOf } from "../mail/place.server";
import { sendMail, siteOrigin, unsubLink, type MailEnv } from "../mail/send.server";
import { digest, WATCH_LANES, watchFooter, type Hearing, type NewRecord, type WatchLane } from "./digest";
import { hearingsAt } from "./hearings.server";
import type { SeenBook } from "./seen";

/** 14:30 UTC: 9:30 AM in New York in winter (10:30 in summer), after the 6:17 AM refresh and its retries. */
export const RUN_UTC_MINUTES = 14 * 60 + 30;

/** The next run after a moment. */
export function nextRun(now: number): number {
  const d = new Date(now);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, RUN_UTC_MINUTES);
  return t > now ? t : t + 86_400_000;
}

export const isMondayNy = (at: number) =>
  new Date(at).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" }) === "Mon";

/** A record's key: lane, the city's id, and the date (some lanes have no id). */
export const recordKey = (lane: string, r: LotRecord) => `${lane}|${r.id ?? ""}|${r.date}`;

async function read<T>(path: string): Promise<T> {
  const v = await json<T>(path);
  if (v === undefined) throw new Error(`${path} is not published`);
  return v;
}

/** A lot's Watch records by key. */
export async function recordsAt(bbl: string): Promise<Map<string, NewRecord>> {
  const all = await lotRecordsWith(read, bbl).catch(() => undefined);
  const out = new Map<string, NewRecord>();
  for (const lane of WATCH_LANES)
    for (const rec of all?.[lane] ?? []) out.set(recordKey(lane, rec), { lane, rec: { ...rec, apt: null } });
  return out;
}

export interface WatchBooks {
  book: MailBook;
  seen: SeenBook;
}

/**
 * The daily look: what is at each watched lot now. With `only` (a new watcher's lots), it sets the
 * baseline of a lot nobody watched yet and leaves lots already watched to the next daily look
 * (SeenBook.baseline says why).
 */
export async function look(b: WatchBooks, now = Date.now(), only?: readonly string[]) {
  const day = nyDay(now);
  const lots = only ?? b.book.topics("watch");
  if (!only) b.seen.keepOnly(lots);
  let fresh = 0;
  for (const bbl of lots) {
    const keys = [...(await recordsAt(bbl)).keys()];
    if (only) b.seen.baseline(bbl, keys);
    else fresh += b.seen.see(bbl, keys, day);
  }
  return { lots: lots.length, fresh };
}

const PATH_LANG: Record<Sub["lang"], string> = { en: "", es: "/es", "zh-hans": "/zh-hans", "zh-hant": "/zh-hant" };

/** Monday: one email per watcher with anything to say. */
export async function send(b: WatchBooks, e: MailEnv, now = Date.now()) {
  const today = nyDay(now);
  const origin = siteOrigin(e);
  if (!origin) return { sent: 0, skipped: "no SITE_ORIGIN" };
  const lots = new Map<
    string,
    Promise<{
      place: string;
      records: Map<string, NewRecord>;
      hearings: Hearing[];
      open: Awaited<ReturnType<typeof openViolationsAt>>;
    }>
  >();
  const lotData = (bbl: string) => {
    let p = lots.get(bbl);
    if (!p) {
      p = (async () => ({
        place: (await placeOf(bbl)) ?? bbl,
        records: await recordsAt(bbl),
        hearings: await hearingsAt(bbl, today),
        open: await openViolationsAt(bbl).catch(() => null),
      }))();
      lots.set(bbl, p);
    }
    return p;
  };
  let sent = 0;
  let failed = 0;
  let after = "";
  for (;;) {
    const batch = b.book.batch("watch", after, 50);
    if (!batch.length) break;
    after = batch.at(-1)?.email ?? "";
    for (const s of batch) {
      if (s.last_sent === today) continue;
      const since = s.last_sent || nyDay(s.confirmed);
      const keys = b.seen.since(s.topic, since);
      const l = await lotData(s.topic);
      const records = keys.flatMap((k) => {
        const r = l.records.get(k);
        return r ? [r] : [];
      });
      const page = `${origin}${PATH_LANG[s.lang]}/b/${s.topic}`;
      const stop = unsubLink(origin, s.unsub);
      const mail = digest({
        lang: s.lang,
        place: l.place,
        page,
        today,
        records,
        hearings: l.hearings,
        open: l.open ? { C: l.open.open.C, B: l.open.open.B, A: l.open.open.A } : null,
        footer: watchFooter({ lang: s.lang, place: l.place, stop, page, postal: e.MAIL_POSTAL }),
      });
      if (!mail) continue;
      const ok = await sendMail(e, { to: s.email, list: "watch", ...mail, unsub: s.unsub, origin }).catch(() => false);
      if (ok) {
        b.book.markSent(s.email, "watch", today);
        sent++;
      } else failed++;
    }
  }
  return { sent, failed };
}

/** Durable Object storage key for LastSend. */
export const LAST_SEND = "watch:last-send";

/** What the last Monday send did, kept so the owner's check can tell a quiet week from a failed one. */
export interface LastSend {
  day: string;
  sent: number;
  failed: number;
  skipped?: string;
}

export type { WatchLane };
