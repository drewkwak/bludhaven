// City facilities by name (the `facilityplaces` set; the `facilities` points dataset holds counts by
// area): the named public and nonprofit facilities in the city's
// Facilities Database (NYC Open Data ji82-xba5), such as child care centers, senior centers, police
// stations, libraries and hospitals, as points with names, filed under the database's own facility
// types. Shared by the pipeline (writer) and the web app (reader), so it imports nothing at runtime.
//
// Published file: manifest `files.set` is one FacilitySet.

/** [key, label, places, places] — the same shape as a business kind, so one matcher reads both. */
export type FacilityKind = [key: string, label: string, n: number, active: number];

/** [lon, lat, name, kind (index into kinds), "address, borough" or ""]. */
export type FacilityRow = [lon: number, lat: number, name: string, kind: number, address: string];

export interface FacilitySet {
  v: 1;
  /** The database's last update (YYYY-MM-DD). */
  as_of: string;
  kinds: FacilityKind[];
  rows: FacilityRow[];
}

/**
 * Facility types that are someone's home or a residence: family child care runs in the provider's
 * own apartment and is filed under their name, and group homes and shelters are where people live.
 * None of them is published.
 */
export const PRIVATE_TYPE =
  /\b(family|residen\w*|homes?|housing|apartments?|shelters?|safe havens?|supportive|domestic violence|dwelling)\b/i;

/** A kind needs this many places before it is offered: a type with two rows is a filing quirk. */
export const FACILITY_MIN = 5;

/** "SENIOR CENTER" → "senior-center". */
export const facilityKey = (type: string) =>
  type
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
