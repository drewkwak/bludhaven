// /changelog.xml: the same entries as /changelog, as Atom, for feed readers.
import { indexEntry } from "@bludhaven/catalog";
import type { Site } from "../seo/head";
import { loadChangelog } from "./load.server";
import { atomFeed } from "./view";

export async function changelogAtom(site: Site): Promise<Response> {
  const { entries } = await loadChangelog();
  return new Response(atomFeed(site.origin, entries, (id) => indexEntry(id)?.name ?? id), {
    headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": "public, max-age=600" },
  });
}
