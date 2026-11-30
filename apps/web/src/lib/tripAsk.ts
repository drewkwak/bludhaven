// Trip questions in the search box: "how long does it take to get from Stuyvesant Town to Grand
// Central by subway", "best way to commute to Midtown from Bushwick". The app has no trip planner, so
// a trip opens where it starts on the subway: the building's Subway panel (nearest station, its lines
// and the next trains) or the subway map at the place. Never a ridership count, which reads as "no
// subway here" for a place with no station inside its boundary (QA-263).

/** Words that make "from A to B" a trip, not a span ("rent from 2020 to 2025"). */
const TRAVEL =
  /\b(subway|trains?|transit|mta|commut\w*|get(ting)?|go(ing)?|travel\w*|ride|trip|journey|how long|how far|minutes?|mins?|fastest|quickest|best way|route|directions?|walk(ing)?)\b/i;
/** The end of a place in the question: a travel word after it, or the end of the clause. */
const END = String.raw`(?=\s+(?:by|on|via|using|with|during|at|in the|tomorrow|today|tonight|every|each|around|after|before)\b|\s*[?.!,;]|\s*$)`;
const FROM_TO = new RegExp(String.raw`\bfrom\s+(.+?)\s+to\s+(.+?)${END}`, "i");
const TO_FROM = new RegExp(String.raw`\bto\s+((?:(?!\bto\s).)+?)\s+from\s+(.+?)${END}`, "i");
/** A year or a month, not an address ("2020", "january"; "350 5th Ave" is a place). */
const YEARS =
  /^\s*(?:(?:19|20)\d\d(?!\s+(?:\w+\s+)?(?:st|street|ave|avenue|av|rd|road|blvd|broadway|pl|place)\b)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b/i;

export interface Trip {
  from: string;
  to: string;
}

/**
 * Where someone lives or would live, said as the start of a trip: "if I live at 1 Stuyvesant Oval,
 * how long is my commute to Grand Central" (QA-296). The place runs to a comma or the question.
 */
const LIVE = /\b(?:i|we)(?:\s+(?:would|are|am)|'d|'re|'m)?\s+(?:live[ds]?|stay(?:ed)?|moving|move[ds]?|rent(?:ed)?)\s+(?:at|on|in|to)\s+(.+?)(?=\s*,|\s+(?:how|what|whats|what's|is|would|will|can|could|then|and)\b)/i;

/**
 * A question that judges the way rather than asks it: "is it safe to walk from Grand Central to the
 * Empire State Building at night" asks about safety along it (QA-303), not how long the trip takes.
 */
export const judgesTrip = (q: string) =>
  /\b(safe\w*|unsafe|dangerous|danger|sketchy|crime\w*|risky|scary|shady|mugg\w*|robb\w*)\b/i.test(q);

/** A trip asked about: where it starts and where it goes, as typed. Not a question judging the way. */
export function tripOf(q: string): Trip | undefined {
  return judgesTrip(q) ? undefined : tripEnds(q);
}

/** The two ends a question names ("from A to B", "to B from A", "if I live at A … to B"). */
export function tripEnds(q: string): Trip | undefined {
  if (!TRAVEL.test(q)) return undefined;
  const home = LIVE.exec(q);
  if (home) {
    const to = tripToOf(q.slice(home.index + home[0].length));
    const from = home[1]!.trim();
    if (to && !YEARS.test(from)) return { from, to };
  }
  const a = FROM_TO.exec(q);
  const b = a ? undefined : TO_FROM.exec(q);
  const from = (a?.[1] ?? b?.[2])?.trim();
  const to = (a?.[2] ?? b?.[1])?.trim();
  if (!from || !to || YEARS.test(from) || YEARS.test(to)) return undefined;
  return { from: from.replace(/^the\s+(?=\S+\s+\S)/i, ""), to };
}

/** "Here", "my place", "home": the trip starts at the building on screen. */
export const fromHere = (from: string) =>
  /^(here|home|my (place|apartment|apt|building|home)|this (place|apartment|apt|building)|the building)$/i.test(
    from.trim(),
  );

/** The subway map at a spot, close enough to see the stations on foot. */
export const subwayMapHref = (lon: number, lat: number, zoom = 15) =>
  `/?explore=1&layers=subwaymap,boro&z=${zoom.toFixed(2)}/${lat.toFixed(4)}/${lon.toFixed(4)}`;
export const SUBWAY_MAP_HREF = "/?explore=1&layers=subwaymap,boro";

/**
 * A trip with only its end named, asked on a building's page: "how do I get to work", "how long to
 * Grand Central". It starts at the building. "Close to the subway" is a place's nearness, not a trip.
 */
const TO_ONLY = new RegExp(String.raw`\b(?:get(?:ting)?|go(?:ing)?|commute|travel|ride|trip|journey|directions|how (?:long|far)(?: is it| does it take| is my commute| would my commute be)?|minutes?)\s+(?:(?:from here|by subway|by train)\s+)?to\s+(.+?)${END}`, "i");
export function tripToOf(q: string): string | undefined {
  if (/\bfrom\s+(?!here\b)/i.test(q)) return undefined;
  const m = TO_ONLY.exec(q.replace(/\s+from here\b/i, ""));
  const to = m?.[1]?.trim().replace(/^(?:get|go|travel|ride)\s+to\s+/i, "");
  return to && !YEARS.test(to) ? to : undefined;
}
