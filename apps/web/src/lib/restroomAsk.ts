// Restroom questions in the search box: "public restrooms", "bathroom near Bryant Park", "where can
// I pee". They open the Restrooms layer at the place named, or where the map is. Small, so the
// search box can test every question; the layer and its data load only once one is.
import type { Boot } from "./boot";

const RR_RE =
  /\b(rest ?rooms?|bath ?rooms?|toilets?|washrooms?|lavatory|lavatories|loo|comfort stations?|where (can|do|could) i (pee|go to the bathroom)|need to pee)\b/i;
// A restroom word inside a question about a home ("how many bathrooms", "2 bath apartment") isn't this.
const HOME_RE =
  /\b(\d+\s*(bed|bath|br|ba)|how many bath\w*|bathrooms? (in|for) (the|my|this|an?) (apartment|unit|home|house)|apartment|renovat|mold|leak)\b/i;

/** A question about finding a public restroom. */
export const restroomQuestion = (q: string) => RR_RE.test(q) && !HOME_RE.test(q);

/** The map with the restrooms on, at a spot or over the view the map opens on. */
export const restroomMapHref = (at?: { lon: number; lat: number; zoom?: number }) =>
  `/?explore=1&layers=boro,restrooms${at ? `&z=${(at.zoom ?? 16).toFixed(2)}/${at.lat.toFixed(4)}/${at.lon.toFixed(4)}` : ""}`;

/**
 * Where a restroom question goes: the layer at the place it names, else the view. A place known by
 * its name ("near Grand Central", "at the Empire State Building") comes from the place-name index, a
 * neighborhood or ZIP from the question's own place, and only a written address or corner goes to
 * the address search, which answers a bare name with some unrelated street.
 */
export async function restroomHref(
  boot: Boot,
  q: string,
  here?: string,
  view?: { zoom: number; lat: number; lon: number },
  areaAt?: (q: string) => { lon: number; lat: number; zoom: number } | undefined,
): Promise<string> {
  if (boot.root.datasets.placenames) {
    const names = await import("./namedPlaces");
    const index = await names.loadNames(boot).catch(() => undefined);
    const named = index ? names.namedPlaceOf(q, index) : undefined;
    if (named) return restroomMapHref({ lon: named.place.x, lat: named.place.y, zoom: 15.5 });
  }
  const area = areaAt?.(q);
  if (area) return restroomMapHref(area);
  const [{ parkPlace, cornerOf }, { addressAt }] = await Promise.all([import("./parkPlace"), import("./addresses")]);
  const typed = parkPlace(q) ?? addressAt(q);
  const place = typed && (/^\s*\d/.test(typed) || cornerOf(typed)) ? typed : here;
  const { findSpot } = await import("../features/park/load");
  const f = place ? await findSpot(boot, place).catch(() => undefined) : undefined;
  if (f && "spot" in f) return restroomMapHref(f.spot);
  return restroomMapHref(view && view.zoom >= 13 ? view : undefined);
}
