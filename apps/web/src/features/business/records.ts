// Links back to the city's own records behind a business page, so a reader can check every number
// against the source. A restaurant links to the Health Department's grade page; a DCWP business
// links to its rows on NYC Open Data; the dataset pages describe each source in full.
import type { Business } from "@bludhaven/schema/businesses";
import { m } from "../../paraglide/messages.js";

const OPEN_DATA = "https://data.cityofnewyork.us";

/** The open datasets a business page reads (see the businesses pipeline set). */
export const BUSINESS_SETS = {
  inspections: "43nn-pn8j",
  licenses: "w7w3-xahh",
  dcwpInspections: "jzhd-m6uv",
  complaints: "nre2-6m2s",
} as const;

export const datasetUrl = (id: string) => `${OPEN_DATA}/d/${id}`;

/** The Health Department's own grade page for a restaurant, found by its CAMIS. */
export const gradePageUrl = (camis: string) =>
  `https://a816-health.nyc.gov/ABCEatsRestaurants/#!/Search/${encodeURIComponent(camis)}`;

export interface CityRecord {
  href: string;
  label: string;
}

/**
 * The city's own record for one business. A restaurant opens its Health Department grade page.
 * A DCWP business opens its published rows in the first set that holds it: licenses, then
 * inspections, then complaints. A DCWP business id need not appear in the license set (many
 * businesses are inspected without a license), so a set is linked only when this business has rows
 * in it, never as a fallback that would open an empty list.
 */
export function cityRecord(
  b: Pick<Business, "id" | "inspections" | "licenses" | "dcwp_inspections" | "complaints">,
): CityRecord | null {
  if (b.inspections) return { href: gradePageUrl(b.id), label: m.biz_rec_inspection() };
  const rows = (set: string) =>
    `${OPEN_DATA}/resource/${set}.json?${new URLSearchParams({ business_unique_id: b.id })}`;
  if (b.licenses?.length) return { href: rows(BUSINESS_SETS.licenses), label: m.biz_rec_license() };
  if (b.dcwp_inspections?.length)
    return { href: rows(BUSINESS_SETS.dcwpInspections), label: m.biz_rec_inspection() };
  if (b.complaints?.length) return { href: rows(BUSINESS_SETS.complaints), label: m.biz_rec_complaint() };
  return null;
}

/** The datasets to list under Sources, by kind of business. */
export function sourceSets(food: boolean): { href: string; label: string }[] {
  return food
    ? [{ href: datasetUrl(BUSINESS_SETS.inspections), label: m.biz_set_food() }]
    : [
        { href: datasetUrl(BUSINESS_SETS.licenses), label: m.biz_set_licenses() },
        { href: datasetUrl(BUSINESS_SETS.dcwpInspections), label: m.biz_set_inspections() },
        { href: datasetUrl(BUSINESS_SETS.complaints), label: m.biz_set_complaints() },
      ];
}
