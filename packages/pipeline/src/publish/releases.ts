// App releases for /changelog: CHANGELOG.md becomes pub/releases.json, then the root rebuild merges
// them with data publishes into pub/changelog.json (C4) for the Atom feed and other readers. The page
// itself reads the bundled CHANGELOG.md, so a release shows up with its deploy.
import { parseChangelog } from "@bludhaven/schema";
import { config } from "../config";
import { log } from "../log";
import { openStore, PUB, rebuildRoot } from "./publish";

export { parseChangelog };

export async function publishReleases() {
  const md = await Bun.file(`${config.root}/CHANGELOG.md`).text();
  const entries = parseChangelog(md);
  const store = openStore();
  await store.put(PUB + "releases.json", JSON.stringify(entries, null, 1), "application/json");
  await rebuildRoot(store);
  log(`releases: ${entries.length} app entries`);
}
