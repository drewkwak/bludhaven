// Links back to the city's own published records behind a business page, so a reader can check
// every number against the source. The rows come from NYC Open Data's public API, filtered to
// this one business; the dataset pages describe each source in full.

const OPEN_DATA = "https://data.cityofnewyork.us";

/** The open datasets a business page reads (see the businesses pipeline set). */
export const BUSINESS_SETS = {
  inspections: "43nn-pn8j",
  licenses: "w7w3-xahh",
  dcwpInspections: "jzhd-m6uv",
  complaints: "nre2-6m2s",
} as const;

export const datasetUrl = (id: string) => `${OPEN_DATA}/d/${id}`;

/**
 * The city's published rows for one business: every DOHMH inspection row for a restaurant's
 * CAMIS, newest first, or every DCWP license row for a business id.
 */
export function recordUrl(food: boolean, id: string): string {
  const q = food
    ? new URLSearchParams({ camis: id, $order: "inspection_date DESC" })
    : new URLSearchParams({ business_unique_id: id });
  return `${OPEN_DATA}/resource/${food ? BUSINESS_SETS.inspections : BUSINESS_SETS.licenses}.json?${q}`;
}

/** The datasets to list under Sources, by kind of business. */
export function sourceSets(food: boolean): { href: string; label: string }[] {
  return food
    ? [{ href: datasetUrl(BUSINESS_SETS.inspections), label: "DOHMH restaurant inspection results" }]
    : [
        { href: datasetUrl(BUSINESS_SETS.licenses), label: "DCWP issued licenses" },
        { href: datasetUrl(BUSINESS_SETS.dcwpInspections), label: "DCWP inspections" },
        { href: datasetUrl(BUSINESS_SETS.complaints), label: "DCWP consumer complaints" },
      ];
}
