// Which section of a building's page answers a question about the building, by what it asks about.
// Small and import-free, so a building page's own search bar can open the section in place.

/**
 * "What did it look like in 1924?", "old photos of 1 Stuyvesant Oval", "this block from the air in
 * 1951": the building in the past, which the page's Then view (the city's aerials by year) and its
 * tax photos answer.
 */
export const THEN =
  /\b(look(?:ed)? like (?:in|back in|before|years ago|long ago)|used to (?:look|be)|what (?:was|stood) (?:here|there|on (?:this|the) (?:lot|site|spot)|before)|old (?:photos?|pictures?|aerials?)|historic(?:al)? (?:photos?|pictures?|aerials?|views?)|tax photos?|aerials?(?: photos?| views?| pictures?)?|from (?:the air|above) in|through (?:the )?(?:years|time)|back in (?:the )?(?:day|19\d\d)|in (?:the )?19[0-8]\ds?)\b/i;

/** Sections a building's page shows whole: opened there, the section is the answer. */
const WHOLE: [RegExp, string][] = [
  [THEN, "then"],
  [/\b(internet|broadband|fib(?:er|re)|fios|isps?|providers?|cable|energy (?:grade|score|use))\b/, "utilities"],
  [/\b(own|owner|owns|landlord|management|llc)\b/, "network"],
  [/\b(sold|sale|sell|price|paid|worth)\b/, "sales"],
  [/stabiliz|regulated/, "stabilized"],
];
/** Sections the workspace may answer in more detail first (a count, a verdict), else opened on the page. */
const LATER: [RegExp, string][] = [
  [/next door|nearby|on this block|this block|neighbou?r/, "block"],
  [/violation|complain|heat|hot water|bed ?bugs?|rats?\b|rodent|mice|evict|court|permit|construction/, "strip"],
];

/** The section of the building's page that answers the question, else its report ("home-report"). */
export function lotSection(q: string): string {
  const s = q.toLowerCase();
  return [...WHOLE, ...LATER].find(([re]) => re.test(s))?.[1] ?? "home-report";
}

/** A citywide question, or one that names another place ("landlords in Bushwick", "rent near 10001"). */
const ELSEWHERE =
  /\b\d{5}\b|\b\d+[a-z]?\s+\w+\s+(st|street|ave|avenue|rd|road|blvd|pl|place|ter|terrace|dr|drive|ln|lane|pkwy|parkway|way|oval|sq|square)\b|\b(city|citywide|nyc|new york|boroughs?|manhattan|brooklyn|queens|bronx|staten island|everywhere|across|most|least|highest|lowest|worst|best)\b|\b(in|near|around|at|of|than|vs)\s+(?!(this|that|my|our|the|it|here)\b)[a-z]/;

/**
 * On a building's page, the section of that same page a question typed there is answered by in
 * full: "internet?", "who's the landlord", "was it sold". Undefined when the question needs the
 * workspace (another place, the city, a count or a verdict) and goes there instead.
 */
export function sectionHere(q: string): string | undefined {
  const s = ` ${q
    .toLowerCase()
    .replace(/[?!.,]+/g, " ")
    .trim()} `;
  if (ELSEWHERE.test(s)) return undefined;
  if (/\b(how many|how much|count|is it (good|bad|safe)|should i|compare|vs|why)\b/.test(s)) return undefined;
  return WHOLE.find(([re]) => re.test(s))?.[1];
}

/**
 * A question about what is around a building, which the home view (/compare) answers: the part it
 * leads with ("schools", "flood", "noise", "safety"), "" for the home view as a whole (the subway,
 * storms, crashes), or null when the building's own page answers it.
 */
export function homeViewAt(q: string): string | null {
  const s = q.toLowerCase();
  // A school question opens the home view led by the zoned schools (/compare?…&at=schools).
  if (/\bschools?\b|\bp\.?s\.? \d+\b/.test(s)) return "schools";
  // A flood question opens it led by the flood maps (QA-88), not two screens down under "Where it sits".
  if (/flood|storm surge|hurricane|sea level/.test(s)) return "flood";
  // Noise and safety open it led by their section (QA-201).
  if (/nois|loud/.test(s)) return "noise";
  if (/crime|safe|dangerous|shooting|felon/.test(s)) return "safety";
  if (/storm|subway|train|station|crash/.test(s)) return "";
  return null;
}
