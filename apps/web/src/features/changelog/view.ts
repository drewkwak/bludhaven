// Pure helpers for /changelog and its Atom feed, so the page, the feed and the tests agree.
import { releaseAnchor, type ChangelogEntry } from "@bludhaven/schema";

const TZ = "America/New_York";

/** The New York calendar day of an instant, "2026-11-28". */
export const nyDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
export const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" });
export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

export const anchorOf = (e: ChangelogEntry) =>
  e.kind === "app" ? releaseAnchor(nyDay(e.at), e.title) : `${e.dataset ?? "data"}-${e.version ?? e.at.slice(0, 10)}`;

/** A release, or one day's data publishes folded into a single refresh (a daily run touches many). */
export type Item =
  | { kind: "app"; at: string; id: string; entry: ChangelogEntry }
  | { kind: "data"; at: string; id: string; entries: ChangelogEntry[] };

export interface Day { day: string; label: string; items: Item[] }

/** Entries (newest first) as days, each with its releases and at most one data refresh. */
export function toDays(entries: readonly ChangelogEntry[]): Day[] {
  const days: Day[] = [];
  for (const e of entries) {
    const d = nyDay(e.at);
    let day = days[days.length - 1];
    if (day?.day !== d) days.push((day = { day: d, label: dayLabel(e.at), items: [] }));
    if (e.kind === "app") day.items.push({ kind: "app", at: e.at, id: anchorOf(e), entry: e });
    else {
      const refresh = day.items.find((i): i is Extract<Item, { kind: "data" }> => i.kind === "data");
      if (refresh) refresh.entries.push(e);
      else day.items.push({ kind: "data", at: e.at, id: `data-${d}`, entries: [e] });
    }
  }
  return days;
}

/** Inline `code` spans in a bullet, as alternating text and code runs. */
export function codeRuns(s: string): { code: boolean; text: string }[] {
  return s.split("`").map((text, i) => ({ code: i % 2 === 1, text })).filter((r) => r.text);
}

export const valuesLabel = (e: ChangelogEntry) =>
  e.rows ? `${e.rows.added.toLocaleString("en-US")} values${e.rows.changed ? `, ${e.rows.changed.toLocaleString("en-US")} changed` : ""}${e.rows.deleted ? `, ${e.rows.deleted.toLocaleString("en-US")} removed` : ""}` : "";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** An Atom 1.0 feed of the newest entries. `name` turns a dataset id into its display name. */
export function atomFeed(origin: string, entries: readonly ChangelogEntry[], name: (id: string) => string, limit = 50): string {
  const top = entries.slice(0, limit);
  const updated = top[0]?.at ?? new Date(0).toISOString();
  const items = top.map((e) => {
    const id = anchorOf(e);
    const href = `${origin}/changelog#${id}`;
    const title = e.kind === "app" ? e.title : `${name(e.dataset ?? "")}: ${e.summary}`;
    const html = e.kind === "app"
      ? `<ul>${e.summary.split("\n").map((b) => `<li>${codeRuns(b).map((r) => (r.code ? `<code>${esc(r.text)}</code>` : esc(r.text))).join("")}</li>`).join("")}</ul>`
      : `<p>${esc([valuesLabel(e), e.version ? `version ${e.version}` : ""].filter(Boolean).join(" · ") || e.summary)}</p>`;
    return [
      "  <entry>",
      `    <id>${esc(href)}</id>`,
      `    <title>${esc(title)}</title>`,
      `    <updated>${e.at}</updated>`,
      `    <link rel="alternate" href="${esc(href)}"/>`,
      `    <category term="${e.kind}"/>`,
      `    <content type="html">${esc(html)}</content>`,
      "  </entry>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    "  <title>bludhaven: what changed</title>",
    "  <subtitle>App releases and New York City data refreshes, newest first.</subtitle>",
    `  <id>${esc(origin)}/changelog</id>`,
    `  <link rel="alternate" href="${esc(origin)}/changelog"/>`,
    `  <link rel="self" href="${esc(origin)}/changelog.xml"/>`,
    `  <updated>${updated}</updated>`,
    "  <author><name>The bludhaven contributors</name></author>",
    ...items,
    "</feed>",
    "",
  ].join("\n");
}
