// /ops/watch: the owner's check on Pier Watch in production. GET reports, as JSON, every watch's
// state with counts and days only (no address, no building): when the next run is, what the daily
// look has recorded, whether the records still match what was recorded (a changed record format
// would make old records look new), and what Monday's email would hold. POST act=test sends one
// digest for a building the owner names to the owner's own address (ALERT_EMAIL), listing that
// building's records dated after `since`, so the real sender and template can be seen end to end
// without touching any subscriber. Owner only (Cloudflare Access or the owner pass); else 404.
import { env } from "cloudflare:workers";
import { ownerAllowed } from "../analytics/access.server";
import { openViolationsAt } from "../dossier/data.server";
import { nyDay, type Sub } from "../mail/book";
import { listOf } from "../mail/list.server";
import { placeOf } from "../mail/place.server";
import { mailOn, siteOrigin, type MailEnv } from "../mail/send.server";
import { isBbl } from "../mail/shape";
import { digest, MAX_LISTED, upcoming, watchFooter, type NewRecord } from "./digest";
import { hearingsAt } from "./hearings.server";
import { quietFacts, verdict, type LotReport, type WatcherReport, type WatchReport } from "./report";
import { nextRun, recordsAt, type LastSend, type WatchBooks } from "./run.server";

export const WATCH_OPS_PATH = "/ops/watch";

const count = (xs: readonly string[]) => {
  const out: Record<string, number> = {};
  for (const x of xs) out[x] = (out[x] ?? 0) + 1;
  return out;
};

/** Every confirmed watch, in pages. */
function allWatchers(b: WatchBooks): Sub[] {
  const out: Sub[] = [];
  for (let after = ""; ;) {
    const page = b.book.batch("watch", after, 100);
    if (!page.length) return out;
    out.push(...page);
    after = page.at(-1)?.email ?? "";
  }
}

async function lotReport(b: WatchBooks, bbl: string, lot: number, today: string) {
  const records = await recordsAt(bbl);
  const rows = b.seen.rows(bbl);
  const seen = new Set(rows.map((r) => r.key));
  const hearings = upcoming(await hearingsAt(bbl, today), today);
  const dates = [...records.values()].map((r) => r.rec.date).sort();
  const report: LotReport = {
    lot,
    looked: b.seen.looked(bbl),
    placeKnown: (await placeOf(bbl)) !== undefined,
    now: count([...records.values()].map((r) => r.lane)),
    baseline: rows.filter((r) => r.day === "").length,
    seenByDay: count(rows.filter((r) => r.day !== "").map((r) => r.day)),
    vanished: rows.filter((r) => !records.has(r.key)).length,
    unrecorded: [...records.keys()].filter((k) => !seen.has(k)).length,
    newestRecord: dates.at(-1) ?? null,
    hearingsUpcoming: hearings.length,
  };
  return { report, records, hearings };
}

/** The whole report; see the file's note. */
export async function watchReport(
  b: WatchBooks,
  state: { alarm: number | null; lastSend: LastSend | null },
  e: MailEnv,
  now = Date.now(),
): Promise<WatchReport> {
  const { alarm, lastSend } = state;
  const today = nyDay(now);
  const subs = allWatchers(b);
  const bbls = [...new Set(subs.map((s) => s.topic))];
  const lots = await Promise.all(bbls.map((bbl, i) => lotReport(b, bbl, i + 1, today)));
  const watchers = subs.map((s): WatcherReport => {
    const i = bbls.indexOf(s.topic);
    const l = lots[i];
    const since = s.last_sent || nyDay(s.confirmed);
    const keys = b.seen.since(s.topic, since).filter((k) => l?.records.has(k));
    const soon = (l?.hearings ?? []).some((h) => h.date <= nyDay(now + 14 * 86_400_000));
    return {
      lot: i + 1,
      confirmed: nyDay(s.confirmed),
      lastSent: s.last_sent,
      lang: s.lang,
      role: s.role || "unsaid",
      pro: s.pro === 1,
      pending: keys.length,
      listed: Math.min(keys.length, MAX_LISTED),
      wouldSend: keys.length > 0 || soon,
    };
  });
  const st = b.book.stats("watch");
  return {
    at: new Date(now).toISOString(),
    mailOn: mailOn(e),
    siteOrigin: siteOrigin(e) !== "",
    nextAlarm: alarm === null ? null : new Date(alarm).toISOString(),
    expectedAlarm: new Date(nextRun(now)).toISOString(),
    lastSend,
    stats: { total: st.total, pending: st.pending, pro: st.pro },
    lots: lots.map((l) => l.report),
    watchers,
  };
}

/** The owner's test digest: one building's records dated after `since`, to `to`. */
export async function watchTest(
  e: MailEnv & { EMAIL?: MailEnv["EMAIL"] },
  o: { bbl: string; since: string; to: string; now?: number },
) {
  const now = o.now ?? Date.now();
  const today = nyDay(now);
  const origin = siteOrigin(e);
  if (!e.EMAIL || !mailOn(e) || !origin) return { sent: false, why: "mail off or no SITE_ORIGIN" };
  const place = (await placeOf(o.bbl)) ?? o.bbl;
  const records: NewRecord[] = [...(await recordsAt(o.bbl)).values()].filter((r) => r.rec.date > o.since);
  const open = await openViolationsAt(o.bbl).catch(() => null);
  const page = `${origin}/b/${o.bbl}`;
  const mail = digest({
    lang: "en",
    place,
    page,
    today,
    records,
    hearings: await hearingsAt(o.bbl, today),
    open: open ? { C: open.open.C, B: open.open.B, A: open.open.A } : null,
    footer: watchFooter({ lang: "en", place, stop: `${origin}${WATCH_OPS_PATH}`, page, postal: e.MAIL_POSTAL }),
  });
  if (!mail) return { sent: false, why: "nothing to say", records: records.length };
  await e.EMAIL.send({
    from: { email: `watch@${e.MAIL_DOMAIN}`, name: "Pier Watch" },
    to: o.to,
    subject: `[Test] ${mail.subject}`,
    html: mail.html,
    text: mail.text,
  });
  return { sent: true, records: records.length, text: mail.text };
}

const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
const json = (v: unknown, status = 200) =>
  Response.json(v, { status, headers: { "cache-control": "private, no-store", "x-robots-tag": "noindex" } });

export async function watchOpsResponse(req: Request, url: URL, e = env as MailEnv & { ALERT_EMAIL?: string }) {
  if (!(await ownerAllowed(req))) return notFound();
  const list = listOf(e);
  if (!list) return json({ error: "no mail store" }, 503);
  if (req.method === "POST") {
    const f = await req.formData();
    const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
    const bbl = str(f.get("bbl"));
    const since = str(f.get("since"));
    if (f.get("act") !== "test" || !isBbl(bbl) || !/^\d{4}-\d{2}-\d{2}$/.test(since))
      return json({ error: "act=test, bbl, since=YYYY-MM-DD" }, 400);
    if (!e.ALERT_EMAIL?.includes("@")) return json({ error: "no ALERT_EMAIL" }, 503);
    return json(await list.watchTest(bbl, since));
  }
  const report = await list.watchReport();
  if (url.searchParams.has("facts")) return json(quietFacts(report));
  return json(url.searchParams.has("verdict") ? verdict(report) : report);
}
