import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { MailBook, PER_ADDRESS, PER_NETWORK, type Sql } from "../src/features/mail/book";
import { isDisposable } from "../src/features/mail/disposable";
import { emailHtml, esc } from "../src/features/mail/render";
import { checkSignup, mailReplyOf, maskEmail, normalEmail, type Signup } from "../src/features/mail/shape";

// The books run on a Durable Object's SQLite; here bun:sqlite stands in for it.
const fresh = () => {
  const db = new Database(":memory:");
  const sql: Sql = {
    exec: <T extends Record<string, SqlStorageValue>>(q: string, ...p: SqlStorageValue[]) => {
      const rows = db.query<T, SqlStorageValue[]>(q).all(...p);
      return { toArray: () => rows };
    },
  };
  return new MailBook(sql);
};
const watch = (email: string, topic = "1009720001"): Signup => ({
  email,
  list: "watch",
  topic,
  lang: "en",
  role: "owner",
  pro: false,
  page: "/b/" + topic,
});
const DAY = 86_400_000;
/** The value, failing the test when it is missing. */
function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error("missing");
  return v;
}
const NOW = Date.parse("2026-12-14T15:00:00Z");

describe("normalEmail", () => {
  test("lower-cases and trims a real address", () => {
    expect(normalEmail("  Pat.Lee@Example.COM ")).toBe("pat.lee@example.com");
  });
  test("refuses what can't be an address", () => {
    for (const bad of [
      "",
      "pat",
      "pat@",
      "@example.com",
      "pat@example",
      "pat lee@example.com",
      "<pat@example.com>",
      "pat@example.c0m",
      42,
    ])
      expect(normalEmail(bad)).toBeUndefined();
  });
});

describe("checkSignup", () => {
  test("a Watch needs a tax lot; the letter has no topic", () => {
    const base = { email: "pat@example.com", ms: 5000 };
    expect(
      checkSignup({
        ...base,
        list: "watch",
        topic: "1009720001",
        role: "tenant",
        pro: true,
        lang: "zh-hans",
        page: "/zh-hans/b/1009720001",
      }),
    ).toEqual({
      ok: true,
      signup: {
        email: "pat@example.com",
        list: "watch",
        topic: "1009720001",
        lang: "zh-hans",
        role: "tenant",
        pro: true,
        page: "/zh-hans/b/1009720001",
      },
    });
    expect(checkSignup({ ...base, list: "watch", topic: "12" })).toEqual({ ok: false, reason: "topic" });
    expect(checkSignup({ ...base, list: "letter", topic: "1009720001" })).toEqual({ ok: false, reason: "topic" });
  });
  test("bots, throwaway inboxes and outside pages", () => {
    expect(checkSignup({ email: "pat@example.com", website: "x" })).toEqual({ ok: false, reason: "bot" });
    expect(checkSignup({ email: "pat@example.com", ms: 300 })).toEqual({ ok: false, reason: "bot" });
    expect(checkSignup({ email: "pat@mailinator.com", list: "letter" })).toEqual({ ok: false, reason: "disposable" });
    const r = checkSignup({ email: "pat@example.com", list: "letter", page: "//evil.example/x", role: "landlord" });
    expect(r.ok && r.signup.page).toBe("");
    expect(r.ok && r.signup.role).toBe("");
  });
});

test("isDisposable catches subdomains, not look-alikes", () => {
  expect(isDisposable("a@mail.yopmail.com")).toBe(true);
  expect(isDisposable("a@notyopmail.com")).toBe(false);
  expect(isDisposable("a@gmail.com")).toBe(false);
});

test("mailReplyOf reads only known answers", () => {
  expect(mailReplyOf({ ok: true })).toEqual({ ok: true, state: "sent" });
  expect(mailReplyOf({ ok: false, reason: "limit" })).toEqual({ ok: false, reason: "limit" });
  expect(mailReplyOf({ ok: false, reason: "<b>" })).toEqual({ ok: false, reason: "off" });
  expect(mailReplyOf("nope")).toEqual({ ok: false, reason: "off" });
});

test("maskEmail shows the first letter and the domain", () => {
  expect(maskEmail("pat@example.com")).toBe("p•••@example.com");
});

