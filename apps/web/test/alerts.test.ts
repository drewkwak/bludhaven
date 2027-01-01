// Owner alerts (features/alerts): their words, and when they send. The workers module and fetch are
// stand-ins here, so nothing leaves the machine.
import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { AlertEnv } from "../src/features/alerts/alerts.server";

const pending: Promise<unknown>[] = [];
void mock.module("cloudflare:workers", () => ({
  env: {},
  waitUntil: (p: Promise<unknown>) => void pending.push(p),
  DurableObject: class {},
}));

const { COST_ALERT, monthAtPace } = await import("../src/features/alerts/cost");
const { alertEmail, dataAlert, signupAlert, suggestionAlert, visitsAlert, VISITS_ALERT } =
  await import("../src/features/alerts/compose");
const { alertSignup, alertSuggestion, alertsCron, alertsOn, ALERTS_CRON, costCheck, dataCheck, visitsCheck } =
  await import("../src/features/alerts/alerts.server");

type Sent = { to: string; subject: string; text: string; html: string; from: { email: string } };
const sent: Sent[] = [];
const sender = { send: async (m: Sent) => (sent.push(m), { messageId: "x" }) };
const files = new Map<string, string>();
const bucket = {
  head: async (k: string) => (files.has(k) ? {} : null),
  put: async (k: string, v: string) => void files.set(k, v),
  get: async (k: string) => {
    const f = files.get(k);
    return f === undefined ? null : new Response(f);
  },
};
const on = (extra: Partial<AlertEnv> = {}): AlertEnv => ({
  EMAIL: sender,
  MAIL_DOMAIN: "mail.example.org",
  SITE_ORIGIN: "https://example.org",
  ALERT_EMAIL: "owner@example.com",
  PUB: bucket,
  ...extra,
});
const answer = (n: number) =>
  spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(async () => Response.json({ data: [{ n }] }), { preconnect: () => {} }),
  );
afterEach(() => {
  sent.length = 0;
  pending.length = 0;
  files.clear();
  mock.restore();
});

describe("words", () => {
  const draft = {
    kind: "idea" as const,
    text: "Show  tree pits\non the map",
    contact: "a@b.c",
    page: "/s/x",
    lang: "es",
  };
  test("a suggestion carries its text and the inbox link, not the reply address", () => {
    const a = suggestionAlert(draft, "https://example.org", "/ops/inbox");
    expect(a.subject).toBe("Suggestion (idea): Show tree pits on the map");
    const m = alertEmail(a);
    expect(m.text).toContain("Show  tree pits\non the map");
    expect(m.text).toContain("Page: /s/x · Language: es · Reply address: yes");
    expect(m.text).toContain("https://example.org/ops/inbox");
    expect(m.text + m.html).not.toContain("a@b.c");
  });
  test("a long suggestion is cut in the subject", () => {
    const a = suggestionAlert({ ...draft, text: "x".repeat(200) }, "", "/ops/inbox");
    expect(a.subject.length).toBeLessThan(90);
  });
  test("text is escaped in the HTML", () => {
    expect(alertEmail(suggestionAlert({ ...draft, text: "<b>hi</b>" }, "", "/i")).html).toContain("&lt;b&gt;");
  });
  test("a signup names the list and the count", () => {
    expect(signupAlert("letter", { total: 1 }, "/stories").subject).toBe("New subscriber: weekly story email (1 total)");
    expect(signupAlert("letter", { total: 1200 }, "").lines).toEqual([
      "Someone confirmed the weekly story email. 1,200 subscribers now.",
    ]);
  });

  test("a Watch signup carries the demand test: role, Pro interest, and the totals", () => {
    const stats = { total: 5, pro: 2, roles: { owner: 3, tenant: 1, unsaid: 1, manager: 0 } };
    expect(signupAlert("watch", stats, "", { role: "owner", pro: true }).lines).toEqual([
      "Someone confirmed the Pier Watch. 5 subscribers now.",
      "This one: owner, wants Pro",
      "All: 3 owners · 1 tenant · 1 not said",
      "Asked to hear about Pro: 2 of 5",
    ]);
    expect(signupAlert("watch", { total: 1 }, "").lines.slice(1)).toEqual([
      "This one: not said",
      "Asked to hear about Pro: 0 of 1",
    ]);
  });
  test("visits", () => {
    const a = visitsAlert(1042, "2026-12-13", "3:15 PM", "https://example.org");
    expect(a.subject).toBe("Pier passed 1,000 visits today (1,042)");
    expect(a.lines).toContain("https://example.org/ops/visits");
  });
});

