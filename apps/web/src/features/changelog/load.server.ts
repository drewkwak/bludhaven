// What /changelog and /changelog.xml show: app releases from the CHANGELOG.md bundled with this
// deploy, plus data publishes from pub/changelog.json (C4). A release appears the moment its code
// ships; data entries appear once the pipeline publishes, and the page says when there are none yet.
import md from "../../../../../CHANGELOG.md?raw";
import { decodeChangelog, parseChangelog, type ChangelogEntry } from "@bludhaven/schema";
import { NotPublished, serverPubJson } from "../../lib/pub.server";

export interface ChangelogData {
  entries: ChangelogEntry[];
  /** "ok", "none" (nothing published yet) or the error that stopped the data feed. */
  data: "ok" | "none" | { error: string };
}

let releases: ChangelogEntry[] | undefined;

export async function loadChangelog(): Promise<ChangelogData> {
  releases ??= parseChangelog(md);
  let published: ChangelogEntry[] = [];
  let data: ChangelogData["data"] = "ok";
  try {
    published = (decodeChangelog(await serverPubJson("changelog.json")) as ChangelogEntry[]).filter((e) => e.kind === "data");
  } catch (e) {
    data = e instanceof NotPublished ? "none" : { error: String(e) };
  }
  return { entries: [...releases, ...published].sort((a, b) => b.at.localeCompare(a.at)), data };
}
