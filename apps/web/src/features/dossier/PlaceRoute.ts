// What the three place routes share outside the lazy page chunk: the head tags.
import { seoHead, siteOf } from "../seo/head";
import type { PlaceResult } from "./routes";
import { m } from "../../paraglide/messages.js";

export type { PlaceResult };

const MISSING = {
  tract: [m.app_seo_no_tract, m.app_seo_no_tract_desc],
  nta: [m.app_seo_no_nta, m.app_seo_no_nta_desc],
  zip: [m.app_seo_no_zip, m.app_seo_no_zip_desc],
} as const;

export function placeHead(res: PlaceResult | undefined, kind: keyof typeof MISSING, matches: readonly { loaderData?: unknown }[], path: string) {
  const site = siteOf(matches);
  if (res?.ok && res.seo) return seoHead(site, res.seo);
  // A code with no place: say what it is, and keep it out of the index.
  const [title, description] = MISSING[kind];
  return seoHead(site, { title: title(), description: description(), path, noindex: true });
}
