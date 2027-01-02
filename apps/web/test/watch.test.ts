import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import type { Sql } from "../src/features/mail/book";
import { digest, MAX_LISTED, upcoming, watchFooter, type DigestInput } from "../src/features/watch/digest";
import { ecbLot, hearingsOf, hearingsUrl } from "../src/features/watch/hearings.server";
import { lastMonday, quietFacts, verdict } from "../src/features/watch/report";
import { SeenBook } from "../src/features/watch/seen";

// run.server reads published files through the Worker; only its pure parts are tested here.
const sqlite = (): Sql => {
  const db = new Database(":memory:");
  return {
    exec: <T extends Record<string, SqlStorageValue>>(q: string, ...p: SqlStorageValue[]) => {
      const rows = db.query<T, SqlStorageValue[]>(q).all(...p);
      return { toArray: () => rows };
    },
  };
};

describe("SeenBook", () => {
  test("the first look is the baseline; later records count from the day they appear", () => {
    const s = new SeenBook(sqlite());
    expect(s.see("1009720001", ["hpdviol|1|2026-11-02", "hpdviol|2|2026-11-20"], "2026-12-07")).toBe(0);
    expect(s.since("1009720001", "")).toEqual([]);
    expect(s.see("1009720001", ["hpdviol|1|2026-11-02", "ecb|35612345X|2026-12-04"], "2026-12-09")).toBe(1);
    expect(s.since("1009720001", "2026-12-07")).toEqual(["ecb|35612345X|2026-12-04"]);
    expect(s.since("1009720001", "2026-12-09")).toEqual([]);
  });
  test("a lot with no records at the first look still has a baseline", () => {
    const s = new SeenBook(sqlite());
    s.see("1009720005", [], "2026-12-07");
    expect(s.see("1009720005", ["hpdcomp|9|2026-12-08"], "2026-12-08")).toBe(1);
    expect(s.since("1009720005", "2026-12-07")).toEqual(["hpdcomp|9|2026-12-08"]);
  });
  // Model check (TLA-ts): Monday's email went out, a record appeared, and a new watcher's
  // confirmation looked at the lot, stamping the record with Monday. since(Monday) never returned it.
  test("a new watcher's look leaves a watched lot's new records to the next daily look", () => {
    const s = new SeenBook(sqlite());
    s.see("1009720001", ["hpdviol|1|2026-11-02"], "2026-12-07");
    // Monday 2026-12-14: the alarm looks (nothing new) and emails; last_sent is Monday.
    s.see("1009720001", ["hpdviol|1|2026-11-02"], "2026-12-14");
    // Later Monday: a violation is published and a second watcher confirms.
    s.baseline("1009720001", ["hpdviol|1|2026-11-02", "hpdviol|7|2026-12-14"]);
    // Tuesday's look records it with Tuesday, so next Monday's email (since Monday) includes it.
    expect(s.see("1009720001", ["hpdviol|1|2026-11-02", "hpdviol|7|2026-12-14"], "2026-12-15")).toBe(1);
    expect(s.since("1009720001", "2026-12-14")).toEqual(["hpdviol|7|2026-12-14"]);
  });
  test("a new watcher's look sets the baseline of a lot nobody watched", () => {
    const s = new SeenBook(sqlite());
    s.baseline("1009720005", ["hpdcomp|9|2026-12-08"]);
    expect(s.see("1009720005", ["hpdcomp|9|2026-12-08"], "2026-12-09")).toBe(0);
    expect(s.since("1009720005", "")).toEqual([]);
  });
  test("rows list each recorded key with its day, the marker left out", () => {
    const s = new SeenBook(sqlite());
    s.see("1009720001", ["a"], "2026-12-07");
    s.see("1009720001", ["a", "b"], "2026-12-08");
    expect(s.rows("1009720001").sort((x, y) => x.key.localeCompare(y.key))).toEqual([
      { key: "a", day: "" },
      { key: "b", day: "2026-12-08" },
    ]);
  });
  test("lots nobody watches are forgotten", () => {
    const s = new SeenBook(sqlite());
    s.see("1009720001", ["a"], "d");
    s.see("1009720005", ["b"], "d");
    s.keepOnly(["1009720005"]);
    expect(s.see("1009720001", ["c"], "e")).toBe(0);
  });
});

