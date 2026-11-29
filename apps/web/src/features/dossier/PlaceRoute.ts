// What the three place routes share outside the lazy page chunk: the head tags.
import { seoHead, siteOf } from "../seo/head";
import type { PlaceResult } from "./routes";

export type { PlaceResult };

export function placeHead(
  res: PlaceResult | undefined,
  fallback: string,
  matches: readonly { loaderData?: unknown }[],
  path: string,
) {
  const site = siteOf(matches);
  if (res?.ok && res.seo) return seoHead(site, res.seo);
  // A code with no place: say what it is, and keep it out of the index.
  return seoHead(site, {
    title: `No such ${fallback}`,
    description: `There is no ${fallback} with this code on the 2020 boundaries.`,
    path,
    noindex: true,
  });
}
