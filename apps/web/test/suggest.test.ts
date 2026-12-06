import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { check } from "../src/features/suggest/shape";
import { inboxHtml } from "../src/features/suggest/admin";
import { Inbox, type Sql } from "../src/features/suggest/inbox";

// The inbox runs on a Durable Object's SQLite; here bun:sqlite stands in for it.
const fresh = () => {
  const db = new Database(":memory:");
  const sql: Sql = {
    exec: <T extends Record<string, SqlStorageValue>>(q: string, ...p: SqlStorageValue[]) => {
      const rows = db.query<T, SqlStorageValue[]>(q).all(...p);
      return { toArray: () => rows };
    },
  };
  return new Inbox(sql);
};
const draft = { kind: "idea", text: "Add school zones", contact: "", page: "/", lang: "en" } as const;

describe("check", () => {
  test("keeps what was typed, cleaned", () => {
    expect(check({ kind: "problem", text: "  Map is blank‮ ", page: "/b/1009720001", lang: "es", ms: 9000 })).toEqual({
      ok: true,
      draft: { kind: "problem", text: "Map is blank", contact: "", page: "/b/1009720001", lang: "es" },
    });
  });
  test("bots, short and long", () => {
    expect(check({ text: "hello there", website: "x" })).toEqual({ ok: false, reason: "bot" });
    expect(check({ text: "hello there", ms: 200 })).toEqual({ ok: false, reason: "bot" });
    expect(check({ text: "hi" })).toEqual({ ok: false, reason: "short" });
    expect(check({ text: "x".repeat(2001) })).toEqual({ ok: false, reason: "long" });
  });
  test("unknown kinds, other sites' pages and languages fall back", () => {
    const c = check({ kind: "admin", text: "hello", page: "//evil.example/x", lang: "../" });
    expect(c.ok && [c.draft.kind, c.draft.page, c.draft.lang]).toEqual(["idea", "", "en"]);
  });
});

describe("inbox", () => {
  test("adds, lists open, triages", () => {
    const inbox = fresh();
    expect(inbox.add(draft, "a")).toBe(true);
    const [row] = inbox.list("open");
    expect(row).toMatchObject({ ...draft, status: "new", note: "" });
    const id = row?.id ?? "";
    inbox.update(id, "planned", "next week");
    expect(inbox.list("planned")[0]).toMatchObject({ status: "planned", note: "next week" });
    inbox.update(id, "bogus", "kept");
    expect(inbox.list("planned")[0]?.note).toBe("kept");
    inbox.update(id, "done", "");
    expect(inbox.list("open")).toEqual([]);
    expect(inbox.counts()).toEqual({ done: 1 });
  });
  test("eight a day per network, counted again the next day", () => {
    const inbox = fresh();
    const day = Date.parse("2026-12-06T15:00:00Z");
    for (let i = 0; i < 8; i++) expect(inbox.add(draft, "a", day)).toBe(true);
    expect(inbox.add(draft, "a", day)).toBe(false);
    expect(inbox.add(draft, "b", day)).toBe(true);
    expect(inbox.add(draft, "a", day + 86_400_000)).toBe(true);
  });
});

test("the inbox page escapes what visitors typed", () => {
  const html = inboxHtml(
    "open",
    [{ ...draft, id: "1", at: 0, status: "new", note: "", text: `<script>alert(1)</script>`, page: `/"onmouseover=x` }],
    { new: 1 },
  );
  expect(html).not.toContain("<script>");
  expect(html).toContain("&#60;script&#62;");
  expect(html).not.toContain(`"onmouseover`);
});
