// App releases for /changelog: each "## <date> <time> — <title>" section of CHANGELOG.md becomes one
// entry in pub/releases.json, then the root rebuild merges them with data publishes (C4).
// (The release workflow will do the same from GitHub releases once the repo can push again.)
import type { ChangelogEntry } from "@bludhaven/schema";
import { config } from "../config";
import { log } from "../log";
import { openStore, PUB, rebuildRoot } from "./publish";

export function parseChangelog(md: string): ChangelogEntry[] {
  const out: ChangelogEntry[] = [];
  const sections = md.split(/^## /m).slice(1);
  for (const sec of sections) {
    const [head, ...body] = sec.split("\n");
    const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?\s+[—-]\s+(.+)$/.exec(
      head!.trim(),
    );
    if (!m) continue;
    const [, date, time, title] = m;
    // Times are New York time; November is EST (UTC−5).
    const at = new Date(`${date}T${time ?? "12:00"}:00-05:00`).toISOString();
    const bullets = body
      .join("\n")
      .split(/^- /m)
      .slice(1)
      .map((b) => b.replace(/\s+/g, " ").trim());
    out.push({ at, kind: "app", title: title!, summary: bullets.join("\n") });
  }
  return out;
}

export async function publishReleases() {
  const md = await Bun.file(`${config.root}/CHANGELOG.md`).text();
  const entries = parseChangelog(md);
  const store = openStore();
  await store.put(
    PUB + "releases.json",
    JSON.stringify(entries, null, 1),
    "application/json",
  );
  await rebuildRoot(store);
  log(`releases: ${entries.length} app entries`);
}