describe("sending", () => {
  test("off without mail or without the address", () => {
    expect(alertsOn(on({ MAIL_DOMAIN: "" }))).toBe(false);
    expect(alertsOn(on({ ALERT_EMAIL: undefined }))).toBe(false);
    expect(alertsOn(on())).toBe(true);
  });
  test("a suggestion goes to the owner after the response", async () => {
    alertSuggestion({ kind: "problem", text: "Map is blank", contact: "", page: "/", lang: "en" }, on());
    await Promise.all(pending);
    expect(sent.map((m) => [m.to, m.subject, m.from.email])).toEqual([
      ["owner@example.com", "Suggestion (problem): Map is blank", "alerts@mail.example.org"],
    ]);
  });
  test("nothing goes where mail is off", async () => {
    alertSuggestion({ kind: "idea", text: "x", contact: "", page: "", lang: "en" }, on({ MAIL_DOMAIN: "" }));
    alertSignup({ list: "letter", page: "" }, async () => ({ total: 1 }), on({ ALERT_EMAIL: "" }));
    await Promise.all(pending);
    expect(sent).toEqual([]);
  });
  test("a confirmed signup sends the count", async () => {
    alertSignup({ list: "letter", page: "/stories" }, async () => ({ total: 7 }), on());
    await Promise.all(pending);
    expect(sent[0]?.subject).toBe("New subscriber: weekly story email (7 total)");
  });
});

describe("visits cron", () => {
  const at = Date.parse("2026-12-13T20:15:00Z");
  const reads = { ANALYTICS_READ_TOKEN: "t", ANALYTICS_ACCOUNT: "a", EVENTS_DATASET: "events" };
  test("under the line, no alert", async () => {
    answer(VISITS_ALERT - 1);
    expect(await visitsCheck(on(reads), at)).toBe("999");
    expect(sent).toEqual([]);
  });
  test("over the line, one alert per New York day", async () => {
    answer(1042);
    expect(await visitsCheck(on(reads), at)).toBe("alerted 1042");
    expect(await visitsCheck(on(reads), at + 900_000)).toBe("sent today");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain("1,042 visits on 2026-12-13 as of 3:15 PM New York time.");
    expect([...files.keys()]).toEqual(["ops/alerts/visits-2026-12-13.json"]);
  });
  test("off, or not readable", async () => {
    expect(await visitsCheck(on({ MAIL_DOMAIN: "" }), at)).toBe("off");
    expect(await visitsCheck(on(), at)).toBe("no token");
  });
  test("only its own schedule", async () => {
    expect(await alertsCron("0 22 * * 5", at, on())).toBeUndefined();
    answer(5);
    expect(await alertsCron(ALERTS_CRON, at, on(reads))).toBe("visits 5, data no report, cost hourly");
  });
});

