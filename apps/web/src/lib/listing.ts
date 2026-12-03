// An address as listings and forms write it ("30 Rockefeller Plaza, Unit 5, New York NY", "1 Centre
// St Fl 9 New York NY 10007"): the street address and its borough, without the unit, the city, the
// state or the ZIP, which the address search reads as more words to match (messy round 2, Nov 30).

/** A unit or floor after the street: "#4B", "Apt 4B", "Unit 5", "Fl 9", "Suite 200", "4th Floor". Longer words first, so "Floor 86" is never "Fl" and "oor". */
const UNIT =
  /(?:,\s*|\s+)(?:#\s*[\w-]+|(?:apartment|apt|unit|floor|flr|fl|suite|ste|room|rm|ph|basement|bsmt)\.?\s*#?\s*[\w-]*|\d+(?:st|nd|rd|th)\s+(?:fl|flr|floor))\b\.?/gi;
/** The country, the state and a ZIP (with its +4) at the end. */
const TAIL = /(?:,?\s*(?:usa|us|united states))?\s*$/i;
const ZIP = /,?\s*\b(1[01]\d{3})(?:-\d{4})?\s*$/;
const STATE = /,?\s*\b(?:ny|n\.y\.|new york state)\s*$/i;
const CITY = /,?\s*\b(new york city|new york|nyc|ny|manhattan|brooklyn|bronx|the bronx|queens|staten island)\s*$/i;

/** The borough a ZIP is in, by its first three digits (USPS sections for the five boroughs). */
export function boroughOfZip(zip: string): string | undefined {
  const p = Number(zip.slice(0, 3));
  if (p >= 100 && p <= 102) return "Manhattan";
  if (p === 103) return "Staten Island";
  if (p === 104) return "Bronx";
  if (p === 112) return "Brooklyn";
  if (p === 110 || p === 111 || (p >= 113 && p <= 116)) return "Queens";
  return undefined;
}

/** City names that say New York City but not which borough. */
const GENERIC = new Set(["new york city", "new york", "nyc", "ny"]);

const BORO: Record<string, string> = {
  "new york city": "Manhattan",
  "new york": "Manhattan",
  nyc: "Manhattan",
  ny: "Manhattan",
  manhattan: "Manhattan",
  brooklyn: "Brooklyn",
  bronx: "Bronx",
  "the bronx": "Bronx",
  queens: "Queens",
  "staten island": "Staten Island",
};

/**
 * "350 5th Ave, Manhattan" for "350 5th Ave #4B, New York, NY 10118"; undefined when the text has
 * none of a listing's extras (no unit, state or ZIP), so a plain address is searched as typed.
 */
export function listingAddress(text: string): string | undefined {
  if (!/^\s*\d/.test(text)) return undefined;
  let t = text.replace(TAIL, "");
  const zip = ZIP.exec(t)?.[1];
  t = t.replace(ZIP, "");
  const state = STATE.test(t);
  t = t.replace(STATE, "");
  const named = CITY.exec(t)?.[1]?.toLowerCase();
  // Only the city when it is clearly a listing's (a state or ZIP after it, or a comma before it).
  let city = named && (state || zip || /,\s*[^,]+$/.test(t)) ? named : undefined;
  if (city) t = t.replace(CITY, "");
  // "…, Staten Island, New York": New York there is the state, and the borough before it says where.
  const inner = city && GENERIC.has(city) ? CITY.exec(t)?.[1]?.toLowerCase() : undefined;
  if (inner && !GENERIC.has(inner)) {
    city = inner;
    t = t.replace(CITY, "");
  }
  const unit = UNIT.test(t);
  UNIT.lastIndex = 0;
  t = t.replace(UNIT, "");
  if (!zip && !state && !unit && !city) return undefined;
  // A neighborhood left after the street ("120-55 Queens Blvd, Kew Gardens"): the ZIP or city says the borough.
  const parts = t
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const street = parts[0]?.replace(/\.$/, "");
  // A street never ends on a word like "in" or "near": "311 complaints in Flushing" is a question.
  if (!street || !/^\d[\w-]*\s+\S/.test(street) || /\s(in|near|at|of|for|on|around|by|from|to)$/i.test(street)) return undefined;
  const boro =
    (city && BORO[city] && !GENERIC.has(city)
      ? BORO[city]
      : undefined) ??
    (zip ? boroughOfZip(zip) : undefined) ??
    (city ? BORO[city] : undefined);
  const out = boro ? `${street}, ${boro}` : street;
  return out === text.trim() ? undefined : out;
}
