// Which typed questions Ask answers rather than the map (CommandLine loads this on focus, so the
// first view carries none of it), and the word tests Ask's local routes share (lib/askLocal).
import type { Parsed } from "./parse";
import { claimsLocal } from "./askLocal";
import { topicsNamed } from "./placeVerdict";

/**
 * "Where are the fewest trees?" asks about cover, which the Health Department measures as tree canopy
 * (Ask ranks it); street-tree questions (condition, species, plantings, one block) stay with the
 * street tree census map.
 */
export const canopyQuestion = (q: string) =>
  /\b(trees?|canopy|shade|leafy|greenest)\b/i.test(q) && /\b(fewest|least|most|where|which|lowest|highest|greenest|leafy)\b/i.test(q) &&
  !/\b(street trees?|poor|dead|dying|condition|health|species|planted|pruning|census|this|my|our)\b/i.test(q);

/** "How noisy is this block at night?": 311 noise between 10 pm and 7 am, which Ask reads (noise311 night). */
export const nightNoiseQuestion = (q: string) => /\b(nois\w*|loud\w*|quiet\w*)\b/i.test(q) && /\b(night\w*|late|overnight|after dark|evenings?|sleep\w*)\b/i.test(q);

/** "Is crime going up in Crown Heights?": a direction over time, which Ask answers for one place (PlaceTrend). */
export const trendQuestion = (q: string) => /\b(going up|go(?:ing)? down|rising|on the rise|increas\w*|decreas\w*|falling|dropp\w*|getting (?:worse|better|safer)|trend\w*|over (?:time|the years)|up or down)\b/i.test(q);

export type RestaurantAsk = "closed" | "failing" | "best" | "pests" | "all";
/** The kind of restaurant question, or undefined when it isn't one. */
export function restaurantAsk(q: string): RestaurantAsk | undefined {
  const s = q.toLowerCase();
  if (!/\b(restaurants?|eater(y|ies)|(food|health) (safety|grades?|inspections?)|places to eat|delis?|bodegas?|cafes?|pizzerias?)\b/.test(s)) return undefined;
  if (/\b(closed|shut( down)?|closures?|padlocked)\b/.test(s)) return "closed";
  if (/\b(best|cleanest|safest|top|good|highest)( [a-z]+){0,3} (grades?|scores?|inspections?|rated)\b|\bgrade a\b|\bcleanest\b/.test(s)) return "best";
  // "Restaurants with rats": those cited for the pest asked about, failing or not (Ask audit, Nov 30).
  if (/\b(rats?|mice|mouse|rodents?|vermin|roach\w*|cockroach\w*|pests?|flies)\b/.test(s)) return "pests";
  if (/\b(fail\w*|worst|dirtiest|violations?|grades? c|c grades?|bad (grades?|inspections?))\b/.test(s)) return "failing";
  // "Restaurants in Astoria", "cafes near me": the places themselves, each a dot with its grade. Words
  // about the inspections ("restaurant inspections in Bushwick") are the measure, a map of counts.
  if (/\b(in|near|nearby|around|by)\b/.test(s) && !/\b(inspect\w*|violations?|grades?|scores?|food safety|clean\w*|counts?|how many|number of)\b/.test(s)) return "all";
  return undefined;
}

/** "Where is the most …", "hotspots", "which areas have the most …": a rank across places. */
export const hotspotAsked = (q: string) => /\b(hot ?spots?|most|highest|worst|top|leading)\b/i.test(q) && !/\b(this|my|our|here)\b/i.test(q);
/** "Where do 311 complaints go unanswered longest?": time to close, which Ask answers; not a count map. */
export const responseAsked = (q: string) => /\b(311|complaints?|requests?)\b/i.test(q) && /\b(unanswered|ignored|longest|slowest|fastest|response time|to close|closed|wait)/i.test(q) && !/\b(this|my|our)\b/i.test(q);

/**
 * Whether a typed question goes to Ask instead of opening a map: shapes the map can't show (a year
 * to date, a trend in one place, a list of named restaurants, a rank over several measures).
 */
export function asksFirst(text: string, p: Parsed, datasets: Record<string, unknown>): boolean {
  const measured = p.patch.layers?.some((l) => l !== "boro" && l !== "rent");
  // Places with no measure named ("Astoria vs Long Island City", "how has Bushwick changed since 2010") are about every dataset.
  const noMeasure = !p.patch.layers?.length && !/\b(rents?|prices?|costs?|\$)/i.test(text);
  return (
    // "This building", "my neighborhood", and every question a local route answers: Ask says which
    // place it needs or which data is missing, rather than a citywide map of a related dataset.
    claimsLocal(text)
    // "Shootings in the Bronx this year vs last": a year to date, from monthly counts.
    || (/\bthis year\b/i.test(text) && /\b(last year|previous year|vs\.?|versus|compared?)\b/i.test(text))
    // "What changed this month?": every dataset's latest month.
    || (/\bwhat(?:'s| has| have)? (?:changed|new|shifted)\b/i.test(text) && !p.place && !p.patch.layers?.length)
    // "How noisy is Bushwick at night?": noise by hour, not the all-hours 311 map.
    || (!!datasets.noise311 && nightNoiseQuestion(text))
    // "Is crime going up in Crown Heights?": a place's yearly direction, not a map of one year.
    || (trendQuestion(text) && !!measured && (p.place?.kind === "nta" || p.place?.kind === "tract" || /\b(my|our|this|here)\b/i.test(text)))
    // "Most walkable areas with parks": a stated rank over shops, subway entries, trees and park land.
    || (!!datasets.area && /\b(walkab\w*|pedestrian[- ]friendly)\b/i.test(text) && !p.place)
    // "Where are rents still affordable in Brooklyn?": cheapest neighborhoods with each one's recent change.
    // "Cheapest neighborhoods near Midtown with low crime": a rank kept to a commute and a crime rate, not a map of one place.
    || (/\b(cheap\w*|affordable|inexpensive)\b/i.test(text) && /\b(still|anymore|left|near|close to|within|commute|crime|safe\w*)\b/i.test(text))
    // "Illegal parking hotspots", "most ambulance calls": places per resident on a kind of call, with each place's mix.
    || (hotspotAsked(text) && !p.place && !p.compare && /\b(hot ?spots?|calls?|requests?|complaints?)\b/i.test(text) && !!measured)
    // "Buildings with the most open violations": named buildings, not a tract map of the count.
    || (hotspotAsked(text) && !p.place && /\b(buildings?|properties|addresses|apartment buildings)\b/i.test(text) && !!measured)
    // "Restaurants that failed inspection near me"; "where do 311 complaints go unanswered longest?".
    || !!restaurantAsk(text) || responseAsked(text)
    // "Where are the fewest trees?": tree canopy by neighborhood, not the street tree map.
    || (!!datasets.ehdp && !p.place && canopyQuestion(text))
    // "Astoria vs Harlem for rent and safety": places side by side on each judgment named, not a map of one.
    || (!!p.compare && topicsNamed(text).length >= 2)
    || (noMeasure && (!!p.compare || (p.place?.kind === "nta" && /\b(chang\w*|evolv\w*|transform\w*)\b/i.test(text))))
  );
}
