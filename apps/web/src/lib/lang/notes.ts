// The notes a search says back (features/search/gate, lib/followup), in the page's language. The
// searches a note offers are written in the reader's words; on a page in another language they are
// written back in it, so a tap reads them the way they were typed.
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../i18n";
import { inLanguage } from ".";

/** A search the reader can run, in the page's language. */
export const offered = (q: string): string => inLanguage(q, getLocale());

/** "Try "x"." with x in the page's language. */
export const tryNote = (q: string): string => m.search_note_try({ q: offered(q) });

// Named one by one: a message looked up by a built name would keep every message in the bundle.
const GAPS: Record<string, () => string> = {
  weather: m.search_gap_weather,
  officials: m.search_gap_officials,
  jobs: m.search_gap_jobs,
  airbnb: m.search_gap_airbnb,
  rides: m.search_gap_rides,
  markets: m.search_gap_markets,
  writing: m.search_gap_writing,
  events: m.search_gap_events,
  fees: m.search_gap_fees,
  shopping: m.search_gap_shopping,
  gyms: m.search_gap_gyms,
  pets: m.search_gap_pets,
  listings: m.search_gap_listings,
  schools: m.search_gap_schools,
  vouchers: m.search_gap_vouchers,
  commute: m.search_gap_commute,
  service: m.search_gap_service,
  neighbor: m.search_gap_neighbor,
};

/** What Pier holds nothing for ("weather"), by the gap's id, in the page's language. */
export const gapWhat = (id: string, what: string): string => GAPS[id]?.() ?? what;
