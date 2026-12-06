// Searches for the stories themselves ("stories", "latest stories", "pier articles", "reportajes")
// open the list of stories. Only the whole search counts: "stories about rats" stays with search.
const STORIES_EN =
  /^\s*(?:show me |see |read )?(?:the |your |all |all the )?(?:pier(?:\.nyc)?(?:'s)? )?(?:latest |new |recent )?(?:stories|story|articles?|news|write-?ups?)(?: (?:on|from) (?:pier|pier\.nyc))?\s*[?.!]*\s*$/i;
const STORIES_ES =
  /^\s*¿?\s*(?:los |las |todos los |[uú]ltimos |nuevos )?(?:reportajes?|art[ií]culos?|historias|noticias)(?: de pier)?\s*[?.!]*\s*$/i;

/** The search asks for the site's stories. */
export const storiesAsked = (q: string): boolean => STORIES_EN.test(q) || STORIES_ES.test(q);
