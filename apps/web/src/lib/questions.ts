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

/**
 * "How noisy is this block at night?", "noise in Astoria in the morning": noise by time of day, which
 * Ask reads (the noise311 answer sets night, 10 pm to 7 am, against day). The data splits the day in
 * two, so any hour asked gets that answer rather than the all-hours 311 map, which would drop the
 * hour without a word (and, after a night answer, stack beside it).
 */
const NIGHT_WORDS = "night\\w*|late|overnight|after dark|evenings?|sleep\\w*";
const DAY_WORDS = "mornings?|afternoons?|daytime|midday|rush hours?|(?:during|in|by) the day|early";
export const hourNoiseQuestion = (q: string) =>
  /\b(nois\w*|loud\w*|quiet\w*)\b/i.test(q) && new RegExp(`\\b(${NIGHT_WORDS}|${DAY_WORDS})\\b`, "i").test(q);

/**
 * The part of the day a noise question asks about: the last hour named, so a follow-up turn
 * ("how noisy is Astoria at night, in the morning") asks about the morning. Night when none is.
 */
export function noiseHourAsked(q: string): "night" | "day" {
  if (!hourNoiseQuestion(q)) return "night";
  const last = [...q.matchAll(new RegExp(`\\b(?:(${NIGHT_WORDS})|(${DAY_WORDS}))\\b`, "gi"))].at(-1);
  return last?.[2] ? "day" : "night";
}

/** "Is crime going up in Crown Heights?": a direction over time, which Ask answers for one place (PlaceTrend). */
export const trendQuestion = (q: string) => /\b(going up|go(?:ing)? down|rising|on the rise|increas\w*|decreas\w*|falling|dropp\w*|getting (?:worse|better|safer)|trend\w*|over (?:time|the years)|up or down)\b/i.test(q);

import { violentAsked } from "./violentCrime";
export { restaurantAsk, type RestaurantAsk } from "./restaurantAsk";
import { restaurantAsk } from "./restaurantAsk";

/** "Where is the most …", "hotspots", "which areas have the most …": a rank across places. */
export const hotspotAsked = (q: string) => /\b(hot ?spots?|most|highest|worst|top|leading)\b/i.test(q) && !/\b(this|my|our|here)\b/i.test(q);
/** "Where do 311 complaints go unanswered longest?": time to close, which Ask answers; not a count map. */
export const responseAsked = (q: string) => /\b(311|complaints?|requests?)\b/i.test(q) && /\b(unanswered|ignored|longest|slowest|fastest|response time|to close|closed|wait)/i.test(q) && !/\b(this|my|our)\b/i.test(q);

/**
 * A finding about buildings rather than a place to show: how old the buildings with the most heat
 * complaints are, whether buildings with one problem have more of another. Ask's analysis recipes
 * work these out from every building (ADR 0039); a map of one measure can't answer them.
 */
export const buildingFinding = (q: string) =>
  /\b(buildings|edificios)\b/i.test(q) &&
  /\b(average|typical|median|how old|older|newer|ages?|year built|built|more|fewer|less|too|likely|tend to|correlat\w*|link(?:ed)?|relationship|related|also|promedio|edad|viejos?|antiguos?|construid[oa]s?|también|relación|más|menos)\b/i.test(q);

/**
 * A question that asks for a finding rather than a view: what buildings with a problem are like,
 * whether two things go together, whether something is rising or falling, how a place compares
 * per home. Where Ask's analysis recipes run (ADR 0039), these go to them before any built-in
 * answer, which would show one measure's map or yearly counts instead of the comparison asked for.
 */
export const findingAsked = (q: string) =>
  // Violent crime citywide has its own answer from NYPD's published counts, trend words or not.
  !violentAsked(q) && (buildingFinding(q) ||
  trendQuestion(q) ||
  /\b(more likely|less likely|tend to|correlat\w*|link(?:ed)? (?:to|between|with)|relationship|related to|go together|per (?:home|household|apartment|unit)|compared? (?:to|with) the (?:city|rest)|than the (?:city|rest)|vs\.? the city|empeor\w*|mejor\w*|subiendo|bajando|aumentando|disminuyendo|relación|por vivienda|que la ciudad)\b/i.test(q));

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
    // "How noisy is Bushwick at night?", "… in the morning": noise by hour, not the all-hours 311 map.
    || (!!datasets.noise311 && hourNoiseQuestion(text))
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