describe("MailBook", () => {
  test("double opt-in: nothing is a subscription until the link is used", () => {
    const b = fresh();
    const t = must(b.request(watch("pat@example.com"), "net1", NOW));
    expect(b.batch("watch")).toEqual([]);
    expect(b.pending(t, NOW)?.email).toBe("pat@example.com");
    const r = must(b.confirm(t, NOW + 1000));
    expect(r.replaced).toBeUndefined();
    expect(b.batch("watch").map((s) => [s.email, s.topic, s.role])).toEqual([
      ["pat@example.com", "1009720001", "owner"],
    ]);
    // A link works once.
    expect(b.confirm(t, NOW + 2000)).toBeUndefined();
  });

  test("links expire after a week", () => {
    const b = fresh();
    const t = must(b.request(watch("pat@example.com"), "net1", NOW));
    expect(b.confirm(t, NOW + 8 * DAY)).toBeUndefined();
  });

  test("one free building: a second Watch replaces the first once confirmed", () => {
    const b = fresh();
    b.confirm(must(b.request(watch("pat@example.com", "1009720001"), "n", NOW)), NOW);
    const t2 = must(b.request(watch("pat@example.com", "1009720005"), "n", NOW));
    // Until the new link is used, the first Watch stands.
    expect(b.sub("pat@example.com", "watch")?.topic).toBe("1009720001");
    expect(b.confirm(t2, NOW)?.replaced).toBe("1009720001");
    expect(b.topics("watch")).toEqual(["1009720005"]);
  });

  test("the letter and a Watch are separate lists for one address", () => {
    const b = fresh();
    b.confirm(must(b.request(watch("pat@example.com"), "n", NOW)), NOW);
    b.confirm(must(b.request({ ...watch("pat@example.com"), list: "letter", topic: "" }, "n", NOW)), NOW);
    expect(b.batch("watch").length).toBe(1);
    expect(b.batch("letter").length).toBe(1);
  });

  test("unsubscribe deletes the row and remembers only the hash", () => {
    const b = fresh();
    const { sub } = must(b.confirm(must(b.request(watch("pat@example.com"), "n", NOW)), NOW));
    expect(b.unsubscribe(sub.unsub, "h1")?.email).toBe("pat@example.com");
    expect(b.batch("watch")).toEqual([]);
    expect(b.isGone("h1", "watch")).toBe(true);
    expect(b.isGone("h1", "letter")).toBe(false);
    b.welcomeBack("h1", "watch");
    expect(b.isGone("h1", "watch")).toBe(false);
  });

  test("limits: per network, per address", () => {
    const b = fresh();
    for (let i = 0; i < PER_NETWORK; i++) expect(b.request(watch(`p${i}@example.com`), "busy", NOW)).toBeDefined();
    expect(b.request(watch("late@example.com"), "busy", NOW)).toBeUndefined();
    expect(b.request(watch("late@example.com"), "other", NOW)).toBeDefined();
    // The next New York day starts fresh.
    expect(b.request(watch("next@example.com"), "busy", NOW + DAY)).toBeDefined();
    const c = fresh();
    for (let i = 0; i < PER_ADDRESS; i++) expect(c.request(watch("pat@example.com"), `n${i}`, NOW)).toBeDefined();
    expect(c.request(watch("pat@example.com"), "n9", NOW)).toBeUndefined();
  });

  test("batches page through in address order", () => {
    const b = fresh();
    for (const e of ["c@example.com", "a@example.com", "b@example.com"])
      b.confirm(must(b.request(watch(e), e, NOW)), NOW);
    const first = b.batch("watch", "", 2).map((s) => s.email);
    expect(first).toEqual(["a@example.com", "b@example.com"]);
    expect(b.batch("watch", first.at(-1), 2).map((s) => s.email)).toEqual(["c@example.com"]);
  });

  test("stats count roles and the Pro box for the demand test", () => {
    const b = fresh();
    b.confirm(must(b.request({ ...watch("a@example.com"), pro: true }, "a", NOW)), NOW);
    b.confirm(must(b.request({ ...watch("b@example.com"), role: "tenant" }, "b", NOW)), NOW);
    b.request(watch("c@example.com"), "c", NOW);
    expect(b.stats("watch")).toEqual({ total: 2, pro: 1, pending: 1, paying: 0, roles: { owner: 1, tenant: 1 } });
  });

});

test("emails escape what they print", () => {
  expect(esc(`<a href="x">'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&lt;/a&gt;");
  const html = emailHtml("en", "T", "<p>b</p>", { lines: ["<script>"], links: [["Stop", "https://x/?a=1&b=2"]] });
  expect(html).not.toContain("<script>");
  expect(html).toContain("a=1&amp;b=2");
  expect(html).not.toMatch(/<img/);
});

describe("MailBook Pro", () => {
  test("Pro: paid rows survive a change of building and end with their subscription", () => {
    const b = fresh();
    b.confirm(must(b.request(watch("a@example.com"), "a", NOW)), NOW);
    b.confirm(must(b.request(watch("b@example.com"), "b", NOW)), NOW);
    b.setPaid("a@example.com", "watch", "sub_A", NOW);
    expect(b.isPaid("a@example.com", "watch")).toBe(true);
    expect(b.isPaid("b@example.com", "watch")).toBe(false);
    expect(b.paidBatch("watch").map((s) => s.email)).toEqual(["a@example.com"]);
    expect(b.stats("watch").paying).toBe(1);
    // Watching another building replaces the subscription row; Pro stays.
    b.confirm(must(b.request(watch("a@example.com", "1009720005"), "a", NOW)), NOW);
    expect(b.paidBatch("watch").map((s) => s.topic)).toEqual(["1009720005"]);
    b.unpaid("sub_A");
    expect(b.paidSubs("watch")).toEqual([]);
    expect(b.isPaid("a@example.com", "watch")).toBe(false);
  });
});
