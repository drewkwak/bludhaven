// Where a typed trip destination is: a named place (a landmark, a park, a named building), a
// neighborhood or ZIP, or an address. Server side, so the page needs neither the place-name index nor
// the neighborhood file to answer "how long to Grand Central".
import { manifest, places } from "../dossier/data.server";
import { serverPubJson } from "../../lib/pub.server";
import { geocodeAll, parseQuestion } from "../../lib/parse";
import { findLeading, indexNames, type NameIndex, type PlaceName } from "../../lib/namedPlaces";

export type Where = { at: [number, number]; label: string } | { none: true };

let names: Promise<NameIndex | undefined> | undefined;
function nameIndex(): Promise<NameIndex | undefined> {
  names ??= (async () => {
    const f = (await manifest("placenames"))?.files?.index;
    return f ? indexNames(((await serverPubJson(f)) as { places?: PlaceName[] }).places ?? []) : undefined;
  })().catch(() => {
    names = undefined;
    return undefined;
  });
  return names;
}

/** A house number first: "350 5th Ave", "1-10 47th Ave". */
const ADDRESS = /^\s*\d+[a-z]?(?:-\d+)?\s+\S/i;

export async function whereIs(text: string, near?: [number, number]): Promise<Where> {
  const q = text.trim().slice(0, 100);
  if (!q) return { none: true };
  if (!ADDRESS.test(q)) {
    // A name said whole ("Grand Central", "the Met"), not one that merely starts the phrase.
    const index = await nameIndex();
    const hit = index ? findLeading(q, index, near) : undefined;
    if (hit && !hit.extra.trim()) return { at: [hit.place.x, hit.place.y], label: hit.place.n };
    const p = parseQuestion(q, await places().catch(() => undefined)).place;
    if (p && p.kind !== "address" && !p.loose) return { at: p.center, label: p.name };
  }
  const named = /\b(ny|nyc|new york|brooklyn|queens|bronx|manhattan|staten island)\b/i.test(q);
  const c = (await geocodeAll(named ? q : `${q}, New York`).catch(() => []))[0];
  return c ? { at: c.place.center, label: c.place.name } : { none: true };
}
