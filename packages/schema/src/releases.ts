// App releases from CHANGELOG.md. Each "## <date> <time> — <title>" section is one entry, its "- "
// bullets the summary (one per line). Shared by the pipeline (pub/releases.json) and the web app,
// which reads the bundled file so /changelog never waits on a publish. Not a contract (C4 is the
// ChangelogEntry shape in manifest.ts); this only produces it.
import type { ChangelogEntry } from "./manifest";

const HEAD = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?\s+[—–-]\s+(.+)$/;

/** Minutes east of UTC in New York at a moment, from the platform's tz data (EST −300, EDT −240). */
function nyOffsetMinutes(at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(part ?? "");
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : -300;
}

/** A New York wall-clock date and time as an ISO instant, right on either side of daylight saving. */
export function nyToIso(date: string, time = "12:00"): string {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const off = nyOffsetMinutes(new Date(wall - nyOffsetMinutes(new Date(wall)) * 60_000));
  return new Date(wall - off * 60_000).toISOString();
}

/** A stable anchor for an entry: "2026-11-28-every-page-ready-for-search-engines". */
export function releaseAnchor(date: string, title: string): string {
  const slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const cut = slug.length <= 52 ? slug : slug.slice(0, Math.max(slug.lastIndexOf("-", 52), 24));
  return `${date}-${cut}`;
}

export function parseChangelog(md: string): ChangelogEntry[] {
  const out: ChangelogEntry[] = [];
  for (const sec of md.replace(/\r\n/g, "\n").split(/^## /m).slice(1)) {
    const [head, ...body] = sec.split("\n");
    const m = HEAD.exec(head!.trim());
    if (!m) continue;
    const [, date, time, title] = m;
    const bullets = body.join("\n").split(/^- /m).slice(1).map((b) => b.replace(/\s+/g, " ").trim()).filter(Boolean);
    out.push({ at: nyToIso(date!, time), kind: "app", title: title!.trim(), summary: bullets.join("\n"), url: `/changelog#${releaseAnchor(date!, title!.trim())}` });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
