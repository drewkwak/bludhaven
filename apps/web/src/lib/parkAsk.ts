// Parking questions in the search box (ADR 0033): whether a question is about street cleaning, and
// the place it names ("1st Ave & E 17th St", "near Stuyvesant Town"). Small, so the search box can
// ask it of every question; the map layer and its data load only once one is.
import type { Boot } from "./boot";

const PARK_RE =
  /\b(alternate[- ]side|street (cleaning|sweep(ing|er)?)|asp\b|move (my|the) car|(my|the|a) car (be )?(ok|okay|fine|safe|legal)|park(ed)? (my|the|a) car|(my|the|a) car parked|(leave|left|keep|kept) (my|the|a) car|parking rules?|sweeper|street parking|where (can|do|should) i park|can i park|park on the street|parking (on|near|at|by) )/i;

/** A question about alternate side parking or where a car may stay. */
export const parkingQuestion = (q: string) =>
  PARK_RE.test(q) ||
  // A car and what happens to it where it stands: "can I leave my car parked on the street near Stuy Town
  // tomorrow", "will my car get towed", "is my car OK here" (QA-243).
  (/\b(my|the|our|a) (car|vehicle|truck|van|suv)\b(?! (wash|dealer|rental|service|repair|share))/i.test(q) &&
    /\b(park(ed|ing)?|leave|left|move|moved|ok|okay|fine|safe|towed?|ticket(ed)?|sweep\w*|street|curb)\b/i.test(q));

/**
 * Where a parking question goes: the street cleaning map at the place it names (or `here`, the
 * building on screen), with the question kept so the panel shows what was asked. A place that
 * can't be found opens the map where it is, and the panel says what was missing.
 */
export async function parkHref(
  boot: Boot,
  q: string,
  here?: string,
  view?: { zoom: number; lat: number; lon: number },
): Promise<string> {
  const [{ parkPlace }, { addressAt }] = await Promise.all([import("./parkPlace"), import("./addresses")]);
  const place = parkPlace(q) ?? addressAt(q) ?? here;
  const ask = `&q=${encodeURIComponent(q.slice(0, 200))}`;
  const { findSpot } = await import("../features/park/load");
  const f = place ? await findSpot(boot, place).catch(() => undefined) : undefined;
  if (f && "spot" in f) return `${curbMapHref(f.spot.lon, f.spot.lat)}${ask}`;
  // Nothing to find: the map stays where it is when it's already close in.
  return view && view.zoom >= 15 ? `${curbMapHref(view.lon, view.lat, view.zoom)}${ask}` : `${CURB_MAP_HREF}${ask}`;
}

/** The map at a spot with the curbs on, close enough to tell the two sides of a street apart. */
export const curbMapHref = (lon: number, lat: number, zoom = 17.5) =>
  `/?explore=1&layers=asp,boro&z=${zoom.toFixed(2)}/${lat.toFixed(4)}/${lon.toFixed(4)}`;
/** The curbs on the map with no spot yet: the layer over the view the map opens on. */
export const CURB_MAP_HREF = "/?explore=1&layers=asp,boro";
