// The page's language, as the app reads it. Its own entry point, so setting it does not pull the
// catalog into pages that never show a dataset name.
let current: () => string = () => "en";

/** The app tells the catalog how to read the page's language; names and notes follow it. */
export const setCatalogLanguage = (get: () => string) => {
  current = get;
};
export const language = () => current();
