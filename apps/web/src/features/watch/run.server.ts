// Pier Watch's schedule, run by the email lists' Durable Object alarm (MailList.alarm): every
// morning after the data refresh it notes the records at each watched building; on Mondays it
// writes each watcher about what is new since their last email.
import { json, openViolationsAt } from "../dossier/data.server";
import { lotRecordsWith, type LotRecord } from "../dossier/lotRecords";
import { nyDay, type MailBook, type Sub } from "../mail/book";
import { placeOf } from "../mail/place.server";
import { sendMail, siteOrigin, unsubLink, type MailEnv } from "../mail/send.server";
import { digest, PRO_REMIND, WATCH_LANES, watchFooter, type Hearing, type NewRecord, type WatchLane } from "./digest";
import { hearingsAt } from "./hearings.server";
import type { SeenBook } from "./seen";
import { PRO_PATH, proOn, type ProEnv } from "./pro";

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
async function recordsAt(bbl: string): Promise<Map<string, NewRecord>> {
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

/** The footer's Pro link: manage it for a subscriber who pays, get it for one who doesn't (when offered). */
function proLinks(e: MailEnv & ProEnv, origin: string, unsub: string, paid: boolean) {
  if (paid) return e.WATCH_PRO_MANAGE === undefined ? {} : { manage: e.WATCH_PRO_MANAGE };
  return proOn(e) ? { pro: `${origin}${PRO_PATH}?u=${encodeURIComponent(unsub)}` } : {};
}

interface LotData {
  place: string;
  records: Map<string, NewRecord>;
  hearings: Hearing[];
  open: Awaited<ReturnType<typeof openViolationsAt>>;
}
interface SendCtx {
  b: WatchBooks;
  e: MailEnv & ProEnv;
  origin: string;
  today: string;
  paidOnly: boolean;
}

/** One watcher's email, or undefined when there is nothing to say. */
function mailFor(c: SendCtx, s: Sub, l: LotData) {
  const since = s.last_sent || nyDay(s.confirmed);
  const records = c.b.seen.since(s.topic, since).flatMap((k) => {
    const r = l.records.get(k);
    return r ? [r] : [];
  });
  const page = `${c.origin}${PATH_LANG[s.lang]}/b/${s.topic}`;
  const paid = c.paidOnly || c.b.book.isPaid(s.email, "watch");
  return digest({
    lang: s.lang,
    place: l.place,
    page,
    today: c.today,
    records,
    hearings: l.hearings,
    open: l.open ? { C: l.open.open.C, B: l.open.open.B, A: l.open.open.A } : null,
    ...(c.paidOnly ? { remind: PRO_REMIND } : {}),
    explain: paid,
    footer: watchFooter({
      lang: s.lang,
      place: l.place,
      stop: unsubLink(c.origin, s.unsub),
      page,
      postal: c.e.MAIL_POSTAL,
      ...proLinks(c.e, c.origin, s.unsub, paid),
    }),
  });
}

/**
 * One email per watcher with anything to say: everyone on Mondays; with `paidOnly`, the Pro
 * subscribers, who hear every morning.
 */
export async function send(b: WatchBooks, e: MailEnv & ProEnv, now = Date.now(), { paidOnly = false } = {}) {
  const today = nyDay(now);
  const origin = siteOrigin(e);
  if (!origin) return { sent: 0, skipped: "no SITE_ORIGIN" };
  const c: SendCtx = { b, e, origin, today, paidOnly };
  const lots = new Map<string, Promise<LotData>>();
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
  const next = (after: string) => (paidOnly ? b.book.paidBatch("watch", after, 50) : b.book.batch("watch", after, 50));
  let sent = 0;
  for (let batch = next(""); batch.length; batch = next(batch.at(-1)?.email ?? "")) {
    for (const s of batch) {
      if (s.last_sent === today) continue;
      const mail = mailFor(c, s, await lotData(s.topic));
      if (!mail) continue;
      const ok = await sendMail(e, { to: s.email, list: "watch", ...mail, unsub: s.unsub, origin }).catch(() => false);
      if (ok) {
        b.book.markSent(s.email, "watch", today);
        sent++;
      }
    }
  }
  return { sent };
}

export type { WatchLane };
