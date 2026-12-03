// The golden follow-up list: a search, then a follow-up typed in the box under its answer, and what
// the follow-up should show. A follow-up acts on the answer before it (its subject, its place, its
// set of places), so each case is graded on what the pair shows, in the same terms as the search list
// (evals/search/cases.ts): `want` answer kinds, `about` the subject, `at` the place. `note` is a
// pattern the follow-up's own reply must match when it answers in words (a measure that doesn't
// apply to the set says so, with what does).
export interface FollowCase {
  prior: string;
  q: string;
  want: string;
  about?: string;
  at?: string;
  note?: string;
  group: string;
}

const c =
  (group: string) =>
  (prior: string, q: string, want: string, about?: string, at?: string, note?: string): FollowCase => ({
    prior,
    q,
    want,
    about,
    at,
    note,
    group,
  });

/** Another place, the same question. */
const place = c("place");
/** Another subject, the same place. */
const topic = c("topic");
/** Something asked of the set of places the answer listed. */
const set = c("set");
/** Something asked of the answer itself: how many, the trend, a comparison, a rank. */
const ask = c("ask");
/** A new question of its own: asked as typed. */
const fresh = c("fresh");
/** Words it can't read: said back, never glued onto the last question. */
const unread = c("unread");

export const FOLLOW_CASES: FollowCase[] = [
  // A turn replaces the last one of its kind, and the place stays.
  ask("noise complaints in astoria, at night", "what about in the morning", "area|compare|verdict|trend|place", "311x|noise", "astoria"),
  ask("how noisy is astoria at night", "what about in the morning", "area|compare|verdict|trend|place", "311x|noise", "astoria", "QA-374"),
  // The case that started this list: a measure the set doesn't have.
  set(
    "smoke shops in astoria",
    "that's failing health safety",
    "dont-have",
    undefined,
    undefined,
    "graded|grade|inspect",
  ),
  set(
    "smoke shops in astoria",
    "which ones failed inspections",
    "dont-have",
    undefined,
    undefined,
    "graded|grade|inspect",
  ),
  set(
    "smoke shops in astoria",
    "any of them with a C grade?",
    "dont-have",
    undefined,
    undefined,
    "graded|grade|inspect",
  ),
  set(
    "laundromats in astoria",
    "which ones have health violations",
    "dont-have",
    undefined,
    undefined,
    "graded|grade|inspect",
  ),
  set(
    "smoke shops in bushwick",
    "do they get health inspections",
    "dont-have",
    undefined,
    undefined,
    "graded|grade|inspect",
  ),
  // The same measure on a set that has it: restaurants are graded.
  set("restaurants in astoria", "which ones are failing", "dots", "restaurants:failing", "astoria"),
  set("restaurants in astoria", "any closed by the health department?", "dots", "restaurants:closed", "astoria"),
  set("pizza in astoria", "which failed inspections", "dots", "restaurants:failing", "astoria"),
  set("restaurants in bushwick", "the ones with a C grade", "dots", "restaurants:failing", "bushwick"),
  set("cafes in williamsburg", "which have the best grades", "dots", "restaurants:best", "williamsburg"),
  // A measure of the area, after a set: the area's, in the same place.
  topic("smoke shops in astoria", "what about noise", "area|compare|verdict", "311x", "astoria"),
  topic("smoke shops in astoria", "is it safe there", "compare|verdict|area", "nypd", "astoria"),
  topic("smoke shops in astoria", "how about laundromats", "dots", "laundry", "astoria"),
  topic("laundromats in astoria", "and restaurants?", "dots", "restaurants", "astoria"),
  topic("rent in astoria", "what about noise", "area|compare|verdict", "311x", "astoria"),
  topic("rent in astoria", "and rats", "area|compare|verdict", "rodents|rats", "astoria"),
  topic("noise in astoria", "what about failing restaurants", "dots", "restaurants:failing", "astoria"),
  topic("rent in harlem", "health inspections?", "dots|area", "restaurants", "harlem"),
  topic("is crime going up in bed stuy", "what about rent", "place|area|trend", "rent", "bed stuy"),
  // Another place.
  place("smoke shops in astoria", "what about bushwick", "dots", "tobacco", "bushwick"),
  place("smoke shops in astoria", "and in harlem?", "dots", "tobacco", "harlem"),
  place("rent in astoria", "what about harlem", "place|area", "rent", "harlem"),
  place("noise in astoria", "Bushwick?", "area|compare|verdict", "311x", "bushwick"),
  place("restaurants in astoria", "how about greenpoint", "dots", "restaurants", "greenpoint"),
  place("laundromats in astoria", "now in bed stuy", "dots", "laundry", "bed stuy"),
  // Asked of the answer itself.
  ask("noise in astoria", "compare to harlem", "compare", "311x", "harlem"),
  ask("smoke shops in astoria", "compare with bushwick", "compare|dots|dont-have|need", undefined, undefined),
  ask("restaurants in astoria", "which ones are the worst", "dots", "restaurants:failing", "astoria"),
  ask("rent in brooklyn", "where is it cheapest", "rank", "rent", "brooklyn"),
  // A question of its own, whatever came before.
  fresh("smoke shops in astoria", "rats in bushwick", "area|compare|verdict", "rodents|rats", "bushwick"),
  fresh("rent in astoria", "failing restaurants in harlem", "dots", "restaurants:failing", "harlem"),
  fresh("smoke shops in astoria", "noise in greenpoint", "area|compare|verdict", "311x", "greenpoint"),
  fresh("restaurants in astoria", "laundromats in bushwick", "dots", "laundry", "bushwick"),
  // Words it can't read are said back, never added to the last question and shown as if read.
  unread("smoke shops in astoria", "which ones are run by my cousin", "unread|dont-have|model"),
  unread("rent in astoria", "is the vibe immaculate", "unread|dont-have|model"),
  unread("smoke shops in astoria", "that's sus", "unread|dont-have|model"),
  unread("noise in astoria", "blorp zanzibar quux", "unread|dont-have|model"),
  // More phrasings of each shape, written before the reader was tuned on the list above.
  set(
    "smoke shops in harlem",
    "are any of these failing inspections",
    "dont-have",
    undefined,
    undefined,
    "graded|grade|inspect",
  ),
  set("laundromats in bushwick", "health grades?", "dont-have", undefined, undefined, "graded|grade|inspect"),
  set("restaurants in harlem", "which of them failed", "dots", "restaurants:failing", "harlem"),
  set(
    "restaurants in greenpoint",
    "show me the closed ones",
    "dots",
    "restaurants:closed|restaurants:failing",
    "greenpoint",
  ),
  set("delis in astoria", "which ones have a C?", "dots|dont-have", "restaurants", "astoria"),
  topic("smoke shops in harlem", "what's the rent like", "place|area|compare|verdict", "rent", "harlem"),
  topic("restaurants in bushwick", "is it noisy", "area|compare|verdict", "311x", "bushwick"),
  topic("rent in greenpoint", "how about laundromats", "dots", "laundry", "greenpoint"),
  topic("noise in harlem", "and smoke shops?", "dots", "tobacco", "harlem"),
  place("smoke shops in bushwick", "what about greenpoint?", "dots", "tobacco", "greenpoint"),
  place("restaurants in harlem", "and astoria", "dots", "restaurants", "astoria"),
  place("rats in bushwick", "how about harlem", "area|compare|verdict", "rodents|rats", "harlem"),
  ask("restaurants in harlem", "which are the worst ones", "dots", "restaurants:failing", "harlem"),
  ask("noise in bushwick", "vs greenpoint", "compare", "311x", "greenpoint"),
  ask("williamsburg vs bushwick", "which one is safer", "compare", "nypd", "bushwick", undefined),
  ask("williamsburg vs bushwick", "which is quieter", "compare", "311x", "bushwick"),
  topic("astoria vs harlem", "what about rent", "compare", "rent", "harlem"),
  topic("greenpoint vs bushwick", "and rats?", "compare", "rodents|rats", "bushwick"),
  topic("is 350 5th ave a good building to rent in", "any bedbugs?", "building", "lane-bedbug"),
  topic("is 350 5th ave a good building to rent in", "what about rats", "building", "rats|rodent"),
  ask("350 5th ave", "how many evictions", "building", "lane-evict"),
  topic("any evictions at 350 5th ave", "any bedbugs?", "building", "lane-bedbug"),
  fresh("smoke shops in harlem", "failing restaurants in astoria", "dots", "restaurants:failing", "astoria"),
  fresh("rent in harlem", "smoke shops in bushwick", "dots", "tobacco", "bushwick"),
  unread("restaurants in harlem", "which ones are bussin", "unread|dont-have|model"),
  unread("laundromats in astoria", "do they have good vibes", "unread|dont-have|model"),
];
