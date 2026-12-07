// The citywide lists the guide pages show, read on the server so they are in the page's HTML.
import { BOROUGH, json, manifest } from "../dossier/data.server";
import type { TopLots } from "../../lib/topLots";
import { guideOf, type GuideData } from "./rows";

export type { GuideData, GuideRow } from "./rows";

export async function guideData(): Promise<GuideData | null> {
  const m = await manifest("buildings");
  const f = m?.files?.top;
  const top = f ? await json<TopLots>(f) : undefined;
  if (!m || !top) return null;
  return guideOf(top, m.headline, BOROUGH);
}
