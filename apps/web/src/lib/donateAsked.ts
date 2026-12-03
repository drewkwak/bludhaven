// Searches that ask how to give to the site ("donate", "how do I donate to Pier", "support this
// site", "donar") open the donate page. Only the whole search counts, so "donate clothes near me"
// or "where to donate furniture" stay with search and the Help layer. Spanish arrives half read
// ("¿Cómo puedo donar?" as "what puedo donar"), so both spellings of the opening word count.

const EN =
  /^\s*(?:how (?:do|can) i |i want to |where (?:do|can) i )?(?:donate|make a donation|give money|chip in|support)(?: (?:to|for))?(?: (?:pier|pier\.nyc|this site|the site|this website|you|y'all))?\s*[?.!]*\s*$/i;
const NOUN = /^\s*(?:pier |pier\.nyc )?(?:donations?|donate page|support (?:pier|this site))\s*[?.!]*\s*$/i;
const ES =
  /^\s*¿?\s*(?:(?:c[oó]mo|what|how) )?(?:puedo |quiero )?(?:donar|hacer una donaci[oó]n|apoyar)(?: (?:a|al))?(?: (?:pier|pier\.nyc|este sitio|el sitio|ustedes))?\s*[?.!]*\s*$/i;
const ES_NOUN = /^\s*¿?\s*(?:donaci[oó]n|donaciones|donativos?)\s*[?.!]*\s*$/i;

/** The search asks how to donate to the site itself. */
export const donateAsked = (q: string): boolean => EN.test(q) || NOUN.test(q) || ES.test(q) || ES_NOUN.test(q);
