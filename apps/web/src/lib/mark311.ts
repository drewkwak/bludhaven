// "311" set as a small badge wherever it names the city's service line, so a count beside it never
// reads as one long number ("1,593 311 requests" reads as "1,593 [311] requests"). Only the service
// is marked: 311 as a house number ("311 Broadway") or inside a figure stays plain text.

/** Words after "311" that make it the service: "311 requests", "311 complaints", "311's data". */
const AFTER =
  "(?:'s\\b|\\s+(?:[a-z-]+\\s+){0,3}(?:requests?|complaints?|calls?|reports?|records?|data|line|kinds?|types?|categor\\w*|cases?|tickets?|response|map|only|totals?)\\b)";
/** Words before a bare "311" that make it the service: "to 311", "via 311", "All 311", Spanish "al 311". */
const BEFORE = "(?:\\b(?:to|via|from|on|in|by|through|with|call|called|all|city|nyc|the|al|del|el)\\s+)";
/** A street after the number: "to 311 Broadway", "in 311 W 42nd St". */
const STREET =
  "\\s+(?:\\d|broadway\\b|(?:[ewns]\\.?\\s+)?\\S+\\s+(?:st|street|ave|avenue|blvd|boulevard|rd|road|pl|place|pkwy|parkway|dr|drive|ln|lane|ct|court|ter|terrace|way)\\b)";
/** 311 as the service: a whole label, or with a service word after it, or a service word before it and no street after. */
const SERVICE = new RegExp(
  `(?<![\\d,.$#-])\\b311\\b(?![\\d,.%-]\\d)(?:(?=${AFTER})|(?<=${BEFORE}311)(?!${STREET}))`,
  "gi",
);
const WHOLE = /^\s*311\s*$/;

/** Where "311" names the service in a string: [start, end] pairs. */
export function serviceSpans(text: string): [number, number][] {
  if (WHOLE.test(text)) {
    const i = text.indexOf("311");
    return [[i, i + 3]];
  }
  const out: [number, number][] = [];
  for (const m of text.matchAll(SERVICE)) out.push([m.index!, m.index! + 3]);
  return out;
}
