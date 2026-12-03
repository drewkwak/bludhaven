// Which places of a list are also inspected restaurants: a smoke shop that sells food, a deli with a
// tobacco license. Asked when a follow-up wants health grades of a list the Health Department doesn't
// grade ("smoke shops in Astoria", then "which are failing health inspections"): the list itself has
// no grades, but some of its places may be on the inspected restaurants list under the same name, at
// the same address. Matched by place and name, never by a guess at one or the other alone.
import type { Boot } from "./boot";
import { loadManifest, type Places } from "./data";
import { pubJson } from "./pub";
import { parseQuestion } from "./parse";
import { areaOf, inArea, kindMatch, kindPlaces, type KindPlace } from "./kindPlaces";
import { FAIL, joinPath, toRestaurant, type Restaurant, type RestaurantsIndex } from "../features/place/failing";
import type { Inspect } from "./followup";

/** A restaurant row as published, with its point. */
export interface Inspected extends Restaurant {
  lon: number | null;
  lat: number | null;
}

/** One place of the list found on the inspected list, with its latest inspection. */
export interface Match {
  place: KindPlace;
  restaurant: Inspected;
}

/** Within this many metres, two points are the same storefront. */
const SAME_M = 40;
const metres = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) =>
  Math.hypot((a.lon - b.lon) * 84_300, (a.lat - b.lat) * 110_540);

/**
 * Words of a business name that tell it apart: not "inc" or "the", and not the words many shops share
 * ("deli", "grocery", "market"), which would match two different shops next door to each other.
 */
const PLAIN = new Set(
  (
    "inc corp corporation llc ltd co the and of nyc ny new york deli delis grocery groceries market mart mini " +
    "food foods store stores shop shops smoke vape tobacco candy convenience newsstand news gourmet express plus " +
    "24 7 one two king kings star best city corner family fresh farm"
  ).split(" "),
);
const nameWords = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !PLAIN.has(w)),
  );

/** House number and the first word of the street: "2721 24th Ave" is "2721 24". */
function addressKey(s: string | null | undefined): string | undefined {
  const m = /^\s*([\d-]+)\s+(\S+)/.exec((s ?? "").toLowerCase().replace(/(\d+)(st|nd|rd|th)\b/g, "$1"));
  return m ? `${m[1]!.replace(/-/g, "")} ${m[2]}` : undefined;
}

/**
 * The places that are also inspected restaurants: a name word in common, at the same address or the
 * same storefront (within a few metres). Each place matched once, to its nearest such restaurant.
 */
export function matchInspected(list: readonly KindPlace[], restaurants: readonly Inspected[]): Match[] {
  const out: Match[] = [];
  for (const place of list) {
    const key = addressKey(place.sub);
    const words = nameWords(place.name);
    let best: { r: Inspected; d: number } | undefined;
    for (const r of restaurants) {
      const d = r.lon != null && r.lat != null ? metres(place, { lon: r.lon, lat: r.lat }) : Infinity;
      const sameAddress = !!key && key === addressKey(r.address);
      const sameName = [...nameWords(r.name)].some((w) => words.has(w));
      // A name word in common always, at the same address or storefront: two shops can share a corner.
      if ((sameAddress || d <= SAME_M) && sameName && (!best || d < best.d)) best = { r, d };
    }
    // One store with two licenses is one place: the same restaurant is matched once.
    if (best && !out.some((m) => m.restaurant.camis === best.r.camis)) out.push({ place, restaurant: best.r });
  }
  return out;
}

/** Whether an inspected restaurant is what was asked for: failing, closed, the best graded, or any. */
export function asked(r: Restaurant, cat: Inspect): boolean {
  if (cat === "failing") return r.failed > 0;
  if (cat === "closed") return (r.failed & FAIL.closed) > 0;
  if (cat === "best") return r.grade === "A";
  return true;
}

/** The list a search shows, in its neighborhoods, matched against those neighborhoods' inspected restaurants. */
export async function alsoInspected(
  q: string,
  boot: Boot,
  places: Places,
): Promise<{ list: number; matches: Match[] } | undefined> {
  if (!boot.root.datasets.restaurantlists) return undefined;
  const m = await kindMatch(q, boot);
  const p = parseQuestion(q, places).place;
  if (!m || p?.kind !== "nta") return undefined;
  const area = areaOf([{ kind: "nta", id: p.id }], places);
  if (area?.kind !== "nta") return undefined;
  const list = inArea(await kindPlaces(m, boot), area, places);
  const f = (await loadManifest(boot.root, boot.datasets, "restaurantlists"))?.files;
  if (!f?.index || !f.nta) return undefined;
  const index = await pubJson<RestaurantsIndex>(f.index);
  const rows = (
    await Promise.all(area.ids.map((n) => pubJson<unknown[][]>(joinPath(f.nta!, `${n}.json`)).catch(() => [])))
  ).flat();
  const fields = index.fields as readonly string[];
  const lon = fields.indexOf("lon");
  const lat = fields.indexOf("lat");
  const restaurants = rows.map((r) => ({
    ...toRestaurant(r, fields),
    lon: (r[lon] as number | null) ?? null,
    lat: (r[lat] as number | null) ?? null,
  }));
  return { list: list.length, matches: matchInspected(list, restaurants) };
}
