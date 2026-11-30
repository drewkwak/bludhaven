// A neighborhood's homes and busiest buildings, merged from its tracts' files (the buildings set
// publishes tracts and ZIP codes only). Pure, so tests can check it without data.
import type { PlaceLots } from "@bludhaven/schema/building";

/** Lots and homes summed; the busiest ranked the way a tract's are, HPD violations then records of any kind. */
export function mergeLots(files: readonly PlaceLots[]): PlaceLots {
  const top = files.flatMap((f) => f.top).sort((a, b) => b[3] - a[3] || b[4] - a[4] || a[0].localeCompare(b[0]));
  return {
    lots: files.reduce((a, f) => a + f.lots, 0),
    units: files.reduce((a, f) => a + f.units, 0),
    top: top.slice(0, 12),
  };
}
