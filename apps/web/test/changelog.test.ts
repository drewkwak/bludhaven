import { describe, expect, test } from "bun:test";
import { nyToIso, parseChangelog, releaseAnchor, type ChangelogEntry } from "@bludhaven/schema";
import { anchorOf, atomFeed, codeRuns, toDays, valuesLabel } from "../src/features/changelog/view";

const MD = `# Changelog

Intro text.

## 2026-11-28 19:21 — Every page ready for search engines

- Titles and descriptions
  wrap onto a second line.
- \`/sitemap.xml\` indexes every page.

## 2026-07-04 09:00 — Summer release

- One bullet.

## not a release heading
- ignored
`;

describe("parseChangelog", () => {
  const e = parseChangelog(MD);
  test("one entry per dated heading, newest first", () => {
    expect(e.map((x) => x.title)).toEqual(["Every page ready for search engines", "Summer release"]);
  });
  test("bullets joined one per line, wrapped lines unfolded", () => {
    expect(e[0]!.summary).toBe("Titles and descriptions wrap onto a second line.\n`/sitemap.xml` indexes every page.");
  });
  test("New York time on either side of daylight saving", () => {
    expect(e[0]!.at).toBe("2026-11-29T00:21:00.000Z"); // EST, UTC−5
    expect(e[1]!.at).toBe("2026-07-04T13:00:00.000Z"); // EDT, UTC−4
    expect(nyToIso("2026-03-08", "12:00")).toBe("2026-03-08T16:00:00.000Z");
  });
  test("each entry links to its anchor", () => {
    expect(e[0]!.url).toBe("/changelog#2026-11-28-every-page-ready-for-search-engines");
    expect(anchorOf(e[0]!)).toBe("2026-11-28-every-page-ready-for-search-engines");
  });
  test("anchors are short and clean", () => {
    expect(releaseAnchor("2026-11-28", 'Fix: "Cannot read properties of null (reading \'useRef\')"')).toBe("2026-11-28-fix-cannot-read-properties-of-null-reading-useref");
    expect(releaseAnchor("2026-11-28", "x".repeat(80)).length).toBeLessThanOrEqual(63);
  });
  test("the repository's CHANGELOG.md parses completely", async () => {
    const md = await Bun.file(new URL("../../../CHANGELOG.md", import.meta.url)).text();
    const n = (md.match(/^## \d{4}-\d{2}-\d{2}/gm) ?? []).length;
    const all = parseChangelog(md);
    expect(all.length).toBe(n);
    expect(all.every((x) => x.summary.length > 0)).toBe(true);
    expect(new Set(all.map(anchorOf)).size).toBe(all.length);
  });
});

const data = (at: string, dataset: string, added = 10): ChangelogEntry => ({ at, kind: "data", dataset, version: `v-${dataset}`, title: `${dataset}: refreshed`, summary: "refreshed", rows: { added, changed: 0, deleted: 0 } });

describe("toDays", () => {
  test("folds a day's data publishes into one refresh, keeps releases separate", () => {
    const app = parseChangelog(MD)[0]!; // Nov 28, 7:21 PM New York
    const days = toDays([data("2026-11-29T03:00:00.000Z", "hpd"), app, data("2026-11-28T15:00:00.000Z", "311"), data("2026-11-28T14:00:00.000Z", "hpd")]);
    expect(days.map((d) => d.day)).toEqual(["2026-11-28"]);
    expect(days[0]!.items.map((i) => i.kind)).toEqual(["data", "app"]);
    const refresh = days[0]!.items[0]!;
    expect(refresh.kind === "data" && refresh.entries.length).toBe(3);
  });
});

test("codeRuns splits inline code", () => {
  expect(codeRuns("run `bun test` now")).toEqual([{ code: false, text: "run " }, { code: true, text: "bun test" }, { code: false, text: " now" }]);
});

test("valuesLabel", () => {
  expect(valuesLabel({ ...data("2026-01-01T00:00:00Z", "x", 1234), rows: { added: 1234, changed: 5, deleted: 0 } })).toBe("1,234 values, 5 changed");
});

test("atomFeed is well-formed and escaped", () => {
  const xml = atomFeed("https://example.org", [...parseChangelog(MD), data("2026-11-28T14:00:00.000Z", "hpd")], (id) => (id === "hpd" ? "HPD <violations>" : id));
  expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>')).toBe(true);
  expect((xml.match(/<entry>/g) ?? []).length).toBe(3);
  expect(xml).toContain("<id>https://example.org/changelog#2026-11-28-every-page-ready-for-search-engines</id>");
  expect(xml).toContain("HPD &lt;violations&gt;: refreshed");
  expect(xml).toContain("&lt;code&gt;/sitemap.xml&lt;/code&gt;");
  expect(xml).not.toMatch(/<[a-z]+>[^<]*<script/);
});
