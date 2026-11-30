// The last whole year across yearly lanes. Pure, so tests can check it without data.

/**
 * The last whole year across the lanes (a lane's partial year doesn't count), so a counts table
 * reads the event data's own latest year, not the rent survey's (place audit, cause N: "counts 2024"
 * while 2025 was complete). Undefined when there are no lanes.
 */
export function lastFullYear(lanes: readonly { years: readonly number[]; partialYear?: number }[]): number | undefined {
  const ys = lanes.flatMap((e) => e.years.filter((y) => y !== e.partialYear));
  return ys.length ? Math.max(...ys) : undefined;
}
