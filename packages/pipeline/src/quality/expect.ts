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

/** A count may halve or double between two builds; a share (0–1) may move this much. */
export const DRIFT_RATIO = 2;
export const DRIFT_SHARE = 0.15;
/** Counts under this in the last build are too small to judge. */
export const DRIFT_MIN = 50;
/** Counts that start over each year (this year's records) drop on January 1 by design. */
const RESETS = /this_year|ytd|partial/i;

/**
 * The headline numbers that moved too far since the dataset's last published build, as sentences.
 * Any set gets this check for free: a broken source, a renamed column read as empty or a rule that
 * started double counting moves a headline count by half or more overnight, and real change doesn't.
 * `yearsMoved`: the years the set covers have changed since (January 1 for a rolling window), so a
 * count may well fall; then only one that is missing or empty is named.
 */
export function headlineDrift(prev: Record<string, unknown> | undefined, next: Record<string, unknown> | undefined, yearsMoved = false) {
  const out: string[] = [];
  if (!prev || !next) return out;
  for (const [k, p] of Object.entries(prev)) {
    const n = next[k];
    if (typeof p !== "number" || !Number.isFinite(p) || RESETS.test(k)) continue;
    if (typeof n !== "number" || !Number.isFinite(n)) {
      out.push(`${k}: was ${p.toLocaleString("en-US")}, now missing`);
      continue;
    }
    if (yearsMoved && n !== 0) continue;
    const share = /share$/i.test(k) && p >= 0 && p <= 1 && n >= 0 && n <= 1;
    if (share) {
      if (Math.abs(n - p) > DRIFT_SHARE) out.push(`${k}: ${p} -> ${n}`);
    } else if (Math.abs(p) >= DRIFT_MIN && (n / p > DRIFT_RATIO || n / p < 1 / DRIFT_RATIO))
      out.push(`${k}: ${p.toLocaleString("en-US")} -> ${n.toLocaleString("en-US")}`);
  }
  return out;
}

/** Datasets whose drift is accepted for this run: PUBLISH_ACCEPT_DRIFT="311x,lotstatus" or "*". */
export const driftAccepted = (dataset: string, env = process.env.PUBLISH_ACCEPT_DRIFT ?? "") =>
  env.split(",").some((s) => s.trim() === "*" || s.trim() === dataset);
