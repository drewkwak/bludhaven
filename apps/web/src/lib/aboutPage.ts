// Which questions typed on a page are about that page's place (lib/handoff). Said in so many words
// ("here", "this building", "nearby") always; on a building's page, also a topic a building has
// ("flood risk", "schools", "is it noisy") when the question names no place of its own: a first-time
// visitor doesn't add "here", and the city's map would answer something they didn't ask (QA-194).
import type { Places } from "./data";
import { addressesIn } from "./addresses";
import { asksHere, type Here } from "./handoff";
import { parseQuestion } from "./parse";

const TOPIC_RE =
  /\b(flood\w*|storm surge|hurricanes?|sea level|schools?|subways?|trains?|stations?|nois[ey]|loud|crimes?|safe|safety|dangerous|crash\w*|owners?|owns|landlords?|management|sold|sales?|stabiliz\w*|regulated|violations?|complain\w*|heat|hot water|bed ?bugs?|rats?|rodents?|mice|evict\w*|housing court|permits?|construction|sun|sunlight|light)\b/i;
const CITY_RE =
  /\b(city|citywide|nyc|new york|boroughs?|manhattan|brooklyn|queens|bronx|staten island|everywhere|anywhere|across|most|least|highest|lowest|worst|best)\b/i;

/** The question names a place of its own: an address, a ZIP code, a neighborhood, a tract or a borough. */
export function namesPlace(q: string, places: Places | undefined): boolean {
  if (addressesIn(q).length || /\b\d{5}\b/.test(q)) return true;
  const p = parseQuestion(q, places);
  return !!(p.place || p.compare?.length);
}

export function aboutPage(q: string, here: Here | null | undefined, places: Places | undefined): boolean {
  if (!here) return false;
  if (asksHere(q)) return true;
  return here.ref.startsWith("bbl:") && TOPIC_RE.test(q) && !CITY_RE.test(q) && !namesPlace(q, places);
}

/**
 * A question typed on a page that the search could not answer on its own words ("internet?",
 * "parking garage") and that names no other place and asks nothing citywide: about that page's
 * place, so it is answered there rather than said back over the city map.
 */
export function pageAsked(q: string, here: Here | null | undefined, places: Places | undefined): boolean {
  return !!here && !CITY_RE.test(q) && !namesPlace(q, places);
}