describe("data cron", () => {
  const at = Date.parse("2026-12-13T20:15:00Z"); // 3:15 PM in New York
  const report = (behind: unknown[], checked_at = "2026-12-13T15:00:00Z") =>
    void files.set("pub/freshness.json", JSON.stringify({ v: 1, checked_at, behind }));
  const old = { dataset: "hpdopen", source: "wvxf-dwi5", days: 20.4, allowed: 3 };
  test("current data, no report yet, or before the refresh is over: nothing goes", async () => {
    expect(await dataCheck(on(), at)).toBe("no report");
    report([]);
    expect(await dataCheck(on(), at)).toBe("current");
    report([old]);
    expect(await dataCheck(on(), Date.parse("2026-12-13T15:00:00Z"))).toBe("early");
    expect(sent).toEqual([]);
  });
  test("a set behind the city's: one email a day, naming it", async () => {
    report([old]);
    expect(await dataCheck(on(), at)).toBe("alerted");
    expect(await dataCheck(on(), at + 900_000)).toBe("sent today");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toBe("Pier's data is behind the city's (1 set)");
    expect(sent[0]?.text).toContain("hpdopen: the city's table (wvxf-dwi5) is 20 days newer than ours");
  });
  test("a refresh that stopped finishing is its own alert", () => {
    expect(dataAlert({ checked_at: "2026-12-08T15:00:00Z", behind: [] }, at)?.lines).toEqual([
      "The last refresh to finish was 5 days ago.",
    ]);
  });
});

describe("cost cron", () => {
  const at = Date.parse("2027-01-10T15:00:00Z");
  const reads = { ANALYTICS_READ_TOKEN: "t", ANALYTICS_ACCOUNT: "secret-account" };
  /** A day's use, answered in proportion to the hours asked for; `lately` scales the short window. */
  const use = (requests: number, cpuS: number, r2: Record<string, number>, lately = 1) =>
    spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(
        async (_: unknown, init?: { body?: unknown }) => {
          const [since = "", until = ""] = String(init?.body).match(/\d{4}-\d\d-\d\dT[\d:.]+Z/g) ?? [];
          const days = (Date.parse(until) - Date.parse(since)) / 86_400_000;
          const part = days < 1 ? days * lately : days;
          const w = [{ sum: { requests: requests * part, cpuTimeUs: cpuS * 1e6 * part } }];
          const r = Object.entries(r2).map(([actionType, n]) => ({ sum: { requests: n * part }, dimensions: { actionType } }));
          return Response.json({ data: { viewer: { accounts: [{ w, r }] } } });
        },
        { preconnect: () => {} },
      ),
    );

  test("use inside what the plan includes costs the plan; deletes are free", () => {
    expect(monthAtPace({ requests: 300_000, cpuMs: 900_000, reads: 300_000, writes: 30_000 }).total).toBe(5);
  });
  test("an ordinary day sends nothing", async () => {
    use(290_000, 7_000, { GetObject: 700_000, PutObject: 40_000, DeleteObject: 5_000_000 });
    expect(await costCheck(on(reads), at)).toBe("$14");
    expect(sent).toEqual([]);
  });
  test("December's crawler days would have sent one email a day, naming the largest part first", async () => {
    use(1_020_000, 68_000, { GetObject: 5_000_000, HeadObject: 350_000, PutObject: 40_000 });
    expect(await costCheck(on(reads), at)).toStartWith("alerted $");
    expect(await costCheck(on(reads), at + 3_600_000)).toBe("sent today");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toMatch(/^Pier's hosting is running at \$1\d\d a month$/);
    expect(sent[0]?.text).toContain("On top of the $5 plan: storage reads $55 · computing $41 · requests $6 · storage writes $1");
    expect(sent[0]?.text).toContain(`at $${COST_ALERT} or more`);
  });
  test("a climb that has already stopped sends nothing", async () => {
    use(1_020_000, 68_000, { GetObject: 5_350_000 }, 0.15);
    expect(await costCheck(on(reads), at)).toEndWith(", over now");
    expect(sent).toEqual([]);
  });
  test("between hours, without the token, or unreadable", async () => {
    expect(await costCheck(on(reads), at + 900_000)).toBe("hourly");
    expect(await costCheck(on(), at)).toBe("no token");
    spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(async () => Response.json({ data: null, errors: [{ message: "secret-account may not" }] }), { preconnect: () => {} }),
    );
    expect(costCheck(on(reads), at)).rejects.toThrow("usage 200 account may not");
  });
});