describe("hearings", () => {
  test("the lot columns are padded the way the dataset writes them", () => {
    expect(ecbLot("2026640029")).toEqual({ boro: "2", block: "02664", lot: "0029" });
    const u = new URL(hearingsUrl("2026640029", "2026-12-14")).searchParams.get("$where") ?? "";
    expect(u).toContain("block='02664' AND lot='0029' AND hearing_date >= '20261214'");
    // Respondent columns are never asked for.
    expect(hearingsUrl("2026640029", "2026-12-14")).not.toMatch(/respondent/);
  });
  test("rows become hearings; malformed ones drop", () => {
    expect(
      hearingsOf([
        { ecb_violation_number: "35612345X", hearing_date: "20270106", violation_description: "FAILURE  TO MAINTAIN" },
        { ecb_violation_number: "", hearing_date: "20270106" },
        { ecb_violation_number: "1", hearing_date: "soon" },
        "x",
      ]),
    ).toEqual([{ id: "35612345X", date: "2027-01-06", detail: "FAILURE TO MAINTAIN" }]);
    expect(hearingsOf({ error: true })).toEqual([]);
  });
  test("only the next 60 days, soonest first", () => {
    const hs = [
      { id: "b", date: "2027-01-06", detail: null },
      { id: "a", date: "2026-12-20", detail: null },
      { id: "old", date: "2026-12-01", detail: null },
      { id: "far", date: "2027-06-01", detail: null },
    ];
    expect(upcoming(hs, "2026-12-14").map((h) => h.id)).toEqual(["a", "b"]);
  });
});

const rec = (over: Partial<DigestInput["records"][number]["rec"]> = {}) => ({
  date: "2026-12-09",
  id: "17001",
  type: "C",
  detail: "D26-41.01 ADM CODE PROVIDE HOT WATER AT ALL HOT WATER FIXTURES IN THE ENTIRE BUILDING",
  status: "Open",
  apt: null,
  amount: null,
  ...over,
});
const base = (over: Partial<DigestInput> = {}): DigestInput => ({
  lang: "en",
  place: "1 Stuyvesant Oval",
  page: "https://example.test/b/1009720001",
  today: "2026-12-14",
  records: [],
  hearings: [],
  open: { C: 1, B: 3 },
  footer: watchFooter({
    lang: "en",
    place: "1 Stuyvesant Oval",
    stop: "https://example.test/mail/unsubscribe?u=t",
    page: "https://example.test/b/1009720001",
  }),
  ...over,
});

describe("digest", () => {
  test("nothing new and no hearing near: no email", () => {
    expect(digest(base())).toBeUndefined();
    expect(digest(base({ hearings: [{ id: "x", date: "2027-02-01", detail: null }] }))).toBeUndefined();
  });
  test("a hearing within two weeks sends even a quiet week", () => {
    const d = digest(base({ hearings: [{ id: "35612345X", date: "2026-12-22", detail: null }] }));
    expect(d?.subject).toBe("1 Stuyvesant Oval: hearing Tue, Dec 22");
    expect(d?.text).toContain("No new city records since the last email.");
  });
  test("new records are quoted exactly, with class words and status", () => {
    const d = digest(
      base({
        records: [
          { lane: "hpdviol", rec: rec() },
          {
            lane: "hpdcomp",
            rec: rec({ id: "9", type: "HEAT/HOT WATER", detail: "ENTIRE BUILDING", date: "2026-12-08" }),
          },
        ],
      }),
    );
    expect(d?.subject).toBe("1 Stuyvesant Oval: 2 new city records");
    expect(d?.text).toContain("Class C, immediately hazardous");
    expect(d?.text).toContain(
      "“D26-41.01 ADM CODE PROVIDE HOT WATER AT ALL HOT WATER FIXTURES IN THE ENTIRE BUILDING”",
    );
    expect(d?.text).toContain("HEAT/HOT WATER · ENTIRE BUILDING");
    expect(d?.text).toContain("4 HPD violations (1 Class C, 3 Class B)");
    expect(d?.text).toContain("Stop watching: https://example.test/mail/unsubscribe?u=t");
  });
  test("Chinese reads as Chinese around the city's English", () => {
    const d = digest(
      base({
        lang: "zh-hans",
        footer: watchFooter({ lang: "zh-hans", place: "1 Stuyvesant Oval", stop: "u", page: "p" }),
        records: [{ lane: "hpdviol", rec: rec() }],
      }),
    );
    expect(d?.subject).toBe("1 Stuyvesant Oval：1条市政府新记录");
    expect(d?.text).toContain("C类（紧急危险）");
    expect(d?.text).toContain("HPD违规4条（C类1条，B类3条）");
    expect(d?.html).toContain('lang="zh-hans"');
  });
  test("what a record says can't break the email", () => {
    const d = digest(
      base({ records: [{ lane: "dobviol", rec: rec({ detail: "<img src=x onerror=alert(1)>", type: "LL6291" }) }] }),
    );
    expect(d?.html).not.toContain("<img");
    expect(d?.html).toContain("&lt;img");
  });
});

