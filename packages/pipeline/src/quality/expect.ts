// Sanity ranges for a build's headline counts, from totals the agencies publish themselves. A
// count outside its range means a rule or a source changed (a shed rule that counted lapsed
// permits, a flood map read as empty), so the build stops before anything is uploaded.

/** Headline key -> [lowest, highest] believable value, and where the range comes from. */
export type Expectations = Record<string, { range: [number, number]; why: string }>;

/** The counts outside their ranges, as sentences; a missing count is a problem too. */
export function outOfRange(values: Record<string, number | undefined>, expect: Expectations) {
  const out: string[] = [];
  for (const [k, { range, why }] of Object.entries(expect)) {
    const v = values[k];
    if (v === undefined || !Number.isFinite(v))
      out.push(
        `${k}: missing (expected ${range[0].toLocaleString("en-US")}–${range[1].toLocaleString("en-US")}; ${why})`,
      );
    else if (v < range[0] || v > range[1])
      out.push(
        `${k}: ${v.toLocaleString("en-US")} is outside ${range[0].toLocaleString("en-US")}–${range[1].toLocaleString("en-US")} (${why})`,
      );
  }
  return out;
}

/** Throw when any count is out of range, unless the caller accepts it (`--accept`, after checking by hand). */
export function assertExpected(
  dataset: string,
  values: Record<string, number | undefined>,
  expect: Expectations,
  accept = false,
) {
  const bad = outOfRange(values, expect);
  if (!bad.length) return;
  const msg = `${dataset}: counts outside what the agencies publish, nothing uploaded:\n  ${bad.join("\n  ")}\n  (check by hand, then rerun with --accept)`;
  if (!accept) throw new Error(msg);
  console.warn(msg.replace("nothing uploaded", "accepted by --accept"));
}
