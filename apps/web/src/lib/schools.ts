// How a neighborhood's public schools do, from the schools set (DOE School Quality Reports): for the
// elementary and middle schools standing in it, how many score at or above the schools DOE compares
// them with (schools serving similar students) on ELA and math proficiency. Pure.

/** DBN -> [name, report type, school year, lon, lat, { measure: [value, comparison group average, students] }]. */
export interface SchoolsSet {
  schools: Record<string, [string, string, number, number | null, number | null, Record<string, [number | null, number | null, number | null]>]>;
  /** DBN -> 2020 NTA (written by sets:schools since Nov 29). */
  nta?: Record<string, string>;
}
export interface NtaSchools { schools: number; above: number }

/** Report types with ELA and math proficiency: elementary and middle schools, and early childhood. */
const K8 = new Set(["EMS", "EC"]);

/**
 * Per NTA, its K-8 schools with both ELA and math reported, and how many sit at or above their
 * comparison group on both averaged (so a school strong in one and weak in the other counts by the mean).
 */
export function schoolsByNta(set: SchoolsSet): Map<string, NtaSchools> {
  const out = new Map<string, NtaSchools>();
  for (const [dbn, [, type, , , , m]] of Object.entries(set.schools)) {
    const nta = set.nta?.[dbn];
    if (!nta || !K8.has(type)) continue;
    const ela = m.ela, math = m.math;
    if (ela?.[0] == null || ela[1] == null || math?.[0] == null || math[1] == null) continue;
    const o = out.get(nta) ?? { schools: 0, above: 0 };
    o.schools++;
    if ((ela[0] - ela[1] + (math[0] - math[1])) / 2 >= 0) o.above++;
    out.set(nta, o);
  }
  return out;
}