describe("a backlog of records", () => {
  test("lists the newest few and counts the rest, so the email stays short", () => {
    const records = Array.from({ length: MAX_LISTED + 7 }, (_, i) => ({
      lane: "hpdcomp" as const,
      rec: { date: `2026-12-${String(1 + (i % 20)).padStart(2, "0")}`, id: String(i), type: "HEAT", detail: null, status: null, apt: null, amount: null },
    }));
    const m = digest({ ...base(), records });
    expect(m?.subject).toContain(`${MAX_LISTED + 7} new city records`);
    expect(m?.text).toContain("And 7 more on the building’s page.");
    expect(m?.text.split("HPD complaint").length).toBe(MAX_LISTED + 1);
  });
});

describe("the public check", () => {
  test("says yes or no only, and flags records that no longer match what was recorded", () => {
    const now = Date.parse("2026-12-22T15:00:00Z");
    const lot = { lot: 1, looked: true, placeKnown: true, now: { hpdviol: 40 }, baseline: 40, seenByDay: { "2026-12-21": 3 }, vanished: 1, unrecorded: 0, newestRecord: "2026-12-19", hearingsUpcoming: 0 };
    const watcher = { lot: 1, confirmed: "2026-12-20", lastSent: "", lang: "en", role: "owner", pro: false, pending: 3, listed: 3, wouldSend: true };
    const report = {
      at: new Date(now).toISOString(),
      mailOn: true,
      siteOrigin: true,
      nextAlarm: "2026-12-23T14:30:00.000Z",
      expectedAlarm: "2026-12-23T14:30:00.000Z",
      lastSend: null,
      stats: { total: 1, pending: 0, pro: 0 },
      lots: [lot],
      watchers: [watcher],
    };
    const v = verdict(report, now);
    expect(Object.values(v).every((x) => typeof x === "boolean")).toBe(true);
    expect(Object.values(v).every(Boolean)).toBe(true);
    expect(verdict({ ...report, lots: [{ ...lot, vanished: 30 }] }, now).recordsMatch).toBe(false);
    expect(verdict({ ...report, nextAlarm: null }, now).alarmScheduled).toBe(false);
    expect(lastMonday("2026-12-22T15:00:00Z")).toBe("2026-12-21");
    expect(lastMonday("2026-12-21T15:00:00Z")).toBe("2026-12-21");
    expect(lastMonday("2026-12-21T03:00:00Z")).toBe("2026-12-14");
    const q = quietFacts(report);
    expect(q.anyEmailOwedLastMonday).toBe(true);
    expect(quietFacts({ ...report, watchers: [{ ...watcher, confirmed: "2026-12-21" }] }).anyEmailOwedLastMonday).toBe(false);
    expect(q.anyEmailSent).toBe(false);
    expect(q.anyRecordSeenSinceBaseline).toBe(true);
    expect(q.anyRecordDatedAfterSignup).toBe(false);
    expect(q.anyEmailPendingForMonday).toBe(true);
    expect(Object.values(quietFacts({ ...report, lots: [{ ...lot, seenByDay: {} }], watchers: [{ ...watcher, wouldSend: false }] })).some(Boolean)).toBe(false);
  });
});
