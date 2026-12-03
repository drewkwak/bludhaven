// Whether a search asks how restaurant grades work or what a violation code means, read from its words
// alone: small, so the search box can test every search without loading the grades guide's tables
// (lib/foodRules).

/** "02B", "02-b", "4L", "10 f": a DOHMH violation code a search names, or undefined. */
export function codeIn(q: string): string | undefined {
  const m = /\b(?:0?([2-9])|(10))\s?-?\s?([a-p])\b/i.exec(q);
  if (!m) return undefined;
  return `${m[2] ?? `0${m[1]}`}${m[3]!.toUpperCase()}`;
}

/**
 * A search that asks how restaurant grades work, what a score means, or what a violation code is:
 * "what does 02B mean", "what's a bad restaurant score", "how are restaurants graded", "grade pending".
 * Searches for restaurants themselves ("restaurants with a C grade in Astoria") are not this.
 */
export function gradesAsked(q: string): boolean {
  const s = q.toLowerCase().trim();
  if (
    /\b(in|near|nearby|around|on)\s+(the\s+)?[a-z]/.test(s) &&
    !/\b(mean|means|meaning|explain\w*|significa|why)\b/.test(s)
  )
    return false;
  // "Apt 2B", "the 4 train", "2B bedroom": a home or a route, not a violation code.
  if (/\b(apt|apartment|unit|floor|bed(room)?s?|bath(room)?s?|br|train|bus|line|room|suite|piso|apartamento)\b/.test(s))
    return false;
  const code = codeIn(s);
  if (
    code &&
    /\b(mean|means|meaning|what|why|violation|code|significa|qu[eé])(?![\p{L}\d])/u.test(
      s.replace(/\b0?\d{1,2}\s?-?\s?[a-p]\b/i, ""),
    )
  )
    return true;
  if (code && /^\s*(dohmh\s+|violation\s+|code\s+)?0?\d{1,2}\s?-?\s?[a-p]\s*\??\s*$/i.test(s)) return true;
  const food = /\b(restaurants?|food|health|inspection|sanitary|dohmh|restaurantes?|sanitari[oa]s?|salud|comida)\b/;
  const grade =
    /\b(grades?|grading|graded|scores?|scoring|scored|points?|letters?|ratings?|calificaci[oó]n(es)?|califica\w*|nota|puntos?|puntaje|letra)\b/;
  const how =
    /\b(how|what|what'?s|why|mean|means|meaning|explain\w*|work|works|system|bad|good|cómo|como|qu[eé]|significa|funciona|malo|mala|buena?)(?![\p{L}\d])/u;
  if (food.test(s) && grade.test(s) && how.test(s)) return true;
  if (/\bgrade pending\b|\bcalificaci[oó]n pendiente\b/.test(s)) return true;
  if (
    /\b(critical|public health hazard|general) violations?\b.*\b(mean|what)\b|\bwhat (is|are|does) (a |an )?(critical|public health hazard)/.test(
      s,
    )
  )
    return true;
  if (/\b(what|qu[eé]) (does|do|is|es|significa)\b.*\b(an? |una? )?(b|c)\b.*\b(grade|letra|restaurant\w*)/.test(s))
    return true;
  if (/\bhow (do|does) (nyc |the city )?(restaurant|health) inspections? work\b/.test(s)) return true;
  return false;
}
