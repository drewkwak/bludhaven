// What a restaurant question asks for, read from its words alone: small, so the search reader's check
// (features/search/gate) can use it without loading the local answers.
export type RestaurantAsk = "closed" | "failing" | "best" | "pests" | "all";
/** The kind of restaurant question, or undefined when it isn't one. */
export function restaurantAsk(q: string): RestaurantAsk | undefined {
  const s = q.toLowerCase();
  if (
    !/\b(restaurants?|eater(y|ies)|(food|health) (safety|grades?|inspections?)|places to eat|delis?|bodegas?|cafes?|pizzerias?)\b/.test(
      s,
    )
  )
    return undefined;
  if (/\b(closed|shut( down)?|closures?|padlocked)\b/.test(s)) return "closed";
  if (
    /\b(best|cleanest|safest|top|good|highest)( [a-z]+){0,3} (grades?|scores?|inspections?|rated)\b|\bgrade a\b|\bcleanest\b/.test(
      s,
    )
  )
    return "best";
  // "Restaurants with rats": those cited for the pest asked about, failing or not (Ask audit, Nov 30).
  if (/\b(rats?|mice|mouse|rodents?|vermin|roach\w*|cockroach\w*|pests?|flies)\b/.test(s)) return "pests";
  if (/\b(fail\w*|worst|dirtiest|violations?|grades? c|c grades?|bad (grades?|inspections?))\b/.test(s))
    return "failing";
  // "Restaurants in Astoria", "cafes near me": the places themselves, each a dot with its grade. Words
  // about the inspections ("restaurant inspections in Bushwick") are the measure, a map of counts.
  if (
    /\b(in|near|nearby|around|by)\b/.test(s) &&
    !/\b(inspect\w*|violations?|grades?|scores?|food safety|clean\w*|counts?|how many|number of)\b/.test(s)
  )
    return "all";
  return undefined;
}
