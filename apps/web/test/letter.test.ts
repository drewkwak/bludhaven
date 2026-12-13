// The weekly letter (features/letter): which stories a week holds, the email they make, and the
// signup line a story gets only where mail is on.
import { describe, expect, test } from "bun:test";
import { composeLetter, letterKey, weekStart, weekStories } from "../src/features/letter/week";
import { letterAlready, letterConfirm } from "../src/features/letter/confirm";
import { withLetter } from "../src/features/letter/inline";
import { statusLine } from "../src/features/letter/state";
import { GIVE_MARK } from "../src/features/stories/give";
import type { StoryCard } from "../src/features/stories/list";

const card = (path: string, date: string, extra: Partial<StoryCard> = {}): StoryCard => ({
  path,
  title: `Title ${path}`,
  dek: `Dek ${path}`,
  date,
  cover: `${path}/cover.jpg`,
  coverAlt: "A street",
  card: `${path}/og.jpg`,
  ...extra,
});
const at = (iso: string) => Date.parse(iso);
const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("expected a letter");
  return v;
};

describe("letterKey", () => {
  test("names the coming Saturday in New York time", () => {
    expect(letterKey(at("2026-12-11T22:00:00Z"))).toBe("2026-12-12"); // Friday 5 PM
    expect(letterKey(at("2026-12-12T14:00:00Z"))).toBe("2026-12-12"); // Saturday 9 AM
    expect(letterKey(at("2026-12-13T15:00:00Z"))).toBe("2026-12-19"); // Sunday
  });
  test("a Friday night after midnight UTC is still Friday in New York", () => {
    expect(letterKey(at("2026-12-12T03:00:00Z"))).toBe("2026-12-12");
  });
  test("the week starts on the Sunday before", () => {
    expect(weekStart("2026-12-12")).toBe("2026-12-06");
  });
});

describe("weekStories", () => {
  const all = [
    card("/s/a", "2026-12-05"),
    card("/s/b", "2026-12-06"),
    card("/s/c", "2026-12-12"),
    card("/s/d", "2026-12-09"),
    card("/s/e", "2026-12-13"),
  ];
  test("keeps Sunday through Saturday, newest first", () => {
    expect(weekStories(all, "2026-12-12").map((s) => s.path)).toEqual(["/s/c", "/s/d", "/s/b"]);
  });
  test("a week with no story has none", () => {
    expect(weekStories(all, "2026-11-28")).toEqual([]);
  });
});

describe("composeLetter", () => {
  const links = { origin: "https://example.org", unsub: "https://example.org/mail/unsubscribe?u=tok" };
  test("no stories, no email", () => {
    expect(composeLetter([], "2026-12-12", links)).toBeUndefined();
  });
  test("leads with the newest story and links every one", () => {
    const l = must(
      composeLetter(
        [card("/s/c", "2026-12-12", { place: "Flatbush" }), card("/s/d", "2026-12-09")],
        "2026-12-12",
        links,
      ),
    );
    expect(l.subject).toBe("Title /s/c");
    expect(l.html).toContain("https://example.org/s/c");
    expect(l.html).toContain("https://example.org/s/d");
    expect(l.html).toContain("https://example.org/s/c/cover.jpg");
    expect(l.html).toContain("Flatbush · Dec 12");
    expect(l.html).toContain("Two new stories");
    expect(l.text).toContain("https://example.org/s/d");
    expect(l.text).toContain("Unsubscribe: https://example.org/mail/unsubscribe?u=tok");
  });
  test("escapes story text", () => {
    const l = must(composeLetter([card("/s/x", "2026-12-12", { title: "<b>&" })], "2026-12-12", links));
    expect(l.html).toContain("&lt;b&gt;&amp;");
    expect(l.html).not.toContain("<b>&");
  });
  test("the postal line appears only when set", () => {
    const one = [card("/s/c", "2026-12-12")];
    expect(must(composeLetter(one, "2026-12-12", links)).html).not.toContain("PO Box");
    expect(must(composeLetter(one, "2026-12-12", { ...links, postal: "Pier, PO Box 1, New York, NY" })).html).toContain(
      "PO Box 1",
    );
  });
  test("no tracking: no pixel, no per-reader link besides unsubscribe", () => {
    const l = must(composeLetter([card("/s/c", "2026-12-12")], "2026-12-12", links));
    // The story's picture and the logo (a light and a dark file), each the same for every reader.
    const srcs = [...l.html.matchAll(/<img[^>]* src="([^"]+)"/g)].map((m) => m[1]);
    expect(srcs).toEqual(["https://example.org/email/pier-logo.png", "https://example.org/email/pier-logo-dark.png", "https://example.org/s/c/cover.jpg"]);
    expect(l.html).not.toMatch(/utm_|[?&]u=(?!tok)/);
  });
});

describe("letterConfirm", () => {
  const stories = ["a", "b", "c", "d"].map((x, i) => card(`/s/${x}`, `2026-12-1${i}`));
  test("one button to the link, then the latest three stories", () => {
    const c = letterConfirm("en", "https://pier.test/mail/confirm?t=T", { origin: "https://pier.test", stories });
    expect(c.html).toContain('href="https://pier.test/mail/confirm?t=T"');
    expect(c.html).toContain("/s/c");
    expect(c.html).not.toContain("/s/d");
    expect(c.text).toContain("https://pier.test/mail/confirm?t=T");
  });
  test("an address already on the list gets no button, the latest stories and a way out", () => {
    const a = letterAlready("en", "https://pier.test/mail/unsubscribe?u=U", { origin: "https://pier.test", stories });
    expect(a.html).not.toContain("/mail/confirm");
    expect(a.html).toContain("/mail/unsubscribe?u=U");
    expect(a.html).toContain("/s/a");
    expect(a.subject).toContain("already");
  });
  test("every language has its words", () => {
    for (const lang of ["en", "es", "zh-hans", "zh-hant"] as const)
      expect(letterConfirm(lang, "https://x/c", { origin: "https://x", stories }).subject.length).toBeGreaterThan(5);
  });
});

describe("withLetter", () => {
  const page = `<p>Last line.</p>${GIVE_MARK}<section>Methods</section>`;
  test("mail off: the page is unchanged", () => {
    expect(withLetter(page, false)).toBe(page);
  });
  test("mail on: the signup follows the donation mark", () => {
    const out = withLetter(page, true);
    expect(out.indexOf(GIVE_MARK)).toBeLessThan(out.indexOf("data-letter"));
    expect(out.indexOf("data-letter")).toBeLessThan(out.indexOf("<section>"));
    expect(out).toContain('name="website"');
  });
  test("a page without the mark gets nothing", () => {
    expect(withLetter("<p>x</p>", true)).toBe("<p>x</p>");
  });
});

describe("statusLine", () => {
  test("says what will happen", () => {
    expect(statusLine(undefined, 3, true)).toBe("Not approved. Goes to 3 subscribers Saturday 9 AM once approved.");
    expect(statusLine({ key: "k", paths: [], approved: true, cursor: "", sent: 0, done: false }, 1, true)).toBe(
      "Approved. Goes to 1 subscriber Saturday 9 AM.",
    );
    expect(statusLine({ key: "k", paths: [], approved: true, cursor: "", sent: 5, done: true }, 5, true)).toBe(
      "Sent to 5.",
    );
    expect(statusLine(undefined, 0, false)).toContain("Mail is off");
  });
});
